/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import type { Constructor } from "../common/helpers";
import { SystemUseError } from "../common/exceptions/system-exception";
import type { HttpRequest } from "../core/types";
import { Container, Injectable } from "../di";

/**
 * Runs around a route handler: before it, after it, or instead of it. Mark
 * the class `@AppInterceptor` and apply it with `@UseInterceptors()`, or to
 * every route with `app.useInterceptors([...])`.
 *
 * ```ts
 * @AppInterceptor
 * export class TimingInterceptor extends MeghInterceptor {
 *   private readonly logger = inject(LoggerService);
 *
 *   async intercept(req: HttpRequest, next: () => Promise<unknown>) {
 *     const start = performance.now();
 *     const result = await next();
 *     this.logger.info('handled', { ms: performance.now() - start });
 *     return result;
 *   }
 * }
 * ```
 *
 * One instance serves every request, so don't keep request data on `this`.
 */
export abstract class MeghInterceptor {
  /**
   * `next()` runs the next interceptor, and the handler after the last one,
   * and resolves to what it returned. What this method returns is sent instead:
   * return the result of `next()` to leave it unchanged. Without calling
   * `next()`, the handler doesn't run. Calling it twice is an error.
   */
  abstract intercept(
    req: HttpRequest,
    next: () => Promise<unknown>,
  ): Promise<unknown>;
}

/** An interceptor class (resolved through DI) or an instance. */
export type InterceptorLike = MeghInterceptor | Constructor<MeghInterceptor>;

/** Register an interceptor class for DI. Throws if it has no `intercept` method. */
export function AppInterceptor(target: Constructor<MeghInterceptor>) {
  if (typeof target.prototype.intercept !== "function") {
    throw new Error(
      `Class "${target.name}" must implement an "intercept" method.`,
    );
  }
  Injectable()(target);
}

const INTERCEPTORS_META_KEY = Symbol.for("megh:interceptors");

/**
 * Run interceptors around one route, or every route of a controller. The
 * first one listed is the outermost.
 *
 * ```ts
 * @UseInterceptors(TimingInterceptor, new CacheInterceptor(60))
 * @Get('/report')
 * report() { … }
 * ```
 *
 * They run after authentication, authorization and validation. The app's and
 * the feature's go around the controller's, which go around the route's.
 */
export function UseInterceptors(
  ...interceptors: InterceptorLike[]
): ClassDecorator & MethodDecorator {
  return (target: object, propertyKey?: string | symbol) => {
    const args: [object, (string | symbol)?] =
      propertyKey === undefined ? [target] : [target, propertyKey];
    const get = Reflect.getMetadata as (
      key: symbol,
      ...args: unknown[]
    ) => InterceptorLike[] | undefined;
    const define = Reflect.defineMetadata as (
      key: symbol,
      value: InterceptorLike[],
      ...args: unknown[]
    ) => void;
    define(
      INTERCEPTORS_META_KEY,
      [...(get(INTERCEPTORS_META_KEY, ...args) ?? []), ...interceptors],
      ...args,
    );
  };
}

/** `@UseInterceptors` on a controller, then on one of its methods. */
export function declaredInterceptors(
  controller: Function,
  method: string,
): InterceptorLike[] {
  return [
    ...(Reflect.getMetadata(INTERCEPTORS_META_KEY, controller) ?? []),
    ...(Reflect.getMetadata(
      INTERCEPTORS_META_KEY,
      controller.prototype,
      method,
    ) ?? []),
  ];
}

/** Runs `handler` inside a route's interceptors. */
export type InterceptorChain = (
  req: HttpRequest,
  handler: () => unknown,
) => Promise<unknown>;

/**
 * Resolve a route's interceptors, outermost first, into one function, or
 * `undefined` when there are none. `where` names the route in errors.
 */
export function buildInterceptorChain(
  interceptors: InterceptorLike[],
  where: string,
): InterceptorChain | undefined {
  if (interceptors.length === 0) return undefined;
  const chain = interceptors.map((item) => {
    const isClass = typeof item === "function";
    const { intercept } = (isClass ? item.prototype : item) ?? {};
    if (typeof intercept !== "function") {
      throw new SystemUseError(
        `[Megh] ${where}: ${isClass ? item.name : String(item)} is not an interceptor. ` +
          "Pass a class that extends MeghInterceptor, or an instance of one.",
      );
    }
    return isClass ? Container.get<MeghInterceptor>(item) : item;
  });

  const run = async (
    index: number,
    req: HttpRequest,
    handler: () => unknown,
  ): Promise<unknown> => {
    if (index === chain.length) return handler();
    const interceptor = chain[index];
    let called = false;
    return interceptor.intercept(req, async () => {
      if (called) {
        throw new SystemUseError(
          `[Megh] ${where}: ${interceptor.constructor.name} called next() twice. The handler can only run once per request.`,
        );
      }
      called = true;
      return run(index + 1, req, handler);
    });
  };
  return (req, handler) => run(0, req, handler);
}
