import { createPrivateKey, sign, type KeyObject } from "crypto";
import { SystemUseError } from "../core";
import type { OAuthProvider } from "../types";
import { str, type ProviderOptions } from "./oauth2";
import { oidc, standardProfile } from "./oidc";

export interface AppleOptions extends Omit<ProviderOptions, "clientSecret"> {
  /** The Services ID, such as `com.example.web`. Default `APPLE_CLIENT_ID`. */
  clientId?: string;
  /** Your Apple Developer team ID. Default `APPLE_TEAM_ID`. */
  teamId?: string;
  /** The Sign in with Apple key's ID. Default `APPLE_KEY_ID`. */
  keyId?: string;
  /**
   * The key's `.p8` contents (PEM). Default `APPLE_PRIVATE_KEY`; `\n`
   * written as two characters in an env file is turned back into newlines.
   */
  privateKey?: string;
}

const APPLE = "https://appleid.apple.com";
/** Client secrets are made for a day and replaced an hour before they expire. */
const SECRET_LIFETIME_S = 24 * 60 * 60;
const SECRET_RENEW_S = 60 * 60;

/**
 * Sign in with Apple. Apple has no static client secret: it's a JWT signed
 * with your key (ES256), made here and renewed daily.
 *
 * Apple POSTs the callback (`response_mode=form_post`), so register a POST
 * route for it. The visitor's name arrives only on their first sign-in, in
 * that POST; save it then. The email may be a private relay address
 * (`raw.is_private_email`).
 *
 * ```ts
 * @Post("/apple/callback")
 * appleCallback() { return this.finish("apple"); }
 * ```
 */
export function apple(options: AppleOptions = {}): OAuthProvider {
  const teamId = options.teamId ?? process.env.APPLE_TEAM_ID;
  const keyId = options.keyId ?? process.env.APPLE_KEY_ID;
  const pem = (options.privateKey ?? process.env.APPLE_PRIVATE_KEY)?.replace(
    /\\n/g,
    "\n",
  );
  const missing = [
    !teamId && "teamId (APPLE_TEAM_ID)",
    !keyId && "keyId (APPLE_KEY_ID)",
    !pem && "privateKey (APPLE_PRIVATE_KEY)",
  ].filter(Boolean);
  // Reported by useOAuth(), which knows whether the app may start without it.
  const unconfigured = missing.length
    ? `apple() needs ${missing.join(", ")}`
    : undefined;
  const key = unconfigured ? undefined : loadKey(pem!);

  const provider = oidc({
    displayName: "Apple",
    issuer: APPLE,
    authorizeUrl: `${APPLE}/auth/authorize`,
    tokenUrl: `${APPLE}/auth/token`,
    jwksUri: `${APPLE}/auth/keys`,
    algorithms: ["RS256"],
    clientId: options.clientId,
    env: { clientId: "APPLE_CLIENT_ID" },
    scopes: options.scopes ?? ["openid", "name", "email"],
    authorizeParams: options.authorizeParams,
    audiences: options.audiences,
    responseMode: "form_post",
    // Apple doesn't document PKCE for web sign-in; the nonce binds the token.
    pkce: options.pkce ?? false,
    async profile(tokens, http, context) {
      const profile = await standardProfile(tokens, http);
      return {
        ...profile,
        name: firstLoginName(context.params.user) ?? profile.name,
      };
    },
  });

  let cached: { value: string; clientId: string; renewAt: number } | undefined;
  if (!key) return { ...provider, unconfigured };
  return {
    ...provider,
    // Given the client ID useOAuth() resolved.
    clientSecret: (clientId: string) => {
      const now = Math.floor(Date.now() / 1000);
      if (!cached || cached.clientId !== clientId || now >= cached.renewAt) {
        cached = {
          value: appleClientSecret({
            teamId: teamId!,
            keyId: keyId!,
            clientId,
            key,
            now,
          }),
          clientId,
          renewAt: now + SECRET_LIFETIME_S - SECRET_RENEW_S,
        };
      }
      return cached.value;
    },
  };
}

function loadKey(pem: string): KeyObject {
  let key: KeyObject;
  try {
    key = createPrivateKey(pem);
  } catch {
    throw new SystemUseError(
      "[Megh OAuth] apple() privateKey isn't a readable key. Paste the whole .p8 file, BEGIN and END lines included.",
    );
  }
  if (
    key.asymmetricKeyType !== "ec" ||
    key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  ) {
    throw new SystemUseError(
      "[Megh OAuth] apple() privateKey must be a Sign in with Apple key (EC P-256, the .p8 file).",
    );
  }
  return key;
}

/** The ES256 JWT Apple takes as the client secret. */
export function appleClientSecret(input: {
  teamId: string;
  keyId: string;
  clientId: string;
  key: KeyObject;
  now?: number;
}): string {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const part = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const head = part({ alg: "ES256", kid: input.keyId });
  const body = part({
    iss: input.teamId,
    iat: now,
    exp: now + SECRET_LIFETIME_S,
    aud: APPLE,
    sub: input.clientId,
  });
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), {
    key: input.key,
    dsaEncoding: "ieee-p1363",
  });
  return `${head}.${body}.${signature.toString("base64url")}`;
}

/** Apple's `user` form field, sent on the first sign-in only. */
function firstLoginName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try {
    const user = JSON.parse(raw) as {
      name?: { firstName?: unknown; lastName?: unknown };
    };
    const name = [str(user.name?.firstName), str(user.name?.lastName)]
      .filter(Boolean)
      .join(" ");
    return name.slice(0, 200) || null;
  } catch {
    return null;
  }
}
