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
export { OAuthException, type OAuthErrorReason } from "./errors";
export {
  /** @deprecated Use {@link OAuthException}, the same class. Removed in 1.0. */
  OAuthException as OAuthError,
} from "./errors";
export {
  MemoryCodeStore,
  RedisCodeStore,
  type OAuthCodeStore,
  type RedisCodeClient,
} from "./codes";
export type { OAuthOptions } from "./options";
export type {
  OAuthCallbackResult,
  OAuthProfile,
  OAuthProvider,
  OAuthTokens,
  AccessTokenContext,
  MobileTokens,
  OidcSettings,
  ProfileContext,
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
  microsoft,
  MICROSOFT_CONSUMERS_TENANT,
  type MicrosoftOptions,
} from "./providers/microsoft";
export { apple, appleClientSecret, type AppleOptions } from "./providers/apple";
export { linkedin } from "./providers/linkedin";
export { facebook, type FacebookOptions } from "./providers/facebook";
export { x } from "./providers/x";
export { discord } from "./providers/discord";
export {
  oidc,
  standardProfile,
  type OidcProviderOptions,
} from "./providers/oidc";
export { oauthPlugin } from "./plugin";
