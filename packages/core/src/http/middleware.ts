/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { warnDeprecated } from "../common/deprecated";
import { Injectable } from "../di";
import { HttpRequest, HttpReply } from "../core/types";
import { HttpExceptionTypes as HttpException } from "../common/exceptions";
import { AUTHORIZATION_META_KEY, PUBLIC_META_KEY } from "../common/container";
import { Constructor } from "../common/helpers";

export abstract class MeghMiddleware {
  abstract invoke(
    req: HttpRequest,
    res?: HttpReply,
  ): HttpRequest | HttpException | Promise<HttpRequest | HttpException>;
}

/**
 * Shape of an authorization handler registered with `app.useAuthorization`.
 * Authorization is fail-closed: return `true` to allow the request, return
 * `false` (or anything other than `true`) to deny with 403, or throw an
 * `HttpExceptions` error (such as 401 Unauthorized).
 */
export interface AuthorizeClass {
  authorize(req: HttpRequest, options?: any): boolean | Promise<boolean>;
}

/**
 * Marks a class as an authorization handler and registers it for DI.
 *
 *   @CanAuthorize
 *   class JwtAuthorization {
 *     authorize(req: HttpRequest, options?: { roles?: string[] }) {
 *       if (!req.user) throw HttpExceptions.unauthorized();
 *       return !options?.roles || options.roles.includes(req.user.role);
 *     }
 *   }
 *
 *   app.useAuthorization(JwtAuthorization);
 */
export function CanAuthorize(target: { new (...args: any[]): AuthorizeClass }) {
  if (typeof target.prototype.authorize !== "function") {
    throw new Error(
      `Class "${target.name}" must implement an "authorize" method.`,
    );
  }
  Injectable()(target);
}

/**
 * Augment this interface in your application to type `@Authorized({...})`
 * options globally and catch option typos at compile time:
 *
 * ```ts
 * declare module "@meghjs/core" {
 *   interface MeghAuthorizationOptions {
 *     roles?: ("admin" | "member")[];
 *     permissions?: string[];
 *   }
 * }
 * ```
 */
export interface MeghAuthorizationOptions {}

export type AuthorizedObjectOptions =
  keyof MeghAuthorizationOptions extends never
    ? { name?: string; [key: string]: any }
    : { name?: string } & MeghAuthorizationOptions;

/**
 * Options accepted by `@Authorized`.
 *
 * @example
 * // Use the default (only) authorizer
 * @Authorized()
 *
 * @example
 * // Select a named authorizer registered via useAuthorization({ jwt: JwtAuth })
 * @Authorized("jwt")
 * @Authorized({ name: "oauth" })
 * @Authorized({ name: "jwt", roles: ["admin"] })
 */
export type AuthorizedOptions = string | AuthorizedObjectOptions;

/** Options for `@Public()` and `.public()`. */
export interface PublicOptions {
  /**
   * When `true`, skip `useAuthentication()` on this route as well as
   * authorization. Useful for high-traffic public endpoints when your
   * authentication handler queries a database or session store.
   */
  skipAuth?: boolean;
}

/** @internal Metadata stored under `PUBLIC_META_KEY`. */
export interface PublicMetadata {
  skipAuth: boolean;
}

/**
 * Mark a controller or route as public, opting out of feature-level
 * `useAuthorization()`, controller-level `@Authorized()`, and the global
 * `useAuthorization(handler, { default })`.
 *
 * By default `useAuthentication()` still runs so public pages can read
 * `@AuthUser()` when a visitor is signed in. Pass `{ skipAuth: true }` to
 * skip authentication on this route too.
 *
 *   @Public()
 *   @Get("/status")
 *   status() {}
 *
 *   @Public({ skipAuth: true })
 *   @Get("/ping")
 *   ping() { return { ok: true }; }
 */
export function Public(
  options?: PublicOptions,
): ClassDecorator & MethodDecorator {
  const meta: PublicMetadata = { skipAuth: options?.skipAuth === true };
  return function (target: any, propertyKey?: string | symbol) {
    if (propertyKey !== undefined) {
      Reflect.defineMetadata(
        PUBLIC_META_KEY,
        meta,
        target.constructor,
        propertyKey,
      );
    } else {
      Reflect.defineMetadata(PUBLIC_META_KEY, meta, target);
    }
  } as ClassDecorator & MethodDecorator;
}

/**
 * What a route without `@Authorized` or `@Public` requires when a default is
 * set with `useAuthorization(handler, { default })`:
 *
 * - `"authenticated"`: a user from `useAuthentication()`, else 401.
 * - `true`: the default authorizer, like a bare `@Authorized()`.
 * - a name or `{ name, ...options }`: like `@Authorized(name)`.
 */
export type AuthorizationDefault = "authenticated" | true | AuthorizedOptions;

/** Options for `app.useAuthorization(handler, options)`. */
export interface UseAuthorizationOptions {
  /**
   * Protect every controller and inline route that has neither `@Authorized`
   * nor `@Public`. Off by default. Health probes, the OpenAPI UI and static
   * files are not routes Megh authorizes, so they stay public.
   */
  default?: AuthorizationDefault;
}

