import { SystemUseError } from "../core";
import type { OAuthProvider } from "../types";
import { str, type ProviderOptions } from "./oauth2";
import { oidc } from "./oidc";

export interface MicrosoftOptions extends ProviderOptions {
  /**
   * Who may sign in:
   * - `"common"` (default): work, school and personal Microsoft accounts;
   * - `"organizations"`: work and school accounts only;
   * - `"consumers"`: personal accounts only;
   * - a tenant ID (a GUID): accounts of that one tenant.
   */
  tenant?: string;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The tenant every personal Microsoft account belongs to. */
export const MICROSOFT_CONSUMERS_TENANT =
  "9188040d-6c67-4c5b-b112-36a304b66dad";

/**
 * Sign in with Microsoft (Entra ID, formerly Azure AD, and personal
 * accounts). Reads `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`
 * unless given.
 *
 * The issuer is checked against the account's own tenant (`tid`) and the
 * `tenant` option, so a token from another tenant can't sign in to a
 * single-tenant app.
 *
 * `emailVerified` is `false` unless the token carries Microsoft's
 * `xms_edov` claim: an Entra account's email is set by its tenant's admin
 * and isn't proof of ownership, so never link accounts by it alone.
 */
export function microsoft(options: MicrosoftOptions = {}): OAuthProvider {
  const tenant = (options.tenant ?? "common").toLowerCase();
  const named = ["common", "organizations", "consumers"].includes(tenant);
  if (!named && !GUID.test(tenant)) {
    throw new SystemUseError(
      `[Megh OAuth] microsoft({ tenant }) must be "common", "organizations", "consumers" or a tenant ID (a GUID); got ${JSON.stringify(options.tenant)}.`,
    );
  }
  const base = `https://login.microsoftonline.com/${tenant}`;

  return oidc({
    displayName: "Microsoft",
    issuer: `${base}/v2.0`,
    issuers: (iss, claims) => {
      const tid = claims.tid;
      if (typeof tid !== "string" || !GUID.test(tid)) return false;
      if (iss !== `https://login.microsoftonline.com/${tid}/v2.0`) return false;
      const id = tid.toLowerCase();
      if (tenant === "common") return true;
      if (tenant === "organizations") return id !== MICROSOFT_CONSUMERS_TENANT;
      if (tenant === "consumers") return id === MICROSOFT_CONSUMERS_TENANT;
      return id === tenant;
    },
    authorizeUrl: `${base}/oauth2/v2.0/authorize`,
    tokenUrl: `${base}/oauth2/v2.0/token`,
    jwksUri: `${base}/discovery/v2.0/keys`,
    algorithms: ["RS256"],
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    env: {
      clientId: "MICROSOFT_CLIENT_ID",
      clientSecret: "MICROSOFT_CLIENT_SECRET",
    },
    scopes: options.scopes ?? ["openid", "email", "profile"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    pkce: options.pkce,
    async profile(tokens) {
      const claims = tokens.idTokenClaims ?? {};
      return {
        id: String(claims.sub),
        email: str(claims.email),
        emailVerified: claims.xms_edov === true || claims.xms_edov === "1",
        name: str(claims.name),
        // Often an email-looking UPN, but unverified: a username only.
        username: str(claims.preferred_username),
        avatar: null,
        raw: claims,
      };
    },
  });
}
