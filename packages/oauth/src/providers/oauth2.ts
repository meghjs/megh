import { SystemUseError } from "../core";
import type {
  ProfileContext,
  OAuthProfile,
  OAuthProvider,
  OAuthTokens,
  ProviderHttp,
} from "../types";

/** Settings shared by every provider factory. */
export interface ProviderOptions {
  /** Defaults to the provider's `<NAME>_CLIENT_ID` environment variable. */
  clientId?: string;
  /** Defaults to the provider's `<NAME>_CLIENT_SECRET` environment variable. */
  clientSecret?: string;
  /** Replace the default scopes. */
  scopes?: string[];
  /** Extra, fixed query parameters for the authorize URL. */
  authorizeParams?: Record<string, string>;
  /** Send a PKCE S256 challenge. Each provider has its default. */
  pkce?: boolean;
  /**
   * More client IDs whose ID tokens `verifyToken()` accepts: your iOS and
   * Android apps' client IDs, or Apple's bundle ID.
   */
  audiences?: string[];
}

export interface OAuth2ProviderOptions extends ProviderOptions {
  /** Shown in error messages. Default "the provider". */
  displayName?: string;
  authorizeUrl: string;
  tokenUrl: string;
  /** Default a space. */
  scopeSeparator?: string;
  /** `"post"` (default) or `"basic"`. */
  tokenAuth?: "post" | "basic";
  /** Headers for every request to the provider. */
  headers?: Record<string, string>;
  /** `"form_post"` for providers that POST the callback. */
  responseMode?: "query" | "form_post";
  /** Allow http for a localhost provider (tests, a local identity server). */
  allowInsecure?: boolean;
  /** Environment variables to read the client ID and secret from. */
  env?: { clientId?: string; clientSecret?: string };
  /** For `verifyToken()`: check an access token was issued to this app. */
  verifyAccessToken?: OAuthProvider["verifyAccessToken"];
  /** Read the profile with the access token. */
  profile(
    tokens: OAuthTokens,
    http: ProviderHttp,
    context: ProfileContext,
  ): Promise<Omit<OAuthProfile, "provider">>;
}

/**
 * Any OAuth 2.0 provider, from its endpoints and a profile mapper.
 *
 * ```ts
 * gitea: oauth2({
 *   displayName: "Gitea",
 *   authorizeUrl: "https://git.example.com/login/oauth/authorize",
 *   tokenUrl: "https://git.example.com/login/oauth/access_token",
 *   scopes: ["read:user"],
 *   clientId: env.GITEA_CLIENT_ID,
 *   clientSecret: env.GITEA_CLIENT_SECRET,
 *   async profile(tokens, http) {
 *     const user = await http.getJson("https://git.example.com/api/v1/user");
 *     return {
 *       id: String(user.id), email: null, emailVerified: false,
 *       name: str(user.full_name), username: str(user.login),
 *       avatar: str(user.avatar_url), raw: user,
 *     };
 *   },
 * })
 * ```
 */
export function oauth2(options: OAuth2ProviderOptions): OAuthProvider {
  if (typeof options.profile !== "function") {
    throw new SystemUseError(
      "[Megh OAuth] oauth2() needs a profile(tokens, http) function that reads the visitor's profile.",
    );
  }
  return {
    displayName: options.displayName ?? "the provider",
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: options.env,
    authorizeUrl: options.authorizeUrl,
    tokenUrl: options.tokenUrl,
    scopes: [...(options.scopes ?? [])],
    scopeSeparator: options.scopeSeparator,
    pkce: options.pkce ?? true,
    tokenAuth: options.tokenAuth ?? "post",
    authorizeParams: { ...options.authorizeParams },
    responseMode: options.responseMode,
    audiences: options.audiences ? [...options.audiences] : undefined,
    verifyAccessToken: options.verifyAccessToken,
    headers: options.headers ? { ...options.headers } : undefined,
    allowInsecure: options.allowInsecure ?? false,
    profile: options.profile,
  };
}

/** `value` if it's a non-empty string, else `null`. For profile mappers. */
export function str(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
