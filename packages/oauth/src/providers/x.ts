import { OAuthException } from "../errors";
import type { OAuthProvider } from "../types";
import { oauth2, str, type ProviderOptions } from "./oauth2";

/**
 * Sign in with X (formerly Twitter), OAuth 2.0 with PKCE. Reads
 * `X_CLIENT_ID` and `X_CLIENT_SECRET` unless given. X doesn't share the
 * email, so `email` is `null`; link accounts by `id`.
 */
export function x(options: ProviderOptions = {}): OAuthProvider {
  return oauth2({
    displayName: "X",
    authorizeUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: { clientId: "X_CLIENT_ID", clientSecret: "X_CLIENT_SECRET" },
    // users.read needs tweet.read.
    scopes: options.scopes ?? ["users.read", "tweet.read"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    // X requires PKCE, and confidential clients authenticate with Basic.
    pkce: true,
    tokenAuth: "basic",
    async profile(_tokens, http) {
      const body = await http.getJson<{ data?: Record<string, unknown> }>(
        "https://api.x.com/2/users/me?user.fields=profile_image_url",
      );
      const user = body.data;
      if (!user || typeof user.id !== "string" || user.id === "") {
        throw new OAuthException(
          "profile_failed",
          "x",
          "X didn't return the account.",
        );
      }
      return {
        id: user.id,
        email: null,
        emailVerified: false,
        name: str(user.name),
        username: str(user.username),
        avatar: str(user.profile_image_url),
        raw: user,
      };
    },
  });
}
