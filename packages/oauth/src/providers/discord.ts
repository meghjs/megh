import { OAuthException } from "../errors";
import type { OAuthProvider } from "../types";
import { oauth2, str, type ProviderOptions } from "./oauth2";

/**
 * Sign in with Discord. Reads `DISCORD_CLIENT_ID` and
 * `DISCORD_CLIENT_SECRET` unless given. `emailVerified` is Discord's
 * `verified` flag.
 */
export function discord(options: ProviderOptions = {}): OAuthProvider {
  return oauth2({
    displayName: "Discord",
    authorizeUrl: "https://discord.com/oauth2/authorize",
    tokenUrl: "https://discord.com/api/oauth2/token",
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: {
      clientId: "DISCORD_CLIENT_ID",
      clientSecret: "DISCORD_CLIENT_SECRET",
    },
    scopes: options.scopes ?? ["identify", "email"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    pkce: options.pkce ?? true,
    // The token's own authorization names the application it belongs to.
    async verifyAccessToken(accessToken, { clientId, request }) {
      const { status, body } = await request(
        "https://discord.com/api/oauth2/@me",
        {
          headers: { authorization: `Bearer ${accessToken}` },
        },
      );
      const app = body.application as { id?: unknown } | undefined;
      if (status !== 200) return `Discord refused the token (HTTP ${status}).`;
      if (String(app?.id) !== clientId)
        return "The token was issued to another Discord app.";
    },
    async profile(_tokens, http) {
      const user = await http.getJson("https://discord.com/api/users/@me");
      if (typeof user.id !== "string" || user.id === "") {
        throw new OAuthException(
          "profile_failed",
          "discord",
          "Discord didn't return the account.",
        );
      }
      const avatar = str(user.avatar);
      return {
        id: user.id,
        email: str(user.email),
        emailVerified: user.verified === true && !!str(user.email),
        name: str(user.global_name) ?? str(user.username),
        username: str(user.username),
        avatar:
          avatar && /^[A-Za-z0-9_]+$/.test(avatar) && /^\d+$/.test(user.id)
            ? `https://cdn.discordapp.com/avatars/${user.id}/${avatar}.png`
            : null,
        raw: user,
      };
    },
  });
}
