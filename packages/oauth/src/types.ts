/** The tokens a provider returned for an authorization code. */
export interface OAuthTokens {
  accessToken: string;
  tokenType: string;
  refreshToken?: string;
  /** Seconds until the access token expires, when the provider says. */
  expiresIn?: number;
  /** The scopes the visitor granted, when the provider says. */
  scope?: string;
  /** OpenID Connect providers only. */
  idToken?: string;
  /** The ID token's claims, after its signature, issuer, audience, expiry and nonce were checked. */
  idTokenClaims?: Record<string, unknown>;
  /** The provider's whole token response. */
  raw: Record<string, unknown>;
}

/** The signed-in visitor, the same shape for every provider. */
export interface OAuthProfile {
  /** The provider's key in `useOAuth({ providers })`, such as `"github"`. */
  provider: string;
  /** The visitor's ID at the provider. Stable; link accounts by this. */
  id: string;
  email: string | null;
  /**
   * `true` only when the provider vouches that the visitor owns `email`.
   * Never link to an existing account by an email that isn't verified.
   */
  emailVerified: boolean;
  name: string | null;
  /** A handle, for providers that have one (GitHub `login`, X `username`). */
  username: string | null;
  avatar: string | null;
  /** The provider's own user record. */
  raw: Record<string, unknown>;
}

/** What `OAuthManager.callback()` returns. */
export interface OAuthCallbackResult {
  profile: OAuthProfile;
  tokens: OAuthTokens;
  /** The `returnTo` passed to `redirect()`, if it was allowed. */
  returnTo?: string;
  /** The SPA's PKCE challenge passed to `redirect()`; give it to `issueCode()`. */
  codeChallenge?: string;
}

/** What `verifyAccessToken()` gets. */
export interface AccessTokenContext {
  clientId: string;
  clientSecret: string | undefined;
  /** A request to the provider: the status and the JSON body. */
  request(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<{ status: number; body: Record<string, unknown> }>;
}

/** What `OAuthManager.verifyToken()` takes from a mobile app. */
export interface MobileTokens {
  /** OpenID providers (Google, Apple, Microsoft, LinkedIn, oidc()). */
  idToken?: string;
  /** OAuth 2.0 providers that can verify it (GitHub, Facebook, Discord). */
  accessToken?: string;
  /** The nonce the app sent to the provider's SDK, if any. */
  nonce?: string;
}

/** What else `profile()` gets besides the tokens and `http`. */
export interface ProfileContext {
  /**
   * The callback's parameters (query, or form body for `form_post`). Not
   * signed: use only for display data, such as Apple's first-login name.
   */
  params: Readonly<Record<string, unknown>>;
  clientId: string;
  clientSecret: string | undefined;
}

/** Fetches JSON from a provider's API; given to `profile()`. */
export interface ProviderHttp {
  /** GET `url` with the access token as a Bearer token. */
  getJson<T = Record<string, unknown>>(
    url: string,
    options?: { headers?: Record<string, string> },
  ): Promise<T>;
  /**
   * The OpenID userinfo response, or `null` when the provider has no
   * userinfo endpoint. Its `sub` is checked against the ID token's.
   */
  userinfo(): Promise<Record<string, unknown> | null>;
}

/** OpenID Connect settings for a provider; `oidc()` and `google()` fill them in. */
export interface OidcSettings {
  /**
   * The issuer. Unless the endpoints are given, they're read from
   * `<issuer>/.well-known/openid-configuration`.
   */
  issuer: string;
  /**
   * Accepted `iss` values, or a check for issuers that vary per account
   * (Microsoft's multi-tenant endpoints). Default `[issuer]`.
   */
  issuers?:
    | readonly string[]
    | ((iss: string, claims: Record<string, unknown>) => boolean);
  /** Signing keys. Default: from discovery. */
  jwksUri?: string;
  /** Default: from discovery. */
  userinfoUrl?: string;
  /** Allowed ID token algorithms. Default RS256/384/512, PS256/384/512, ES256/384/512. */
  algorithms?: readonly string[];
  /**
   * Extra checks on the verified claims, such as Google's `hd`. Return a
   * reason to refuse the sign-in, or nothing to accept it.
   */
  checkClaims?(claims: Record<string, unknown>): string | void;
}

/**
 * A provider, as `github()`, `google()` or `oauth2()` build it. Pass it to
 * `useOAuth({ providers })`.
 */
export interface OAuthProvider {
  /** Shown in error messages: "GitHub". */
  readonly displayName: string;
  readonly clientId: string | undefined;
  /** A string, or a function for secrets made per use (Apple's signed JWT). */
  readonly clientSecret: string | ((clientId: string) => string) | undefined;
  /**
   * Why the provider can't be used yet, such as keys missing from `.env`.
   * `useOAuth()` then leaves it off in development and tests, and fails to
   * start anywhere else.
   */
  readonly unconfigured?: string;
  /** Environment variables read when `clientId`/`clientSecret` aren't given. */
  readonly env?: { clientId?: string; clientSecret?: string };
  /** Required unless `oidc` is set (then discovery finds it). */
  readonly authorizeUrl?: string;
  /** Required unless `oidc` is set (then discovery finds it). */
  readonly tokenUrl?: string;
  /** Set for OpenID Connect providers: the ID token is then required and verified. */
  readonly oidc?: OidcSettings;
  readonly scopes: readonly string[];
  /** How scopes are joined in the authorize URL. Default a space. */
  readonly scopeSeparator?: string;
  /** Send a PKCE `S256` challenge. Default `true`. */
  readonly pkce?: boolean;
  /**
   * How the client authenticates at the token endpoint: `"post"` (in the
   * form body, the default) or `"basic"` (an Authorization header).
   */
  readonly tokenAuth?: "post" | "basic";
  /** Extra, fixed query parameters for the authorize URL. */
  readonly authorizeParams?: Readonly<Record<string, string>>;
  /**
   * `"form_post"`: the provider POSTs the callback (Apple). The callback
   * route must then accept POST, and the state cookie is `SameSite=None`
   * so the browser sends it on that cross-site POST.
   */
  readonly responseMode?: "query" | "form_post";
  /** Headers for every request to the provider. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * More client IDs whose ID tokens `verifyToken()` accepts: your iOS and
   * Android apps' own client IDs, or Apple's bundle ID.
   */
  readonly audiences?: readonly string[];
  /**
   * For `verifyToken()` with an access token: check with the provider that
   * the token was issued to this app (not to another app the visitor also
   * uses). Return a reason to refuse. Providers without it can't take
   * access tokens from mobile apps.
   */
  verifyAccessToken?(
    accessToken: string,
    context: AccessTokenContext,
  ): Promise<string | void>;
  /** Hosts allowed over plain http (tests, a local identity server). */
  readonly allowInsecure?: boolean;
  /** Read the visitor's profile with the tokens. */
  profile(
    tokens: OAuthTokens,
    http: ProviderHttp,
    context: ProfileContext,
  ): Promise<Omit<OAuthProfile, "provider">>;
}
