import { createPublicKey, generateKeyPairSync, verify } from "crypto";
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
import {
  MICROSOFT_CONSUMERS_TENANT,
  apple,
  discord,
  facebook,
  linkedin,
  microsoft,
  oidc,
  x,
  type OAuthProvider,
  type OAuthTokens,
  type ProfileContext,
} from "./index";
import { FakeOidcProvider } from "./testing/fake-oidc";
import {
  closeTestApps,
  cookiesOf,
  createTestApp,
  startSignIn,
} from "./testing/harness";

const applePem = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();
const appleOptions = {
  clientId: "com.example.web",
  teamId: "TEAM123456",
  keyId: "KEY1234567",
  privateKey: applePem,
};

afterEach(async () => {
  await closeTestApps();
  vi.restoreAllMocks();
});

async function authorizeUrl(name: string, provider: OAuthProvider) {
  const app = await createTestApp({
    baseUrl: "https://example.com",
    providers: { [name]: provider },
  });
  const res = await app.inject({ method: "GET", url: `/auth/${name}` });
  expect(res.statusCode).toBe(302);
  return {
    url: new URL(String(res.headers.location)),
    cookie: cookiesOf(res).find((c) => c.startsWith(`megh_oauth_${name}=`))!,
  };
}

describe("presets send the visitor to the right place", () => {
  const cases: [
    string,
    () => OAuthProvider,
    string,
    string,
    { pkce: boolean; nonce: boolean },
  ][] = [
    [
      "microsoft",
      () => microsoft({ clientId: "m", clientSecret: "s" }),
      "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
      "openid email profile",
      { pkce: true, nonce: true },
    ],
    [
      "apple",
      () => apple(appleOptions),
      "https://appleid.apple.com/auth/authorize",
      "openid name email",
      { pkce: false, nonce: true },
    ],
    [
      "linkedin",
      () => linkedin({ clientId: "l", clientSecret: "s" }),
      "https://www.linkedin.com/oauth/v2/authorization",
      "openid profile email",
      { pkce: false, nonce: true },
    ],
    [
      "facebook",
      () => facebook({ clientId: "f", clientSecret: "s" }),
      "https://www.facebook.com/v24.0/dialog/oauth",
      "public_profile,email",
      { pkce: true, nonce: false },
    ],
    [
      "x",
      () => x({ clientId: "x", clientSecret: "s" }),
      "https://x.com/i/oauth2/authorize",
      "users.read tweet.read",
      { pkce: true, nonce: false },
    ],
    [
      "discord",
      () => discord({ clientId: "d", clientSecret: "s" }),
      "https://discord.com/oauth2/authorize",
      "identify email",
      { pkce: true, nonce: false },
    ],
  ];
  for (const [name, make, endpoint, scope, expected] of cases) {
    it(name, async () => {
      const { url } = await authorizeUrl(name, make());
      expect(`${url.origin}${url.pathname}`).toBe(endpoint);
      expect(url.searchParams.get("scope")).toBe(scope);
      expect(url.searchParams.get("redirect_uri")).toBe(
        `https://example.com/auth/${name}/callback`,
      );
      expect(url.searchParams.has("code_challenge")).toBe(expected.pkce);
      expect(url.searchParams.has("nonce")).toBe(expected.nonce);
    });
  }

  it("Microsoft uses the configured tenant", async () => {
    const tenant = "11111111-2222-3333-4444-555555555555";
    const { url } = await authorizeUrl(
      "microsoft",
      microsoft({ clientId: "m", tenant }),
    );
    expect(url.pathname).toBe(`/${tenant}/oauth2/v2.0/authorize`);
  });

  it("Apple asks for a form_post callback, with a SameSite=None cookie", async () => {
    const { url, cookie } = await authorizeUrl("apple", apple(appleOptions));
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(cookie).toMatch(/SameSite=None/);
    expect(cookie).toMatch(/; Secure/);
  });
});

