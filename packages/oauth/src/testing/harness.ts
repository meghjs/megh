/** A Megh app with sign-in routes, for tests. */
import "reflect-metadata";
import { expect } from "vitest";
import {
  Controller,
  Get,
  MeghApplication,
  Post,
  MeghContainer,
  Param,
  Query,
  Results,
} from "@meghjs/core";
import {
  OAuthException,
  OAuthManager,
  oauthPlugin,
  type OAuthOptions,
} from "../index";

export const SECRET = "x".repeat(32);
export const BASE = "http://localhost:3000";

@Controller("/auth")
class AuthController {
  constructor(private readonly oauth: OAuthManager) {}

  @Get("/:provider")
  signIn(
    @Param("provider") provider: string,
    @Query("returnTo", { required: false }) returnTo?: string,
    @Query("codeChallenge", { required: false }) codeChallenge?: string,
  ) {
    return this.oauth.redirect(provider, { returnTo, codeChallenge });
  }

  @Post("/:provider/callback")
  postCallback(@Param("provider") provider: string) {
    return this.callback(provider);
  }

  @Get("/:provider/callback")
  async callback(@Param("provider") provider: string) {
    try {
      const { profile, tokens, returnTo, codeChallenge } =
        await this.oauth.callback(provider);
      return Results.Ok({
        profile,
        scope: tokens.scope,
        returnTo,
        codeChallenge,
      });
    } catch (error) {
      if (error instanceof OAuthException) {
        return Results.Json(
          {
            reason: error.reason,
            message: error.message,
            detail: error.detail,
          },
          401,
        );
      }
      throw error;
    }
  }
}

const apps: MeghApplication[] = [];

export async function createTestApp(options: OAuthOptions) {
  const app = MeghApplication.getInternalApp({
    autoloadPlugins: false,
    plugins: [oauthPlugin],
  });
  apps.push(app);
  app.useOAuth({ baseUrl: BASE, secret: SECRET, ...options });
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

export async function closeTestApps() {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  // Controllers are singletons in the global container.
  MeghContainer.reset();
}

export function cookiesOf(res: { headers: Record<string, unknown> }): string[] {
  const value = res.headers["set-cookie"];
  return value === undefined
    ? []
    : Array.isArray(value)
      ? value.map(String)
      : [String(value)];
}

/** Start a sign-in; returns the provider URL and the browser's cookie. */
export async function startSignIn(
  app: MeghApplication,
  provider: string,
  query: Record<string, string> = {},
) {
  const qs = new URLSearchParams(query).toString();
  const res = await app.inject({
    method: "GET",
    url: `/auth/${provider}${qs ? `?${qs}` : ""}`,
  });
  expect(res.statusCode).toBe(302);
  const set = cookiesOf(res).find((c) =>
    c.startsWith(`megh_oauth_${provider}=`),
  );
  expect(set).toBeDefined();
  return { location: String(res.headers.location), cookie: set!.split(";")[0] };
}

export function finishSignIn(
  app: MeghApplication,
  provider: string,
  query: Record<string, string>,
  cookie?: string,
) {
  return app.inject({
    method: "GET",
    url: `/auth/${provider}/callback?${new URLSearchParams(query)}`,
    headers: cookie ? { cookie } : {},
  });
}
