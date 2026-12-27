import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { MeghApplication } from "@meghjs/core";
import { google, oidc, type OidcProviderOptions } from "./index";
import { standardProfile } from "./providers/oidc";
import {
  FakeOidcProvider,
  makeKey,
  signJwt,
  signWithPublicKeyAsHmac,
} from "./testing/fake-oidc";
import {
  BASE,
  closeTestApps,
  createTestApp,
  finishSignIn,
  startSignIn,
} from "./testing/harness";

const fake = new FakeOidcProvider();
beforeAll(() => fake.start());
afterAll(() => fake.stop());
beforeEach(() => fake.reset());
afterEach(async () => {
  await closeTestApps();
  vi.restoreAllMocks();
});

function idp(extra: Partial<OidcProviderOptions> = {}) {
  return createTestApp({
    providers: {
      idp: oidc({
        displayName: "Test IdP",
        issuer: fake.url,
        clientId: fake.clientId,
        clientSecret: fake.clientSecret,
        ...extra,
      }),
    },
  });
}

async function signIn(app: MeghApplication) {
  const { location, cookie } = await startSignIn(app, "idp");
  return finishSignIn(app, "idp", fake.approve(location), cookie);
}

async function expectRefused(
  app: MeghApplication,
  reason = "id_token_invalid",
) {
  const res = await signIn(app);
  expect(res.statusCode).toBe(401);
  expect(res.json().reason).toBe(reason);
  return res.json();
}

