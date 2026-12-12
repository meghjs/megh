import { CanAuthorize, UnauthorizedException, type IRequest } from "@meghjs/core";

/** `@Authorized()`: signed in, or a 401 (which `loginPath` turns into /login). */
@CanAuthorize
export class AppAuthorization {
  async authorize(request: IRequest): Promise<boolean> {
    if (!request.user) throw new UnauthorizedException("Sign in to continue.");
    return true;
  }
}