describe("microsoft()", () => {
  const consumers = MICROSOFT_CONSUMERS_TENANT;
  const work = "72f988bf-86f1-41af-91ab-2d7cd011db47";
  const other = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const issuerOf = (tid: string) =>
    `https://login.microsoftonline.com/${tid}/v2.0`;
  const check = (
    tenant: string | undefined,
    tid: string,
    iss = issuerOf(tid),
  ) => {
    const issuers = microsoft({ clientId: "m", tenant }).oidc!.issuers as (
      iss: string,
      claims: Record<string, unknown>,
    ) => boolean;
    return issuers(iss, { tid });
  };

  it("checks the issuer against the account's tenant and the tenant option", () => {
    expect(check(undefined, work)).toBe(true);
    expect(check(undefined, consumers)).toBe(true);
    expect(check("organizations", work)).toBe(true);
    expect(check("organizations", consumers)).toBe(false);
    expect(check("consumers", consumers)).toBe(true);
    expect(check("consumers", work)).toBe(false);
    expect(check(work, work)).toBe(true);
    expect(check(work, other)).toBe(false);
    // An issuer that doesn't match the token's own tid.
    expect(check(undefined, work, issuerOf(other))).toBe(false);
    expect(check(undefined, "not-a-guid", issuerOf("not-a-guid"))).toBe(false);
    expect(check(undefined, work, "https://evil.example/v2.0")).toBe(false);
  });

  it("refuses an unknown tenant name", () => {
    expect(() => microsoft({ tenant: "contoso.com" })).toThrow(/tenant ID/);
  });

  it("doesn't trust the email unless Microsoft marks it verified (nOAuth)", async () => {
    const profile = (claims: Record<string, unknown>) =>
      microsoft({ clientId: "m" }).profile(
        tokensWith(claims),
        noHttp(),
        context(),
      );
    const claims = {
      sub: "s",
      email: "ceo@victim.com",
      name: "Mallory",
      preferred_username: "m@x.com",
    };
    expect((await profile(claims)).emailVerified).toBe(false);
    expect((await profile({ ...claims, xms_edov: true })).emailVerified).toBe(
      true,
    );
    expect((await profile(claims)).username).toBe("m@x.com");
  });
});