describe("OpenID Connect sign-in", () => {
  it("discovers the endpoints, sends a nonce, and reads the verified ID token", async () => {
    const app = await idp();
    const { location, cookie } = await startSignIn(app, "idp");
    const url = new URL(location);
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("nonce")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${BASE}/auth/idp/callback`,
    );

    const res = await finishSignIn(app, "idp", fake.approve(location), cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json().data.profile).toMatchObject({
      provider: "idp",
      id: "user-1",
      email: "ada@example.com",
      emailVerified: true,
      name: "Ada Lovelace",
      username: "ada",
      avatar: "https://example.com/ada.png",
    });
    // Everything came from the ID token: no userinfo call needed.
    expect(fake.requests.userinfo).toBe(0);
  });

  it("reads discovery and the keys once for many sign-ins", async () => {
    const app = await idp();
    for (let i = 0; i < 3; i++)
      expect((await signIn(app)).statusCode).toBe(200);
    expect(fake.requests.discovery).toBe(1);
    expect(fake.requests.jwks).toBe(1);
  });

  it("fills missing claims from userinfo, the ID token winning", async () => {
    fake.user = { sub: "user-1" };
    fake.userinfo = {
      sub: "user-1",
      email: "ada@example.com",
      email_verified: "true",
      given_name: "Ada",
      family_name: "Lovelace",
    };
    const app = await idp();
    const res = await signIn(app);
    expect(res.json().data.profile).toMatchObject({
      id: "user-1",
      email: "ada@example.com",
      emailVerified: true,
      name: "Ada Lovelace",
    });
    expect(fake.requests.userinfo).toBe(1);
  });

  it("refuses a userinfo response about someone else", async () => {
    fake.user = { sub: "user-1" };
    fake.userinfo = { sub: "attacker", email: "attacker@example.com" };
    const app = await idp();
    await expectRefused(app, "profile_failed");
  });

  it("accepts ES256 tokens", async () => {
    fake.published = [makeKey("e1", "ES256")];
    fake.signingKey = fake.published[0];
    const app = await idp();
    expect((await signIn(app)).statusCode).toBe(200);
  });

  it("picks up rotated keys", async () => {
    const app = await idp();
    expect((await signIn(app)).statusCode).toBe(200);

    fake.published = [makeKey("k2")];
    fake.signingKey = fake.published[0];
    // Right after the last fetch, an unknown kid doesn't refetch the keys
    // (so bad tokens can't make us hammer the provider).
    await expectRefused(app);
    expect(fake.requests.jwks).toBe(1);

    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 31_000);
    expect((await signIn(app)).statusCode).toBe(200);
    expect(fake.requests.jwks).toBe(2);
  });

  it("refuses an account the provider's claims check turns down", async () => {
    const app = await idp({
      checkClaims: (claims) =>
        claims.email === "ada@example.com" ? "Not this one." : undefined,
    });
    const body = await expectRefused(app, "denied");
    expect(body.message).toBe("Not this one.");
  });
});

describe("ID tokens that are refused", () => {
  const cases: [
    string,
    (c: Record<string, unknown>) => Record<string, unknown> | string | null,
  ][] = [
    ["no ID token at all", () => null],
    [
      "alg none",
      (c) =>
        `${Buffer.from(JSON.stringify({ alg: "none", kid: "k1" })).toString("base64url")}.${Buffer.from(JSON.stringify(c)).toString("base64url")}.`,
    ],
    [
      "HS256 keyed with the public key",
      (c) => signWithPublicKeyAsHmac(c, fake.signingKey),
    ],
    [
      "a signature by another key with the same kid",
      (c) => signJwt(c, makeKey("k1")),
    ],
    [
      "a key ID the provider doesn't publish",
      (c) => signJwt(c, makeKey("nope")),
    ],
    [
      "a 1024-bit RSA key",
      (c) => {
        const weak = makeKey("weak", "RS256", 1024);
        fake.published = [...fake.published, weak];
        return signJwt(c, weak);
      },
    ],
    [
      "a critical header",
      (c) => signJwt(c, fake.signingKey, { crit: ["exp"] }),
    ],
    ["another issuer", (c) => ({ ...c, iss: "https://evil.example" })],
    ["another audience", (c) => ({ ...c, aud: "someone-else" })],
    ["several audiences without azp", (c) => ({ ...c, aud: [c.aud, "other"] })],
    ["an azp that isn't this app", (c) => ({ ...c, azp: "other" })],
    [
      "an expired token",
      (c) => ({ ...c, exp: Math.floor(Date.now() / 1000) - 120 }),
    ],
    [
      "a token from the future",
      (c) => ({ ...c, iat: Math.floor(Date.now() / 1000) + 600 }),
    ],
    [
      "a token not valid yet",
      (c) => ({ ...c, nbf: Math.floor(Date.now() / 1000) + 600 }),
    ],
    ["another sign-in's nonce", (c) => ({ ...c, nonce: "replayed" })],
    [
      "no nonce",
      (c) => {
        const { nonce: _n, ...rest } = c;
        return rest;
      },
    ],
    ["no subject", (c) => ({ ...c, sub: "" })],
    [
      "a tampered payload",
      (c) => {
        const token = signJwt(c, fake.signingKey);
        const [h, , s] = token.split(".");
        const forged = Buffer.from(
          JSON.stringify({ ...c, sub: "admin" }),
        ).toString("base64url");
        return `${h}.${forged}.${s}`;
      },
    ],
  ];

  for (const [name, forge] of cases) {
    it(name, async () => {
      fake.idToken = forge;
      const app = await idp();
      const body = await expectRefused(app);
      // The visitor sees a generic message; the detail is for logs.
      expect(body.message).toMatch(/couldn't be verified/);
      expect(body.detail).toBeTruthy();
    });
  }

  it("a token signed by a key that fits but isn't the token's algorithm", async () => {
    const ec = makeKey("k1", "ES256");
    fake.idToken = (c) => signJwt(c, { ...ec, alg: "ES256" }, { alg: "RS256" });
    const app = await idp();
    await expectRefused(app);
  });

  it("tokens outside an algorithm allow-list", async () => {
    const app = await idp({ algorithms: ["ES256"] });
    await expectRefused(app);
  });
});

describe("discovery", () => {
  it("refuses a document that names another issuer, and retries later", async () => {
    fake.discoveryIssuer = "https://evil.example";
    const app = await idp();
    const res = await app.inject({ method: "GET", url: "/auth/idp" });
    // The redirect route lets OAuthException through to core's error handler.
    expect(res.statusCode).toBe(401);
    expect(JSON.stringify(res.json())).toMatch(/Test IdP isn't available/);

    fake.discoveryIssuer = undefined;
    expect((await signIn(app)).statusCode).toBe(200);
    expect(fake.requests.discovery).toBe(2);
  });
});

describe("google()", () => {
  it("sends the visitor to Google with a nonce, PKCE and the hosted domain", async () => {
    const app = await createTestApp({
      providers: {
        google: google({
          clientId: "g-id",
          clientSecret: "g-secret",
          hostedDomain: "example.com",
        }),
      },
    });
    const { location } = await startSignIn(app, "google");
    const url = new URL(location);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("hd")).toBe("example.com");
    expect(url.searchParams.get("nonce")).toBeTruthy();
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("checks the hosted domain on the token, not just the hint", () => {
    const check = google({ clientId: "g", hostedDomain: "example.com" }).oidc!
      .checkClaims!;
    expect(check({ hd: "example.com" })).toBeUndefined();
    expect(check({ hd: "other.com" })).toMatch(/example\.com/);
    expect(check({})).toMatch(/example\.com/);
  });

  it("accepts both forms of Google's issuer and only RS256", () => {
    const settings = google({ clientId: "g" }).oidc!;
    expect(settings.issuers).toEqual([
      "https://accounts.google.com",
      "accounts.google.com",
    ]);
    expect(settings.algorithms).toEqual(["RS256"]);
  });

  it("reads GOOGLE_CLIENT_ID", async () => {
    process.env.GOOGLE_CLIENT_ID = "from-env";
    try {
      const app = await createTestApp({ providers: { google: google() } });
      const { location } = await startSignIn(app, "google");
      expect(new URL(location).searchParams.get("client_id")).toBe("from-env");
    } finally {
      delete process.env.GOOGLE_CLIENT_ID;
    }
  });
});

describe("standardProfile", () => {
  it("never treats a missing or false email_verified as verified", async () => {
    const http = { getJson: vi.fn(), userinfo: vi.fn(async () => null) };
    for (const email_verified of [undefined, false, "false", 1, "yes"]) {
      const profile = await standardProfile(
        {
          accessToken: "t",
          tokenType: "bearer",
          raw: {},
          idTokenClaims: {
            sub: "1",
            email: "a@example.com",
            name: "A",
            email_verified,
          },
        },
        http,
      );
      expect(profile.emailVerified).toBe(false);
    }
  });
});
