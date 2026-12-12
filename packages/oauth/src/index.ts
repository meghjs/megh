/**
 * @meghjs/oauth: sign in with OAuth 2.0 / OpenID Connect providers.
 *
 * ```ts
 * import { github } from "@meghjs/oauth";
 *
 * app.useOAuth({ baseUrl: process.env.APP_URL, providers: { github: github() } });
 * ```
 */
import "./core";

export { OAuthManager, type RedirectOptions } from "./manager";
export { OAuthError, type OAuthErrorReason } from "./errors";
export type { OAuthOptions } from "./options";
export type {
  OAuthCallbackResult,
  OAuthProfile,
  OAuthProvider,
  OAuthTokens,
  OidcSettings,
  ProviderHttp,
} from "./types";
export {
  oauth2,
  str,
  type OAuth2ProviderOptions,
  type ProviderOptions,
} from "./providers/oauth2";
export { github, type GitHubOptions } from "./providers/github";
export { google, type GoogleOptions } from "./providers/google";
export {
  oidc,
  standardProfile,
  type OidcProviderOptions,
} from "./providers/oidc";
export { oauthPlugin } from "./plugin";