describe("apple()", () => {
  it("signs a client secret Apple accepts: ES256, team, key, audience, a day", () => {
    const provider = apple(appleOptions);
    const secret = (provider.clientSecret as (id: string) => string)(
      "com.example.web",
    );
    const [h, b, s] = secret.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({
      alg: "ES256",
      kid: "KEY1234567",
    });
    const claims = JSON.parse(Buffer.from(b, "base64url").toString());
    expect(claims).toMatchObject({
      iss: "TEAM123456",
      aud: "https://appleid.apple.com",
      sub: "com.example.web",
    });
    expect(claims.exp - claims.iat).toBe(86_400);
    const publicKey = createPublicKey(applePem);
    expect(
      verify(
        "sha256",
        Buffer.from(`${h}.${b}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(s, "base64url"),
      ),
    ).toBe(true);
  });

  it("reuses the secret, and renews it an hour before it expires", () => {
    const make = apple(appleOptions).clientSecret as (id: string) => string;
    const now = Date.now();
    const first = make("com.example.web");
    vi.spyOn(Date, "now").mockReturnValue(now + 22 * 3600_000);
    expect(make("com.example.web")).toBe(first);
    vi.spyOn(Date, "now").mockReturnValue(now + 23 * 3600_000 + 1000);
    expect(make("com.example.web")).not.toBe(first);
  });

  it("needs the team, key ID and a P-256 key", () => {
    expect(apple({ clientId: "c" }).unconfigured).toMatch(
      /teamId.*keyId.*privateKey/,
    );
    expect(apple(appleOptions).unconfigured).toBeUndefined();
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 })
      .privateKey.export({ type: "pkcs8", format: "pem" })
      .toString();
    expect(() => apple({ ...appleOptions, privateKey: rsa })).toThrow(
      /EC P-256/,
    );
    expect(() => apple({ ...appleOptions, privateKey: "nope" })).toThrow(
      /readable key/,
    );
  });

  it("reads a key with \\n written out, as env files often have it", () => {
    expect(() =>
      apple({ ...appleOptions, privateKey: applePem.replace(/\n/g, "\\n") }),
    ).not.toThrow();
  });

  it("takes the first-login name from the POST, and the email from the token", async () => {
    const provider = apple(appleOptions);
    const profile = await provider.profile(
      tokensWith({
        sub: "001.abc",
        email: "x@privaterelay.appleid.com",
        email_verified: "true",
        is_private_email: "true",
      }),
      noHttp(),
      context({
        user: JSON.stringify({
          name: { firstName: "Ada", lastName: "Lovelace" },
          email: "spoofed@evil.com",
        }),
      }),
    );
    expect(profile).toMatchObject({
      id: "001.abc",
      email: "x@privaterelay.appleid.com",
      emailVerified: true,
      name: "Ada Lovelace",
    });
    const later = await provider.profile(
      tokensWith({ sub: "001.abc" }),
      noHttp(),
      context({ user: "{not json" }),
    );
    expect(later.name).toBeNull();
  });
});

describe("profile mapping", () => {
  it("facebook sends an appsecret_proof and never claims a verified email", async () => {
    const http = stubHttp({
      id: "10",
      name: "Ada",
      email: "ada@example.com",
      picture: { data: { url: "https://p/1" } },
    });
    const profile = await facebook({ clientId: "f" }).profile(
      tokensWith({}, "token-1"),
      http,
      context({}, "app-secret"),
    );
    const url = new URL(http.urls[0]);
    const { createHmac } = await import("crypto");
    expect(url.searchParams.get("appsecret_proof")).toBe(
      createHmac("sha256", "app-secret").update("token-1").digest("hex"),
    );
    expect(profile).toMatchObject({
      id: "10",
      email: "ada@example.com",
      emailVerified: false,
      avatar: "https://p/1",
    });
  });

  it("x reads the user from data, with no email", async () => {
    const http = stubHttp({
      data: {
        id: "7",
        name: "Ada",
        username: "ada",
        profile_image_url: "https://p/7",
      },
    });
    const profile = await x({ clientId: "x" }).profile(
      tokensWith({}),
      http,
      context(),
    );
    expect(profile).toMatchObject({
      id: "7",
      username: "ada",
      email: null,
      emailVerified: false,
      avatar: "https://p/7",
    });
  });

  it("discord uses its verified flag and builds the avatar URL", async () => {
    const user = {
      id: "80351110224678912",
      username: "nelly",
      global_name: "Nelly",
      email: "n@example.com",
      verified: true,
      avatar: "8342729096ea3675442027381ff50dfe",
    };
    const http = stubHttp(user);
    const profile = await discord({ clientId: "d" }).profile(
      tokensWith({}),
      http,
      context(),
    );
    expect(profile).toMatchObject({
      id: user.id,
      name: "Nelly",
      emailVerified: true,
      avatar: `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`,
    });
    http.next = { ...user, verified: false, avatar: "../evil" };
    const unverified = await discord({ clientId: "d" }).profile(
      tokensWith({}),
      http,
      context(),
    );
    expect(unverified.emailVerified).toBe(false);
    expect(unverified.avatar).toBeNull();
  });
});

describe("form_post callbacks", () => {
  const fake = new FakeOidcProvider();
  beforeAll(() => fake.start());
  afterAll(() => fake.stop());
  beforeEach(() => fake.reset());

  async function app(): Promise<MeghApplication> {
    const base = oidc({
      displayName: "Form IdP",
      issuer: fake.url,
      clientId: fake.clientId,
      responseMode: "form_post",
    });
    return createTestApp({
      providers: {
        // A per-use secret, given the resolved client ID.
        formidp: {
          ...base,
          clientSecret: (id) =>
            id === fake.clientId ? fake.clientSecret : "wrong",
        },
      },
    });
  }

  it("accepts the provider's POST, with the cookie sent cross-site", async () => {
    const server = await app();
    const { location, cookie } = await startSignIn(server, "formidp");
    expect(new URL(location).searchParams.get("response_mode")).toBe(
      "form_post",
    );
    const res = await server.inject({
      method: "POST",
      url: "/auth/formidp/callback",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams(fake.approve(location)).toString(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.profile.id).toBe("user-1");
  });

  it("still checks the state on a POST", async () => {
    const server = await app();
    const { location, cookie } = await startSignIn(server, "formidp");
    const { code } = fake.approve(location);
    const res = await server.inject({
      method: "POST",
      url: "/auth/formidp/callback",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({ code, state: "forged" }).toString(),
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().reason).toBe("state_mismatch");
  });
});

function tokensWith(
  claims: Record<string, unknown>,
  accessToken = "t",
): OAuthTokens {
  return { accessToken, tokenType: "bearer", raw: {}, idTokenClaims: claims };
}

/** A ProviderHttp that answers every GET with `response` (or `next`, once). */
function stubHttp(response: Record<string, unknown>) {
  const stub = {
    urls: [] as string[],
    next: undefined as Record<string, unknown> | undefined,
    getJson: async <T>(url: string): Promise<T> => {
      stub.urls.push(url);
      const body = stub.next ?? response;
      stub.next = undefined;
      return body as T;
    },
    userinfo: async () => null,
  };
  return stub;
}

function noHttp() {
  return {
    getJson: vi.fn(async () => {
      throw new Error("no network in this test");
    }),
    userinfo: vi.fn(async () => null),
  };
}

function context(
  params: Record<string, unknown> = {},
  clientSecret?: string,
): ProfileContext {
  return { params, clientId: "client", clientSecret };
}
