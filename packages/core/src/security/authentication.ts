/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { AUTHENTICATION_META_KEY } from "../common/container";
import { Constructor } from "../common/helpers";
import { HttpRequest } from "../core/types";

/**
 * Base class for an authentication handler.
 *
 * Register one or more with `app.useAuthentication(MyAuth)` (or an array /
 * named map). They run once per request before post-auth middleware and
 * authorization; the first handler that returns a non-null/non-undefined value
 * sets `request.user` — the value `@AuthUser()` injects into controller
 * methods.
 *
 * Returning `null` or `undefined` leaves `request.user` unset. Authentication
 * only establishes *who* the caller is; rejecting anonymous callers is the job
 * of an authorization handler or the route itself.
 *
 * @example
 * ```ts
 * @AppService
 * class JwtAuthentication extends MeghAuthentication<User> {
 *   async authenticate(request: HttpRequest) {
 *     const header = request.headers.authorization;
 *     if (!header?.startsWith("Bearer ")) return null;
 *     return verifyToken(header.slice(7));
 *   }
 * }
 *
 * app.useAuthentication(JwtAuthentication);
 * // or a chain:
 * app.useAuthentication([SessionAuthentication, JwtAuthentication]);
 * // or named schemes:
 * app.useAuthentication({ session: SessionAuthentication, jwt: JwtAuthentication });
 * ```
 */
export abstract class MeghAuthentication<TUser = any> {
  /**
   * Resolve the current user from the request.
   *
   * @returns the authenticated user, or `null`/`undefined` when the request
   *          carries no valid credentials.
   */
  abstract authenticate(
    request: HttpRequest,
  ): TUser | null | undefined | Promise<TUser | null | undefined>;
}

/**
 * What `app.useAuthentication()` accepts:
 * - a single authentication class
 * - an ordered array of classes (tried in order; first non-null user wins)
 * - a map of named schemes (tried in order by default, or selected per
 *   feature/controller/route with `@Authenticate(...)`)
 */
export type AuthenticationHandlers =
  | Constructor<MeghAuthentication>
  | Constructor<MeghAuthentication>[]
  | Record<string, Constructor<MeghAuthentication>>;

/**
 * Choose which named authentication handler(s) run for a controller or route.
 * Requires registering named handlers via `app.useAuthentication({ jwt: ..., apiKey: ... })`.
 *
 *   @Authenticate("apiKey")
 *   @Authenticate(["session", "jwt"])
 */
export function Authenticate(
  schemes: string | string[],
): ClassDecorator & MethodDecorator {
  const list = Array.isArray(schemes) ? [...schemes] : [schemes];
  return function (target: any, propertyKey?: string | symbol) {
    if (propertyKey !== undefined) {
      Reflect.defineMetadata(
        AUTHENTICATION_META_KEY,
        list,
        target.constructor,
        propertyKey,
      );
    } else {
      Reflect.defineMetadata(AUTHENTICATION_META_KEY, list, target);
    }
  } as ClassDecorator & MethodDecorator;
}
