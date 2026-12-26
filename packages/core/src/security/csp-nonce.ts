import { randomBytes } from "crypto";
import {
  createContextKey,
  requestContext,
} from "../observability/request-context";

/**
 * @internal Set per request by `app.useSecurityHeaders()` when its CSP needs a
 * nonce for inline scripts. `value` is filled in by the first script that asks.
 */
export const CSP_NONCE_KEY = createContextKey<{ value?: string }>(
  "megh:csp-nonce",
);

/**
 * @internal ` nonce="..."` for an inline script Megh writes into a page, or
 * `""` when no policy needs one.
 */
export function nonceAttribute(): string {
  const nonce = requestContext.active
    ? requestContext.get(CSP_NONCE_KEY)
    : undefined;
  if (!nonce) return "";
  nonce.value ??= randomBytes(16).toString("base64");
  return ` nonce="${nonce.value}"`;
}
