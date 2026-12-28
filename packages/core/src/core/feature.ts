/**
 * Features: a vertical slice of an app (controllers, middleware, tasks,
 * workers, health checks, hooks) declared in its own file and plugged into
 * the app with `app.useFeatures()`.
 *
 *   // src/features/users/users.feature.ts
 *   const users = Megh.createFeature("users");
 *   users
 *     .usePrefix("/users")
 *     .useAuthorization()
 *     .useControllers([UsersController, ProfileController]);
 *   export default users;
 *
 *   // app.ts
 *   app.useFeatures([users]);              // or { auto: true }
 *
 * A feature's prefix, middleware, version and exception filters apply only
 * to its own controllers. The DI container stays shared: a feature groups
 * registrations, it doesn't hide its services from other features.
 */
import { warnDeprecated } from "../common/deprecated";
import { Constructor } from "../common/helpers";
import { SystemUseError } from "../common/exceptions/system-exception";
import type {
  AuthorizedOptions,
  MeghMiddleware,
  UseMiddlewareOptions,
} from "../http/middleware";
import type { InterceptorLike } from "../http/interceptor";
import type { ExceptionFilterLike } from "../errors";
import type { HealthCheck } from "../observability/health";
import type { LifecycleHook } from "./interfaces";

export type FeatureMiddleware = MeghMiddleware | Constructor<MeghMiddleware>;

/** `useControllers({ auto: true, path? })` on a feature: path defaults to `src/features/<name>`. */
export type FeatureControllerScan = { auto: true; path?: string };

/** What a feature applies to each of its controller routes. @internal */
export interface FeatureRouteOptions {
  name: string;
  prefix: string;
  beforeAuthMiddlewares: FeatureMiddleware[];
  middlewares: FeatureMiddleware[];
  interceptors: InterceptorLike[];
  authentication?: string[];
  authorization?: { name?: string; [key: string]: any };
  version?: string | string[];
  filters: ExceptionFilterLike[];
}

const FEATURE_BRAND = Symbol.for("megh.feature");

export class MeghFeature {
  readonly [FEATURE_BRAND] = true;

  /** @internal */ prefix = "";
  /** @internal */ beforeAuthMiddlewares: FeatureMiddleware[] = [];
  /** @internal */ middlewares: FeatureMiddleware[] = [];
  /** @internal */ interceptors: InterceptorLike[] = [];
  /** @internal */ authentication?: string[];
  /** @internal */ authorization?: { name?: string; [key: string]: any };
  /** @internal */ version: string | string[] | undefined;
  /** @internal */ filters: ExceptionFilterLike[] = [];
  /** @internal */ controllers: Constructor[] = [];
  /** @internal */ controllerScans: string[] = [];
  /** @internal */ tasks: Constructor[] = [];
  /** @internal */ workers: Constructor<object>[] = [];
  /** @internal */ healthChecks: [string, HealthCheck][] = [];
  /** @internal */ hooks: Record<"init" | "ready" | "close", LifecycleHook[]> =
    {
      init: [],
      ready: [],
      close: [],
    };
  private installed = false;

  constructor(readonly name: string) {
    if (typeof name !== "string" || name.trim() === "") {
      throw new SystemUseError(
        "[Megh] createFeature() needs a name, such as Megh.createFeature('users').",
      );
    }
  }

  /**
   * Put `prefix` in front of the feature's controller routes, after the
   * global prefix: `/api` + `/billing` + `@Controller("/invoices")`.
   */
  usePrefix(prefix: string) {
    this.assertNotInstalled("usePrefix");
    this.prefix = prefix;
    return this;
  }

  /**
   * Middleware for the feature's routes only. Runs after authentication (so
   * `request.user` is populated) and before `@UseMiddlewares` on the controller
   * and route. Pass `{ beforeAuth: true }` to run before authentication.
   */
  useMiddlewares(
    middlewares: FeatureMiddleware[],
    options?: UseMiddlewareOptions,
  ) {
    this.assertNotInstalled("useMiddlewares");
    if (options?.beforeAuth) {
      this.beforeAuthMiddlewares.push(...middlewares);
    } else {
      this.middlewares.push(...middlewares);
    }
    return this;
  }

  /**
   * Interceptors around the feature's routes only, inside the app's and
   * outside `@UseInterceptors` on the controller and route.
   */
  useInterceptors(interceptors: InterceptorLike[]) {
    this.assertNotInstalled("useInterceptors");
    this.interceptors.push(...interceptors);
    return this;
  }

