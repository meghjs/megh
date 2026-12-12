import type { OAuthProvider } from "../types";
import type { ProviderOptions } from "./oauth2";
import { oidc } from "./oidc";

/**
 * Sign in with LinkedIn ("Sign In with LinkedIn using OpenID Connect").
 * Reads `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` unless given.
 */
export function linkedin(options: ProviderOptions = {}): OAuthProvider {
  return oidc({
    displayName: "LinkedIn",
    issuer: "https://www.linkedin.com/oauth",
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    jwksUri: "https://www.linkedin.com/oauth/openid/jwks",
    userinfoUrl: "https://api.linkedin.com/v2/userinfo",
    algorithms: ["RS256"],
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: {
      clientId: "LINKEDIN_CLIENT_ID",
      clientSecret: "LINKEDIN_CLIENT_SECRET",
    },
    scopes: options.scopes ?? ["openid", "profile", "email"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    // LinkedIn reserves PKCE for native apps; the nonce binds the token.
    pkce: options.pkce ?? false,
  });
}
