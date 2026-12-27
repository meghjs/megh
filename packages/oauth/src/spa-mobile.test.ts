import { createHash, randomBytes } from "crypto";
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
import { MeghContainer } from "@meghjs/core";
import {
  OAuthException,
  OAuthManager,
  RedisCodeStore,
  discord,
  facebook,
  github,
  oidc,
  x,
  type OAuthCodeStore,
  type OAuthOptions,
} from "./index";
import { returnTarget } from "./manager";
import { FakeOidcProvider, signJwt } from "./testing/fake-oidc";
import { FakeProvider } from "./testing/fake-provider";
import {
  closeTestApps,
  createTestApp,
  finishSignIn,
  startSignIn,
} from "./testing/harness";

const idp = new FakeOidcProvider();
const gh = new FakeProvider();
beforeAll(async () => {
  await idp.start();
  await gh.start();
});
afterAll(async () => {
  await idp.stop();
  await gh.stop();
});
beforeEach(() => idp.reset());
afterEach(async () => {
  await closeTestApps();
  vi.restoreAllMocks();
});

function providers() {
  return {
    idp: oidc({
      displayName: "Test IdP",
      issuer: idp.url,
      clientId: idp.clientId,
      clientSecret: idp.clientSecret,
      audiences: ["ios-app"],
    }),
    github: github({
      clientId: gh.clientId,
      clientSecret: gh.clientSecret,
      enterpriseUrl: gh.url,
    }),
    x: x({ clientId: "x", clientSecret: "s" }),
  };
}

async function manager(options: Partial<OAuthOptions> = {}) {
  const app = await createTestApp({ providers: providers(), ...options });
  return { app, oauth: MeghContainer.get(OAuthManager) };
}

async function rejects(promise: Promise<unknown>, reason: string) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(OAuthException);
  expect((error as OAuthException).reason).toBe(reason);
  expect((error as OAuthException).statusCode ?? 401).toBe(401);
  return error as OAuthException;
}

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return {
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
  };
};

describe("one-time codes for single-page apps", () => {
  it("carry a payload once", async () => {
    const { oauth } = await manager();
    const code = await oauth.issueCode({ userId: 7 });
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await oauth.exchangeCode(code)).toEqual({ userId: 7 });
    await rejects(oauth.exchangeCode(code), "code_invalid");
  });

  it("expire after codeTtl", async () => {
    const { oauth } = await manager({ codeTtl: 30 });
    const code = await oauth.issueCode({ userId: 7 });
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 31_000);
    await rejects(oauth.exchangeCode(code), "code_invalid");
  });

  it("refuse unknown and malformed codes", async () => {
    const { oauth } = await manager();
    for (const bad of [
      "x".repeat(43),
      "short",
      "",
      "a b",
      undefined,
      42,
      { code: 1 },
    ]) {
      await rejects(oauth.exchangeCode(bad), "code_invalid");
    }
  });

  it("bound to a PKCE challenge, need the verifier, and burn on a wrong one", async () => {
    const { oauth } = await manager();
    const { verifier, challenge } = pkce();

    const ok = await oauth.issueCode(
      { userId: 1 },
      { codeChallenge: challenge },
    );
    expect(await oauth.exchangeCode(ok, { codeVerifier: verifier })).toEqual({
      userId: 1,
    });

    const stolen = await oauth.issueCode(
      { userId: 1 },
      { codeChallenge: challenge },
    );
    await rejects(oauth.exchangeCode(stolen), "code_invalid");
    // Used up by the failed try: the right verifier is too late now.
    await rejects(
      oauth.exchangeCode(stolen, { codeVerifier: verifier }),
      "code_invalid",
    );

    const guessed = await oauth.issueCode(
      { userId: 1 },
      { codeChallenge: challenge },
    );
    await rejects(
      oauth.exchangeCode(guessed, { codeVerifier: pkce().verifier }),
      "code_invalid",
    );
  });

  it("are stored only as hashes", async () => {
    const seen: string[] = [];
    const store: OAuthCodeStore = {
      async set(key, value) {
        seen.push(key, value);
      },
      async take() {
        return null;
      },
    };
    const { oauth } = await manager({ codeStore: store });
    const code = await oauth.issueCode({ userId: 1 });
    expect(seen[0]).toBe(createHash("sha256").update(code).digest("hex"));
    expect(seen.join(" ")).not.toContain(code);
  });

  it("work with Redis (SET PX, GETDEL)", async () => {
    const data = new Map<string, string>();
    const client = {
      set: vi.fn(async (key: string, value: string, _opts: { PX: number }) => {
        data.set(key, value);
      }),
      getDel: vi.fn(async (key: string) => {
        const value = data.get(key) ?? null;
        data.delete(key);
        return value;
      }),
    };
    const { oauth } = await manager({
      codeStore: new RedisCodeStore(client),
      codeTtl: 45,
    });
    const code = await oauth.issueCode({ userId: 9 });
    expect(client.set.mock.calls[0][0]).toMatch(
      /^megh:oauth:code:[0-9a-f]{64}$/,
    );
    expect(client.set.mock.calls[0][2]).toEqual({ PX: 45_000 });
    expect(await oauth.exchangeCode(code)).toEqual({ userId: 9 });
    await rejects(oauth.exchangeCode(code), "code_invalid");
  });

  it("refuse a codeTtl over 10 minutes", async () => {
    await expect(manager({ codeTtl: 601 })).rejects.toThrow(/codeTtl/);
  });
});

