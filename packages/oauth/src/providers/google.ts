import type { OAuthProvider } from "../types";
import type { ProviderOptions } from "./oauth2";
import { oidc } from "./oidc";

export interface GoogleOptions extends ProviderOptions {
  /**
   * Only accept accounts of this Google Workspace domain, such as
   * `example.com`. Sent as `hd` and checked on the ID token, since the
   * parameter alone is only a hint the visitor can change.
   */
  hostedDomain?: string;
}

/**
 * Sign in with Google. Reads `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
 * unless given. The ID token is verified against Google's keys;
 * `emailVerified` is Google's `email_verified` claim.
 */
export function google(options: GoogleOptions = {}): OAuthProvider {
  const domain = options.hostedDomain;
  return oidc({
    displayName: "Google",
    issuer: "https://accounts.google.com",
    // Google's ID tokens use either form.
    issuers: ["https://accounts.google.com", "accounts.google.com"],
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    jwksUri: "https://www.googleapis.com/oauth2/v3/certs",
    userinfoUrl: "https://openidconnect.googleapis.com/v1/userinfo",
    algorithms: ["RS256"],
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: { clientId: "GOOGLE_CLIENT_ID", clientSecret: "GOOGLE_CLIENT_SECRET" },
    scopes: options.scopes ?? ["openid", "email", "profile"],
    authorizeParams: {
      ...(domain ? { hd: domain } : {}),
      ...options.authorizeParams,
    },
    audiences: options.audiences,
    checkClaims: domain
      ? (claims) =>
          claims.hd === domain
            ? undefined
            : `The account isn't in the ${domain} Google Workspace.`
      : undefined,
  });
}
