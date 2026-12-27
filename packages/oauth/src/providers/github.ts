import { OAuthException } from "../errors";
import { isLocalUrl } from "../http";
import type { OAuthProvider } from "../types";
import { oauth2, str, type ProviderOptions } from "./oauth2";

export interface GitHubOptions extends ProviderOptions {
  /**
   * A GitHub Enterprise Server, such as `https://github.example.com`. The
   * API is then read from `<url>/api/v3`.
   */
  enterpriseUrl?: string;
}

interface GitHubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

/**
 * Sign in with GitHub (an OAuth App or a GitHub App's user authorization).
 * Reads `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` unless given.
 *
 * The email is the account's primary address, and only counts as verified
 * when GitHub says so. It needs the `user:email` scope (on by default).
 */
export function github(options: GitHubOptions = {}): OAuthProvider {
  const web = (options.enterpriseUrl ?? "https://github.com").replace(
    /\/+$/,
    "",
  );
  const api = options.enterpriseUrl
    ? `${web}/api/v3`
    : "https://api.github.com";
  return oauth2({
    displayName: "GitHub",
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: { clientId: "GITHUB_CLIENT_ID", clientSecret: "GITHUB_CLIENT_SECRET" },
    authorizeUrl: `${web}/login/oauth/authorize`,
    tokenUrl: `${web}/login/oauth/access_token`,
    scopes: options.scopes ?? ["read:user", "user:email"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    headers: { "x-github-api-version": "2022-11-28" },
    allowInsecure: isLocalUrl(options.enterpriseUrl),
    // GitHub's "check a token" API: 200 only for a token of this app.
    async verifyAccessToken(accessToken, { clientId, clientSecret, request }) {
      if (!clientSecret)
        return "GitHub needs the client secret to check tokens.";
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString(
        "base64",
      );
      const { status } = await request(
        `${api}/applications/${encodeURIComponent(clientId)}/token`,
        {
          method: "POST",
          headers: {
            authorization: `Basic ${basic}`,
            accept: "application/vnd.github+json",
            "content-type": "application/json",
          },
          body: JSON.stringify({ access_token: accessToken }),
        },
      );
      if (status !== 200)
        return `GitHub doesn't know this token for the app (HTTP ${status}).`;
    },
    async profile(_tokens, http) {
      const user = await http.getJson(`${api}/user`, {
        headers: { accept: "application/vnd.github+json" },
      });
      if (user.id === undefined || user.id === null) {
        throw new OAuthException(
          "profile_failed",
          "github",
          "GitHub didn't return the account.",
        );
      }

      let email: string | null = null;
      let emailVerified = false;
      try {
        const emails = await http.getJson<GitHubEmail[]>(`${api}/user/emails`, {
          headers: { accept: "application/vnd.github+json" },
        });
        const list = Array.isArray(emails) ? emails : [];
        const chosen =
          list.find((e) => e.primary && e.verified) ??
          list.find((e) => e.verified);
        if (chosen) {
          email = chosen.email;
          emailVerified = true;
        }
      } catch (error) {
        // No user:email scope: fall back to the public email, unverified.
        if (!(error instanceof OAuthException) || error.reason !== "profile_failed")
          throw error;
      }
      if (!email) email = str(user.email);

      return {
        id: String(user.id),
        email,
        emailVerified,
        name: str(user.name) ?? str(user.login),
        username: str(user.login),
        avatar: str(user.avatar_url),
        raw: user,
      };
    },
  });
}