describe("the SPA redirect", () => {
  it("carries the SPA's challenge through the sign-in", async () => {
    const { app } = await manager();
    const { challenge } = pkce();
    const { location, cookie } = await startSignIn(app, "idp", {
      codeChallenge: challenge,
    });
    const res = await finishSignIn(app, "idp", idp.approve(location), cookie);
    expect(res.json().data.codeChallenge).toBe(challenge);
  });

  it("refuses a malformed challenge", async () => {
    const { app } = await manager();
    const res = await app.inject({
      method: "GET",
      url: "/auth/idp?codeChallenge=plain",
    });
    expect(res.statusCode).toBe(400);
  });

  it("returns to an allowed frontend origin, and nowhere else", async () => {
    const { app } = await manager({
      allowedReturnOrigins: ["https://app.example.com"],
    });
    const returnTo = async (target: string) => {
      const { location, cookie } = await startSignIn(app, "idp", {
        returnTo: target,
      });
      const res = await finishSignIn(app, "idp", idp.approve(location), cookie);
      return res.json().data.returnTo;
    };
    expect(await returnTo("https://app.example.com/auth/done?x=1")).toBe(
      "https://app.example.com/auth/done?x=1",
    );
    expect(await returnTo("/local")).toBe("/local");
    expect(await returnTo("https://app.example.com.evil.com/")).toBeUndefined();
  });

  it("drops look-alikes of an allowed origin", () => {
    const origins = new Set(["https://app.example.com"]);
    for (const bad of [
      "http://app.example.com/",
      "https://app.example.com:8443/",
      "https://evil.com@app.example.com/",
      "https://app.example.com\\@evil.com/",
      "https://sub.app.example.com/",
      "javascript:alert(1)",
    ]) {
      expect(returnTarget(bad, origins)).toBeUndefined();
    }
    expect(
      returnTarget("https://app.example.com/x", new Set()),
    ).toBeUndefined();
  });

  it("checks allowedReturnOrigins at startup", async () => {
    await expect(
      manager({ allowedReturnOrigins: ["https://app.example.com/path"] }),
    ).rejects.toThrow(/origins only/);
    await expect(
      manager({ allowedReturnOrigins: ["http://app.example.com"] }),
    ).rejects.toThrow(/https/);
  });
});

