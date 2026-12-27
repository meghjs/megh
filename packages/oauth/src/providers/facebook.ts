import { createHmac } from "crypto";
import { OAuthException } from "../errors";
import type { OAuthProvider } from "../types";
import { oauth2, str, type ProviderOptions } from "./oauth2";

export interface FacebookOptions extends ProviderOptions {
  /** The Graph API version. Default `v24.0`. */
  graphVersion?: string;
}

/**
 * Sign in with Facebook. Reads `FACEBOOK_CLIENT_ID` (the app ID) and
 * `FACEBOOK_CLIENT_SECRET` (the app secret) unless given.
 *
 * Graph calls carry an `appsecret_proof`. Facebook says nothing about
 * whether the email is verified, so `emailVerified` is `false`.
 */
export function facebook(options: FacebookOptions = {}): OAuthProvider {
  const version = options.graphVersion ?? "v24.0";
  return oauth2({
    displayName: "Facebook",
    authorizeUrl: `https://www.facebook.com/${version}/dialog/oauth`,
    tokenUrl: `https://graph.facebook.com/${version}/oauth/access_token`,
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: {
      clientId: "FACEBOOK_CLIENT_ID",
      clientSecret: "FACEBOOK_CLIENT_SECRET",
    },
    scopes: options.scopes ?? ["public_profile", "email"],
    scopeSeparator: ",",
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    pkce: options.pkce ?? true,
    // debug_token, asked with the app's own token: valid, and for this app.
    async verifyAccessToken(accessToken, { clientId, clientSecret, request }) {
      if (!clientSecret)
        return "Facebook needs the app secret to check tokens.";
      const url = new URL(`https://graph.facebook.com/${version}/debug_token`);
      url.searchParams.set("input_token", accessToken);
      url.searchParams.set("access_token", `${clientId}|${clientSecret}`);
      const { status, body } = await request(url.toString());
      const data = body.data as
        { is_valid?: unknown; app_id?: unknown } | undefined;
      if (status !== 200 || data?.is_valid !== true)
        return "Facebook says the token isn't valid.";
      if (String(data.app_id) !== clientId)
        return "The token was issued to another Facebook app.";
    },
    async profile(tokens, http, context) {
      const url = new URL(`https://graph.facebook.com/${version}/me`);
      url.searchParams.set("fields", "id,name,email,picture.type(large)");
      if (context.clientSecret) {
        url.searchParams.set(
          "appsecret_proof",
          createHmac("sha256", context.clientSecret)
            .update(tokens.accessToken)
            .digest("hex"),
        );
      }
      const user = await http.getJson(url.toString());
      if (typeof user.id !== "string" || user.id === "") {
        throw new OAuthException(
          "profile_failed",
          "facebook",
          "Facebook didn't return the account.",
        );
      }
      const picture = user.picture as { data?: { url?: unknown } } | undefined;
      return {
        id: user.id,
        email: str(user.email),
        emailVerified: false,
        name: str(user.name),
        username: null,
        avatar: str(picture?.data?.url),
        raw: user,
      };
    },
  });
}
