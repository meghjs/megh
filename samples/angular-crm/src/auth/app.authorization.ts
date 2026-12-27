import { CanAuthorize, HttpExceptions, type HttpRequest } from '@meghjs/core';
import { hasPermission, type Permission } from './permissions';
import type { User } from '../services/user.service';

/**
 * Runs for every route that needs a login (all of them except @Public ones).
 * `@Authorized({ permissions: [...] })` also asks for one of those permissions.
 */
@CanAuthorize
export class AppAuthorization {
  authorize(request: HttpRequest, options?: { permissions?: Permission[] }) {
    const user = request.user as User | undefined;
    // 401: useSession({ loginPath }) turns it into a redirect to /login.
    if (!user) throw HttpExceptions.unauthorized('Log in to continue.');
    if (options?.permissions?.length && !hasPermission(user, ...options.permissions)) return false; // 403
    // Only an explicit `true` lets the request through; anything else is 403.
    return true;
  }
}