describe("mobile ID tokens", () => {
  const token = (claims: Record<string, unknown> = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return signJwt(
      {
        iss: idp.url,
        aud: idp.clientId,
        iat: now,
        exp: now + 300,
        ...idp.user,
        ...claims,
      },
      idp.signingKey,
    );
  };

  it("sign in with a verified ID token", async () => {
    const { oauth } = await manager();
    const profile = await oauth.verifyToken("idp", { idToken: token() });
    expect(profile).toMatchObject({
      provider: "idp",
      id: "user-1",
      emailVerified: true,
    });
  });

  it("accept the app's own client IDs (audiences)", async () => {
    const { oauth } = await manager();
    const profile = await oauth.verifyToken("idp", {
      idToken: token({ aud: "ios-app", azp: "ios-app" }),
    });
    expect(profile.id).toBe("user-1");
  });

  it("are accepted for the mobile client IDs only in verifyToken, not the browser flow", async () => {
    idp.idToken = (claims) => ({ ...claims, aud: "ios-app", azp: "ios-app" });
    const { app } = await manager();
    const { location, cookie } = await startSignIn(app, "idp");
    const res = await finishSignIn(app, "idp", idp.approve(location), cookie);
    expect(res.statusCode).toBe(401);
    expect(res.json().reason).toBe("id_token_invalid");
  });

  it("check the nonce when the app gives one", async () => {
    const { oauth } = await manager();
    await oauth.verifyToken("idp", {
      idToken: token({ nonce: "n1" }),
      nonce: "n1",
    });
    await rejects(
      oauth.verifyToken("idp", {
        idToken: token({ nonce: "other" }),
        nonce: "n1",
      }),
      "id_token_invalid",
    );
  });

  it("refuse tokens for other apps, expired, forged or missing", async () => {
    const { oauth } = await manager();
    const now = Math.floor(Date.now() / 1000);
    for (const idToken of [
      token({ aud: "someone-else" }),
      token({ exp: now - 600 }),
      token({ iss: "https://evil.example" }),
      token().slice(0, -4) + "AAAA",
      "not.a.jwt",
      undefined,
    ]) {
      await rejects(oauth.verifyToken("idp", { idToken }), "id_token_invalid");
    }
  });

  it("don't call userinfo without an access token", async () => {
    idp.user = { sub: "user-1" };
    const { oauth } = await manager();
    const profile = await oauth.verifyToken("idp", { idToken: token() });
    expect(profile.email).toBeNull();
    expect(idp.requests.userinfo).toBe(0);
  });
});

describe("mobile access tokens", () => {
  it("sign in with a GitHub token issued to this app", async () => {
    const { oauth } = await manager();
    const profile = await oauth.verifyToken("github", {
      accessToken: gh.issueToken(),
    });
    expect(profile).toMatchObject({
      provider: "github",
      id: "42",
      email: "octo@example.com",
    });
  });

  it("refuse a GitHub token issued to another app", async () => {
    const { oauth } = await manager();
    const error = await rejects(
      oauth.verifyToken("github", {
        accessToken: gh.issueToken("attackers-app"),
      }),
      "access_token_invalid",
    );
    expect(error.detail).toMatch(/HTTP 404/);
    await rejects(
      oauth.verifyToken("github", { accessToken: "garbage" }),
      "access_token_invalid",
    );
    await rejects(oauth.verifyToken("github", {}), "access_token_invalid");
  });

  it("refuse providers that can't tell whose token it is", async () => {
    const { oauth } = await manager();
    await expect(oauth.verifyToken("x", { accessToken: "t" })).rejects.toThrow(
      /can't verify tokens from mobile apps/,
    );
  });

  const ctx = (body: Record<string, unknown>, status = 200) => {
    const calls: string[] = [];
    return {
      clientId: "123",
      clientSecret: "app-secret",
      calls,
      request: async (url: string) => {
        calls.push(url);
        return { status, body };
      },
    };
  };

  it("facebook asks debug_token, and wants this app's ID", async () => {
    const verify = facebook({ clientId: "123" }).verifyAccessToken!;
    const good = ctx({ data: { is_valid: true, app_id: "123" } });
    expect(await verify("tok", good)).toBeUndefined();
    const url = new URL(good.calls[0]);
    expect(url.pathname).toMatch(/\/debug_token$/);
    expect(url.searchParams.get("access_token")).toBe("123|app-secret");
    expect(
      await verify("tok", ctx({ data: { is_valid: true, app_id: "999" } })),
    ).toMatch(/another/);
    expect(
      await verify("tok", ctx({ data: { is_valid: false, app_id: "123" } })),
    ).toMatch(/isn't valid/);
  });

  it("discord reads the token's application", async () => {
    const verify = discord({ clientId: "123" }).verifyAccessToken!;
    expect(
      await verify("tok", ctx({ application: { id: "123" } })),
    ).toBeUndefined();
    expect(await verify("tok", ctx({ application: { id: "999" } }))).toMatch(
      /another/,
    );
    expect(await verify("tok", ctx({}, 401))).toMatch(/refused/);
  });
});