export function Authorized(): ClassDecorator & MethodDecorator;
export function Authorized(
  options: AuthorizedOptions,
): ClassDecorator & MethodDecorator;
export function Authorized(
  options: AuthorizedOptions = {},
): MethodDecorator | ClassDecorator {
  // Normalise to { name?, ...rest } so the router always sees a consistent shape
  const normalised: { name?: string; [key: string]: any } =
    typeof options === "string" ? { name: options } : options;

  return function (
    target: any,
    propertyKey?: string | symbol,
    descriptor?: PropertyDescriptor,
  ) {
    if (propertyKey && descriptor) {
      Reflect.defineMetadata(
        AUTHORIZATION_META_KEY,
        { authorize: true, options: normalised },
        target.constructor,
        propertyKey,
      );
    } else {
      Reflect.defineMetadata(
        AUTHORIZATION_META_KEY,
        { authorize: true, options: normalised },
        target,
      );
    }
  };
}

type OptionalKeys<T> = {
  [K in keyof T]-?: {} extends Pick<T, K> ? K : never;
}[keyof T];
type AllOptional<T> =
  Exclude<keyof T, OptionalKeys<T>> extends never ? true : false;

/**
 * Create a strongly-typed `@Authorized` decorator, optionally bound to a named
 * authorizer registered via `app.useAuthorization({ [name]: Handler })`.
 *
 * ```ts
 * export const RequireRole = createAuthorizedDecorator<{ roles: ("admin" | "editor")[] }>("jwt");
 *
 * @RequireRole({ roles: ["admin"] })
 * @Get("/stats")
 * stats() {}
 * ```
 */
export function createAuthorizedDecorator<
  TOptions extends Record<string, any> = Record<string, never>,
>(
  name?: string,
): AllOptional<TOptions> extends true
  ? (options?: TOptions) => ClassDecorator & MethodDecorator
  : (options: TOptions) => ClassDecorator & MethodDecorator {
  return ((options?: TOptions) => {
    const merged: Record<string, any> = {
      ...(name !== undefined ? { name } : {}),
      ...(options ?? {}),
    };
    return Authorized(merged as AuthorizedOptions);
  }) as any;
}

export function AppMiddleware(target: Constructor<MeghMiddleware>) {
  if (typeof target.prototype.invoke !== "function") {
    throw new Error(
      `Class "${target.name}" must implement an "invoke" method.`,
    );
  }

  Injectable()(target);
}

/** Options for `@UseMiddlewares()` and inline `.useMiddlewares()`. */
export interface UseMiddlewareOptions {
  /**
   * Run this middleware *before* `useAuthentication()`. By default, feature,
   * controller, and route middleware run after authentication so they can read
   * `request.user` and `requestContext.user`.
   */
  beforeAuth?: boolean;
}

/** Options for `app.useMiddlewares()`. */
export interface GlobalMiddlewareOptions {
  /**
   * Run this global middleware *after* `useAuthentication()` so it can read
   * `request.user` and `requestContext.user`. By default, global middleware
   * runs before authentication (useful for IP allowlists and early guards).
   */
  afterAuth?: boolean;
}

/**
 * A decorator function that applies one or more middleware to a class or a method.
 *
 * When applied to a class, the middleware are registered for the entire controller.
 * When applied to a method, the middleware are registered for that specific route.
 *
 * Classes are resolved through the DI container when the route is registered,
 * so middleware can use constructor injection. They run after authentication
 * (so `request.user` is populated) and before authorization, class-level before
 * method-level. Pass `{ beforeAuth: true }` to run before authentication.
 *
 * @param options - A single middleware instance/class or an array of middleware instances/classes to be applied.
 * @param config - Optional placement configuration (`{ beforeAuth: true }`).
 * @returns A decorator that registers the middleware metadata.
 */
export function UseMiddlewares<
  T extends MeghMiddleware | (new (...args: any[]) => MeghMiddleware),
>(
  options: T | T[],
  config?: UseMiddlewareOptions,
): MethodDecorator & ClassDecorator {
  const beforeAuth = config?.beforeAuth === true;
  const ctrlKey = beforeAuth
    ? "controller:middleware:before-auth"
    : "controller:middleware";
  const routeKey = beforeAuth
    ? "route:middleware:before-auth"
    : "route:middleware";

  return function (
    target: Object | Function,
    propertyKey?: string | symbol,
    descriptor?: PropertyDescriptor,
  ) {
    const middlewareList = Array.isArray(options) ? options : [options];
    if (typeof target === "function" && !propertyKey) {
      const existingMiddlewares = Reflect.getMetadata(ctrlKey, target) || [];
      Reflect.defineMetadata(
        ctrlKey,
        [...existingMiddlewares, ...middlewareList],
        target,
      );
    } else if (descriptor) {
      const existingMiddlewares =
        Reflect.getMetadata(routeKey, target, propertyKey!) || [];
      Reflect.defineMetadata(
        routeKey,
        [...existingMiddlewares, ...middlewareList],
        target,
        propertyKey!,
      );
    }
  };
}

/** @deprecated Use {@link UseMiddlewares}. Removed in 1.0. */
export function UseMiddleware(
  ...args: Parameters<typeof UseMiddlewares>
): MethodDecorator & ClassDecorator {
  warnDeprecated("@UseMiddleware", "@UseMiddlewares");
  return UseMiddlewares(...args);
}
