import "reflect-metadata";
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
import {
  Controller,
  Get,
  MeghApplication,
  MeghContainer,
  Param,
  Query,
  Results,
} from "@meghjs/core";
import {
  OAuthError,
  OAuthManager,
  apple,
  github,
  oauthPlugin,
  type OAuthOptions,
} from "./index";
import { seal } from "./crypto";
import { sameSitePath } from "./manager";
import { FakeProvider } from "./testing/fake-provider";

const SECRET = "x".repeat(32);
const BASE = "http://localhost:3000";

@Controller("/auth")
class AuthController {
  constructor(private readonly oauth: OAuthManager) {}

  @Get("/:provider")
  signIn(
    @Param("provider") provider: string,
    @Query("returnTo", { required: false }) returnTo?: string,
  ) {
    return this.oauth.redirect(provider, { returnTo });
  }

  @Get("/:provider/callback")
  async callback(@Param("provider") provider: string) {
    try {
      const { profile, tokens, returnTo } = await this.oauth.callback(provider);
      return Results.Ok({ profile, scope: tokens.scope, returnTo });
    } catch (error) {
      if (error instanceof OAuthError) {
        return Results.Json(
          { reason: error.reason, message: error.message },
          401,
        );
      }
      throw error;
    }
  }
}

const fake = new FakeProvider();
beforeAll(() => fake.start());
afterAll(() => fake.stop());

const apps: MeghApplication[] = [];
async function createApp(options: Partial<OAuthOptions> = {}) {
  const app = MeghApplication.getInternalApp({
    autoloadPlugins: false,
    plugins: [oauthPlugin],
  });
  apps.push(app);
  app.useOAuth({
    baseUrl: BASE,
    secret: SECRET,
    providers: {
      github: github({
        clientId: fake.clientId,
        clientSecret: fake.clientSecret,
        enterpriseUrl: fake.url,
      }),
    },
    ...options,
  });
  app.useControllers([AuthController]);
  app.useErrorLogger(false);
  const before = process.listeners("SIGTERM");
  await app.run(0, { host: "127.0.0.1" });
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    for (const l of process.listeners(sig)) {
      if (!before.includes(l)) process.removeListener(sig, l);
    }
  }
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  // Controllers are singletons in the global container: build them again,
  // with the next test's OAuthManager.
  MeghContainer.reset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  fake.tokenRequests = [];
  fake.tokenOverride = undefined;
  fake.emailsStatus = 200;
});

function cookiesOf(res: { headers: Record<string, unknown> }): string[] {
  const value = res.headers["set-cookie"];
  return value === undefined
    ? []
    : Array.isArray(value)
      ? value.map(String)
      : [String(value)];
}

/** Start a sign-in; returns what the browser holds afterwards. */
async function start(app: MeghApplication, path = "/auth/github") {
  const res = await app.inject({ method: "GET", url: path });
  expect(res.statusCode).toBe(302);
  const setCookie = cookiesOf(res).find((c) =>
    c.startsWith("megh_oauth_github="),
  );
  expect(setCookie).toBeDefined();
  const cookie = setCookie!.split(";")[0];
  return {
    location: String(res.headers.location),
    cookie,
    setCookie: setCookie!,
  };
}

function finish(
  app: MeghApplication,
  query: Record<string, string>,
  cookie?: string,
) {
  return app.inject({
    method: "GET",
    url: `/auth/github/callback?${new URLSearchParams(query)}`,
    headers: cookie ? { cookie } : {},
  });
}

