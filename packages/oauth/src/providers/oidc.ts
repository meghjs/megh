import { isLocalUrl } from "../http";
import type {
  ProfileContext,
  OAuthProfile,
  OAuthProvider,
  OAuthTokens,
  OidcSettings,
  ProviderHttp,
} from "../types";
import { str, type ProviderOptions } from "./oauth2";

export interface OidcProviderOptions extends ProviderOptions {
  /** The issuer, such as `https://id.example.com/realms/app`. */
  issuer: string;
  /** Shown in error messages. Default "the provider". */
  displayName?: string;
  /** Accepted `iss` values, or a check for issuers that vary per account. Default `[issuer]`. */
  issuers?:
    string[] | ((iss: string, claims: Record<string, unknown>) => boolean);
  /** Skip discovery by giving the endpoints. */
  authorizeUrl?: string;
  tokenUrl?: string;
  jwksUri?: string;
  userinfoUrl?: string;
  /** Allowed ID token algorithms. Default: RSA, RSA-PSS and ECDSA ones. */
  algorithms?: string[];
  /** Extra checks on the verified claims; return a reason to refuse. */
  checkClaims?(claims: Record<string, unknown>): string | void;
  /** `"post"` (default) or `"basic"`. */
  tokenAuth?: "post" | "basic";
  /** `"form_post"` for providers that POST the callback. */
  responseMode?: "query" | "form_post";
  /** Environment variables to read the client ID and secret from. */
  env?: { clientId?: string; clientSecret?: string };
  /** Replace the default profile mapping (standard OpenID claims). */
  profile?(
    tokens: OAuthTokens,
    http: ProviderHttp,
    context: ProfileContext,
  ): Promise<Omit<OAuthProfile, "provider">>;
}

/**
 * Any OpenID Connect provider (Keycloak, Auth0, Okta, Authentik, Zitadel, …),
 * from its issuer. The endpoints come from the issuer's discovery document,
 * and the ID token is verified against its published keys.
 *
 * ```ts
 * keycloak: oidc({
 *   displayName: "Keycloak",
 *   issuer: "https://id.example.com/realms/app",
 *   clientId: env.KEYCLOAK_CLIENT_ID,
 *   clientSecret: env.KEYCLOAK_CLIENT_SECRET,
 * })
 * ```
 */
export function oidc(options: OidcProviderOptions): OAuthProvider {
  const settings: OidcSettings = {
    issuer: options.issuer,
    issuers:
      typeof options.issuers === "function"
        ? options.issuers
        : options.issuers
          ? [...options.issuers]
          : undefined,
    jwksUri: options.jwksUri,
    userinfoUrl: options.userinfoUrl,
    algorithms: options.algorithms ? [...options.algorithms] : undefined,
    checkClaims: options.checkClaims,
  };
  const scopes = options.scopes ?? ["openid", "email", "profile"];
  return {
    displayName: options.displayName ?? "the provider",
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: options.env,
    authorizeUrl: options.authorizeUrl,
    tokenUrl: options.tokenUrl,
    oidc: settings,
    scopes: scopes.includes("openid") ? scopes : ["openid", ...scopes],
    pkce: options.pkce ?? true,
    audiences: options.audiences ? [...options.audiences] : undefined,
    responseMode: options.responseMode,
    tokenAuth: options.tokenAuth ?? "post",
    authorizeParams: { ...options.authorizeParams },
    allowInsecure: isLocalUrl(options.issuer),
    profile: options.profile ?? standardProfile,
  };
}

/**
 * The profile from standard OpenID claims: the verified ID token first,
 * then the userinfo endpoint for anything it leaves out.
 */
export async function standardProfile(
  tokens: OAuthTokens,
  http: ProviderHttp,
): Promise<Omit<OAuthProfile, "provider">> {
  const fromToken = tokens.idTokenClaims ?? {};
  let claims = fromToken;
  if (!str(fromToken.email) || !str(fromToken.name)) {
    const info = await http.userinfo();
    // The ID token is signed; userinfo only fills gaps.
    if (info) claims = { ...info, ...fromToken };
  }
  const given = str(claims.given_name);
  const family = str(claims.family_name);
  return {
    id: String(claims.sub),
    email: str(claims.email),
    // Some providers send "true" as a string.
    emailVerified:
      claims.email_verified === true || claims.email_verified === "true",
    name:
      str(claims.name) ?? ([given, family].filter(Boolean).join(" ") || null),
    username: str(claims.preferred_username) ?? str(claims.nickname),
    avatar: str(claims.picture),
    raw: claims,
  };
}
