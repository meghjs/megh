import { sessionOf } from "../http/session";
import { csrfToken } from "../security/csrf";

/**
 * @internal What every view rendered for a request gets: `session`, and the
 * `csrfToken()` function. A function, because asking for a token starts a
 * session, and most pages don't need one.
 */
export function viewDefaults(request: unknown): Record<string, unknown> {
  const session = sessionOf(request);
  return session ? { session, csrfToken } : {};
}