  /**
   * Choose which named authentication handler(s) run on this feature's routes.
   * Controllers or routes inside the feature can override with `@Authenticate()`.
   */
  useAuthentication(schemes: string | string[]) {
    this.assertNotInstalled("useAuthentication");
    this.authentication = Array.isArray(schemes) ? [...schemes] : [schemes];
    return this;
  }

  /**
   * Require authorization on every route in this feature (like `@Authorized()`
   * on each controller). Individual controllers or routes can opt out with
   * `@Public()`.
   */
  useAuthorization(options: AuthorizedOptions = {}) {
    this.assertNotInstalled("useAuthorization");
    this.authorization =
      typeof options === "string" ? { name: options } : { ...options };
    return this;
  }

  /**
   * API version(s) of the feature's routes, once `app.useVersioning()` is
   * on. `@Version()` on a controller or route wins.
   */
  useVersion(version: string | string[]) {
    this.assertNotInstalled("useVersion");
    this.version = version;
    return this;
  }

  /**
   * Exception filters for the feature's routes. They run after `@UseFilters`
   * on the route and controller, and before the app's global filters.
   */
  useExceptionFilters(filters: ExceptionFilterLike | ExceptionFilterLike[]) {
    this.assertNotInstalled("useExceptionFilters");
    this.filters.push(...(Array.isArray(filters) ? filters : [filters]));
    return this;
  }

  /**
   * The feature's controllers: a list, or `{ auto: true }` to import every
   * controller under `path`, `src/features/<name>` by default (resolved like
   * the app's `useControllers({ auto: true, path })`).
   */
  useControllers(controllers: Constructor[] | FeatureControllerScan) {
    this.assertNotInstalled("useControllers");
    if (Array.isArray(controllers)) {
      for (const c of controllers) {
        if (!this.controllers.includes(c)) this.controllers.push(c);
      }
    } else {
      this.controllerScans.push(
        controllers?.path ?? `src/features/${this.name}`,
      );
    }
    return this;
  }

  /** Scheduled task classes, started with the app's scheduler. */
  useScheduler(tasks: Constructor[]) {
    this.assertNotInstalled("useScheduler");
    this.tasks.push(...tasks);
    return this;
  }

  /** Queue workers, started when the feature is installed. */
  useWorkers(workers: Constructor<object>[]) {
    this.assertNotInstalled("useWorkers");
    this.workers.push(...workers);
    return this;
  }

  /** @deprecated Use {@link MeghFeature.useWorkers}. Removed in 1.0. */
  useWorker(workers: Constructor<object>[]) {
    warnDeprecated("feature.useWorker()", "feature.useWorkers()");
    return this.useWorkers(workers);
  }

  /** A readiness check reported by `GET /ready`, named `<feature>.<name>`. */
  addHealthCheck(name: string, check: HealthCheck) {
    this.assertNotInstalled("addHealthCheck");
    this.healthChecks.push([`${this.name}.${name}`, check]);
    return this;
  }

  /** Runs with the app's `onInit` hooks, before routes are mapped. */
  onInit(hook: LifecycleHook) {
    this.assertNotInstalled("onInit");
    this.hooks.init.push(hook);
    return this;
  }

  /** Runs with the app's `onReady` hooks. */
  onReady(hook: LifecycleHook) {
    this.assertNotInstalled("onReady");
    this.hooks.ready.push(hook);
    return this;
  }

  /** Runs with the app's `onClose` hooks. */
  onClose(hook: LifecycleHook) {
    this.assertNotInstalled("onClose");
    this.hooks.close.push(hook);
    return this;
  }

  /** @internal */
  routeOptions(): FeatureRouteOptions {
    return {
      name: this.name,
      prefix: this.prefix,
      beforeAuthMiddlewares: this.beforeAuthMiddlewares,
      middlewares: this.middlewares,
      interceptors: this.interceptors,
      authentication: this.authentication,
      authorization: this.authorization,
      version: this.version,
      filters: this.filters,
    };
  }

  /** @internal Called by the app: a feature is configured, then frozen. */
  markInstalled() {
    this.installed = true;
  }

  private assertNotInstalled(method: string) {
    if (this.installed) {
      throw new SystemUseError(
        `[Megh] Feature "${this.name}": ${method}() must be called before the feature is added to an app.`,
      );
    }
  }
}

/**
 * True for a value made by `Megh.createFeature()`.
 *
 * @internal
 */
export function isFeature(value: unknown): value is MeghFeature {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as any)[FEATURE_BRAND] === true
  );
}

/** `app.useFeatures({ auto: true })`: path defaults to `src/features`. */
export type AutoFeatureOptions = { auto: true; path?: string };
