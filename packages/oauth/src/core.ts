/**
 * Everything @meghjs/oauth uses from @meghjs/core, in one place (the ESLint
 * config forbids importing core anywhere else), plus the `useOAuth()` type on
 * the application.
 */
export {
  BadRequestException,
  Environment,
  MeghApplication,
  NotFoundException,
  RedirectResult,
  Results,
  UnauthorizedException,
  createContextKey,
  definePlugin,
  requestContext,
  sameSitePath,
} from "@meghjs/core";
export type { PluginContext } from "@meghjs/core";
export { SystemUseError } from "@meghjs/core/internal";

import type { OAuthOptions } from "./options";

declare module "@meghjs/core" {
  interface MeghApplication {
    /**
     * Turn on sign-in through OAuth 2.0 / OpenID Connect providers. Inject
     * `OAuthManager` in a controller to send visitors to a provider and to
     * handle the callback.
     *
     * ```ts
     * app.useOAuth({
     *   baseUrl: process.env.APP_URL,       // https://example.com
     *   providers: { github: github(), google: google() },
     * });
     * ```
     */
    useOAuth(options: OAuthOptions): this;
  }
}
