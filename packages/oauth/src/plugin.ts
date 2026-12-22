/**
 * OAuth sign-in as a Megh plugin. The package's `"megh": { "plugin": … }`
 * entry points here, so an app that depends on `@meghjs/oauth` gets
 * `useOAuth()` without registering anything.
 */
import {
  Environment,
  MeghApplication,
  SystemUseError,
  definePlugin,
  requestContext,
} from "./core";
import { OAUTH_REQUEST, OAuthManager, pendingCookies } from "./manager";
import { resolveOptions, type OAuthOptions } from "./options";

const FORM = "application/x-www-form-urlencoded";

/** The app and this package must share one `@meghjs/core`. */
export function assertSameCore(app: unknown): void {
  if (app instanceof MeghApplication) return;
  throw new SystemUseError(
    "[Megh OAuth] Two copies of @meghjs/core are installed: the app's and the one @meghjs/oauth loads. " +
      "Install matching versions (npm install @meghjs/core@<version> @meghjs/oauth@<version>) " +
      "and check `npm ls @meghjs/core` shows a single copy.",
  );
}

export const oauthPlugin = definePlugin({
  name: "@meghjs/oauth",
  register(ctx) {
    assertSameCore(ctx.app);
    let enabled = false;

    ctx.extend("useOAuth", (options: OAuthOptions) => {
      if (enabled) {
        throw new SystemUseError("[Megh OAuth] useOAuth() is already on.");
      }
      const env = ctx.container.get(Environment);
      // An unset NODE_ENV counts as production, as in the rest of Megh.
      const allowUnconfigured = ["development", "test"].includes(
        process.env.NODE_ENV ?? "",
      );
      const resolved = resolveOptions(
        options,
        (key) => {
          const value = env.get<string | undefined>(key);
          return typeof value === "string" && value !== "" ? value : undefined;
        },
        allowUnconfigured,
      );
      for (const [name, reason] of resolved.disabled) {
        ctx.logger.warn(
          `${name} sign-in is off: ${reason}. In production the app won't start without it.`,
        );
      }
      ctx.container.set(OAuthManager, new OAuthManager(resolved));
      enabled = true;

      // form_post providers (Apple) POST the callback as a form. Parse it,
      // unless the app already does (useMethodOverride, @fastify/formbody).
      const formPost = [...resolved.providers.values()].some(
        (p) => p.responseMode === "form_post",
      );
      if (formPost && !ctx.http.hasContentTypeParser(FORM)) {
        ctx.http.addContentTypeParser(
          FORM,
          { parseAs: "string", bodyLimit: 64 * 1024 },
          (_request, body, done) => {
            const fields: Record<string, string> = Object.create(null);
            for (const [key, value] of new URLSearchParams(body as string)) {
              fields[key] = value;
            }
            done(null, fields);
          },
        );
      }

      ctx.http.addHook("onRequest", async (request) => {
        if (requestContext.active) requestContext.set(OAUTH_REQUEST, request);
      });
      ctx.http.addHook("onSend", async (request, reply, payload) => {
        const cookies = pendingCookies.get(request);
        if (!cookies) return payload;
        pendingCookies.delete(request);
        const existing = reply.getHeader("set-cookie");
        const list =
          existing === undefined
            ? []
            : Array.isArray(existing)
              ? existing.map(String)
              : [String(existing)];
        reply.header("set-cookie", [...list, ...cookies]);
        // Sign-in redirects and callbacks carry one-time values.
        reply.header("cache-control", "no-store");
        return payload;
      });
      ctx.logger.info(
        { providers: [...resolved.providers.keys()] },
        "OAuth sign-in on",
      );
      return ctx.app;
    });
  },
});

export default oauthPlugin;