describe("redirect", () => {
  it("sends the visitor to the provider with state, PKCE and the fixed callback URL", async () => {
    const app = await createApp();
    const { location, setCookie } = await start(app);
    const url = new URL(location);
    expect(url.origin).toBe(fake.url);
    expect(url.searchParams.get("client_id")).toBe(fake.clientId);
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${BASE}/auth/github/callback`,
    );
    expect(url.searchParams.get("scope")).toBe("read:user user:email");
    expect(url.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("code_challenge")).toMatch(
      /^[A-Za-z0-9_-]{43}$/,
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Max-Age=600/);
    // The cookie is encrypted: neither state nor verifier is readable.
    expect(setCookie).not.toContain(url.searchParams.get("state")!);
  });

  it("uses the configured base URL, not the Host header", async () => {
    const app = await createApp();
    const res = await app.inject({
      method: "GET",
      url: "/auth/github",
      headers: { host: "evil.example", "x-forwarded-host": "evil.example" },
    });
    expect(
      new URL(String(res.headers.location)).searchParams.get("redirect_uri"),
    ).toBe(`${BASE}/auth/github/callback`);
  });

  it("marks the cookie Secure for an https app and keeps a base path", async () => {
    const app = await createApp({ baseUrl: "https://example.com/app/" });
    const { location, setCookie } = await start(app);
    expect(setCookie).toMatch(/; Secure/);
    expect(new URL(location).searchParams.get("redirect_uri")).toBe(
      "https://example.com/app/auth/github/callback",
    );
  });

  it("answers 404 for an unknown provider", async () => {
    const app = await createApp();
    const res = await app.inject({ method: "GET", url: "/auth/nope" });
    expect(res.statusCode).toBe(404);
  });
});

describe("callback", () => {
  it("signs the visitor in with a verified primary email", async () => {
    const app = await createApp();
    const { location, cookie } = await start(
      app,
      "/auth/github?returnTo=%2Fdashboard%3Ftab%3D1",
    );
    const res = await finish(app, fake.approve(location), cookie);

    expect(res.statusCode).toBe(200);
    const { data } = res.json();
    expect(data.profile).toMatchObject({
      provider: "github",
      id: "42",
      email: "octo@example.com",
      emailVerified: true,
      name: "Octo Cat",
      username: "octo",
      avatar: "https://avatars.example.com/42",
    });
    expect(data.returnTo).toBe("/dashboard?tab=1");
    expect(data.scope).toBe("read:user user:email");
    // The code was exchanged with the PKCE verifier and the same redirect URI.
    expect(fake.tokenRequests[0]).toMatchObject({
      grant_type: "authorization_code",
      redirect_uri: `${BASE}/auth/github/callback`,
      client_id: fake.clientId,
    });
    expect(fake.tokenRequests[0].code_verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // The state cookie is cleared, and the response isn't cached.
    expect(
      cookiesOf(res).find((c) => c.startsWith("megh_oauth_github=")),
    ).toMatch(/Max-Age=0/);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("drops a returnTo that would leave the site", async () => {
    const app = await createApp();
    for (const target of [
      "https://evil.example/",
      "//evil.example",
      "/\\evil.example",
    ]) {
      const { location, cookie } = await start(
        app,
        `/auth/github?returnTo=${encodeURIComponent(target)}`,
      );
      const res = await finish(app, fake.approve(location), cookie);
      expect(res.json().data.returnTo).toBeUndefined();
    }
  });

  it("falls back to the public email, unverified, without the user:email scope", async () => {
    fake.emailsStatus = 403;
    const app = await createApp();
    const { location, cookie } = await start(app);
    const res = await finish(app, fake.approve(location), cookie);
    expect(res.json().data.profile).toMatchObject({
      email: "public@example.com",
      emailVerified: false,
    });
  });

  it("never marks an unverified address as verified", async () => {
    const saved = fake.user;
    fake.user = {
      ...saved,
      emails: [{ email: "octo@example.com", primary: true, verified: false }],
    };
    try {
      const app = await createApp();
      const { location, cookie } = await start(app);
      const res = await finish(app, fake.approve(location), cookie);
      expect(res.json().data.profile.emailVerified).toBe(false);
    } finally {
      fake.user = saved;
    }
  });
});

describe("callback rejects", () => {
  async function expectRejected(
    res: Awaited<ReturnType<typeof finish>>,
    reason: string,
  ) {
    expect(res.statusCode).toBe(401);
    expect(res.json().reason).toBe(reason);
    expect(
      cookiesOf(res).some((c) => /^megh_oauth_github=;.*Max-Age=0/.test(c)),
    ).toBe(true);
  }

  it("a callback with no sign-in cookie (login CSRF)", async () => {
    const app = await createApp();
    const { location } = await start(app);
    await expectRejected(
      await finish(app, fake.approve(location)),
      "state_missing",
    );
    expect(fake.tokenRequests).toHaveLength(0);
  });

  it("a state that doesn't match the cookie", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const { code } = fake.approve(location);
    await expectRejected(
      await finish(app, { code, state: "forged" }, cookie),
      "state_mismatch",
    );
    expect(fake.tokenRequests).toHaveLength(0);
  });

  it("another browser's cookie", async () => {
    const app = await createApp();
    const first = await start(app);
    const second = await start(app);
    await expectRejected(
      await finish(app, fake.approve(first.location), second.cookie),
      "state_mismatch",
    );
  });

  it("a tampered cookie", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const [name, value] = cookie.split("=");
    const raw = decodeURIComponent(value);
    const flipped =
      raw.slice(0, -2) + (raw.at(-2) === "A" ? "B" : "A") + raw.at(-1);
    await expectRejected(
      await finish(
        app,
        fake.approve(location),
        `${name}=${encodeURIComponent(flipped)}`,
      ),
      "state_missing",
    );
  });

  it("a cookie sealed for another provider", async () => {
    const app = await createApp();
    const { location } = await start(app);
    const forged = seal(
      {
        v: 1,
        state: new URL(location).searchParams.get("state"),
        exp: Date.now() + 60_000,
      },
      SECRET,
      "google",
    );
    await expectRejected(
      await finish(
        app,
        fake.approve(location),
        `megh_oauth_github=${encodeURIComponent(forged)}`,
      ),
      "state_missing",
    );
  });

  it("a cookie sealed with another secret", async () => {
    const app = await createApp();
    const { location } = await start(app);
    const forged = seal(
      {
        v: 1,
        state: new URL(location).searchParams.get("state"),
        exp: Date.now() + 60_000,
      },
      "y".repeat(32),
      "github",
    );
    await expectRejected(
      await finish(
        app,
        fake.approve(location),
        `megh_oauth_github=${encodeURIComponent(forged)}`,
      ),
      "state_missing",
    );
  });

  it("an expired sign-in", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 601_000);
    await expectRejected(
      await finish(app, fake.approve(location), cookie),
      "state_missing",
    );
  });

  it("a visitor who cancelled at the provider", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const { state } = fake.approve(location);
    await expectRejected(
      await finish(
        app,
        { error: "access_denied", state, error_description: "<script>" },
        cookie,
      ),
      "denied",
    );
    expect(fake.tokenRequests).toHaveLength(0);
  });

  it("a callback without a code", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const { state } = fake.approve(location);
    await expectRejected(await finish(app, { state }, cookie), "code_missing");
  });

  it("a code the provider refuses (wrong PKCE verifier, reused code)", async () => {
    const app = await createApp();
    const { location, cookie } = await start(app);
    const query = fake.approve(location);
    expect((await finish(app, query, cookie)).statusCode).toBe(200);
    // The same code again: the provider has already spent it.
    await expectRejected(
      await finish(app, query, cookie),
      "token_exchange_failed",
    );
  });

  it("a token response without a bearer token", async () => {
    const app = await createApp();
    for (const body of [
      { access_token: "t", token_type: "mac" },
      { token_type: "bearer" },
      { access_token: "", token_type: "bearer" },
    ]) {
      fake.tokenOverride = { status: 200, body };
      const { location, cookie } = await start(app);
      await expectRejected(
        await finish(app, fake.approve(location), cookie),
        "token_exchange_failed",
      );
    }
  });

  it("a provider that doesn't answer", async () => {
    const app = await createApp({
      providers: {
        github: github({
          clientId: "a",
          clientSecret: "b",
          enterpriseUrl: "http://localhost:1",
        }),
      },
    });
    const { location, cookie } = await start(app);
    const state = new URL(location).searchParams.get("state")!;
    await expectRejected(
      await finish(app, { code: "c", state }, cookie),
      "provider_unreachable",
    );
  });
});

describe("useOAuth", () => {
  function make(options: Partial<OAuthOptions>) {
    const app = MeghApplication.getInternalApp({
      autoloadPlugins: false,
      plugins: [oauthPlugin],
    });
    apps.push(app);
    return () =>
      app.useOAuth({
        baseUrl: BASE,
        secret: SECRET,
        providers: { github: github({ clientId: "id", clientSecret: "s" }) },
        ...options,
      });
  }

  it("needs a secret of at least 32 characters", () => {
    expect(make({ secret: undefined })).toThrow(/needs a secret/);
    expect(make({ secret: "short" })).toThrow(/at least 32 characters/);
  });

  it("needs an https base URL, except on localhost", () => {
    expect(make({ baseUrl: undefined })).toThrow(/APP_URL/);
    expect(make({ baseUrl: "http://example.com" })).toThrow(/https/);
    expect(make({ baseUrl: "https://example.com" })).not.toThrow();
  });

  it.each(["production", ""])(
    "won't start without a client ID when NODE_ENV is %j",
    (env) => {
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("GITHUB_CLIENT_ID", "");
      expect(make({ providers: { github: github() } })).toThrow(
        /no client ID.*GITHUB_CLIENT_ID/,
      );
    },
  );

  it.each(["production", ""])(
    "won't start without Apple's keys when NODE_ENV is %j",
    (env) => {
      vi.stubEnv("NODE_ENV", env);
      expect(make({ providers: { apple: apple({ clientId: "c" }) } })).toThrow(
        /teamId.*keyId.*privateKey/,
      );
    },
  );

  it.each(["development", "test"])(
    "leaves providers without keys off when NODE_ENV is %j",
    async (env) => {
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("GITHUB_CLIENT_ID", "");
      const app = await createApp({
        providers: {
          github: github(),
          apple: apple(),
          work: github({ clientId: "id", clientSecret: "s" }),
        },
      });
      expect(MeghContainer.get(OAuthManager).providers()).toEqual(["work"]);
      const off = await app.inject({ method: "GET", url: "/auth/github" });
      expect(off.statusCode).toBe(404);
      expect(off.json().message).toContain("GITHUB_CLIENT_ID");
      const on = await app.inject({ method: "GET", url: "/auth/work" });
      expect(on.statusCode).toBe(302);
    },
  );

  it("still needs at least one provider", () => {
    expect(make({ providers: {} })).toThrow(/no providers/);
  });

  it("reads the client ID from the environment", () => {
    process.env.GITHUB_CLIENT_ID = "from-env";
    try {
      expect(make({ providers: { github: github() } })).not.toThrow();
    } finally {
      delete process.env.GITHUB_CLIENT_ID;
    }
  });

  it("refuses http provider URLs that aren't localhost", () => {
    expect(
      make({
        providers: {
          github: github({
            clientId: "i",
            enterpriseUrl: "http://git.example.com",
          }),
        },
      }),
    ).toThrow(/https/);
  });

  it("rejects provider names that can't be a cookie name", () => {
    expect(
      make({ providers: { "Git Hub": github({ clientId: "i" }) } }),
    ).toThrow(/lowercase/);
  });

  it("can be turned on once", () => {
    const enable = make({});
    enable();
    expect(enable).toThrow(/already on/);
  });
});

describe("sameSitePath", () => {
  it("keeps paths on this site and drops everything else", () => {
    expect(sameSitePath("/a/b?c=1#d")).toBe("/a/b?c=1#d");
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/\tevil",
      "relative",
      "",
      undefined,
      42,
    ]) {
      expect(sameSitePath(bad)).toBeUndefined();
    }
  });
});
