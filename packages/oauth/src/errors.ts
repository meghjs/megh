import { UnauthorizedException } from "./core";

/**
 * Why a sign-in failed. Safe to log and to branch on; the message is safe to
 * show the visitor.
 *
 * - `denied`: the visitor cancelled, the provider refused (`access_denied`),
 *   or the account isn't allowed (such as `google({ hostedDomain })`).
 * - `provider_error`: the provider redirected back with another `error`.
 * - `state_missing`: no sign-in in progress in this browser (the cookie is
 *   missing, expired, or was made for another provider or secret).
 * - `state_mismatch`: the `state` the provider returned isn't this browser's.
 * - `code_missing`: the callback carried no authorization code.
 * - `token_exchange_failed`: the provider rejected the code.
 * - `id_token_invalid`: the OpenID ID token failed verification (signature,
 *   issuer, audience, expiry or nonce).
 * - `profile_failed`: the provider's user info couldn't be read.
 * - `code_invalid`: a one-time code is unknown, used, expired, or its
 *   verifier doesn't match (`exchangeCode`).
 * - `access_token_invalid`: a mobile app's access token wasn't issued to
 *   this app, or the provider refused it (`verifyToken`).
 * - `provider_unreachable`: the provider didn't answer in time, or not with JSON.
 */
export type OAuthErrorReason =
  | "denied"
  | "provider_error"
  | "state_missing"
  | "state_mismatch"
  | "code_missing"
  | "token_exchange_failed"
  | "id_token_invalid"
  | "profile_failed"
  | "code_invalid"
  | "access_token_invalid"
  | "provider_unreachable";

/**
 * A failed sign-in: a 401 with a message that's safe to show. Catch it in the
 * callback route to send the visitor back to the login page instead.
 *
 * ```ts
 * try {
 *   const { profile } = await this.oauth.callback("github");
 * } catch (error) {
 *   if (error instanceof OAuthException) return Results.Redirect("/login?error=" + error.reason);
 *   throw error;
 * }
 * ```
 */
export class OAuthException extends UnauthorizedException {
  constructor(
    public readonly reason: OAuthErrorReason,
    public readonly provider: string,
    message: string,
    /** Why, in detail, for logs. Not shown to visitors. */
    public readonly detail?: string,
  ) {
    super(message);
    this.name = "OAuthException";
  }
}
