/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { MeghApplication } from "./application";
import { Container } from "../di";
import { constructWith, ContainerResetOptions } from "../di/container";
import { Constructor } from "../common/helpers";
import {
  TestApplication,
  TestAppOptions,
  TestStartOptions,
} from "./interfaces";
import { InjectOptions } from "fastify";

const INJECT_OPTIONS = new Set([
  "url",
  "path",
  "method",
  "authority",
  "headers",
  "query",
  "remoteAddress",
  "cookies",
  "signal",
  "payload",
  "body",
  "simulate",
  "validate",
  "server",
  "autoStart",
  "payloadAsStream",
  "Request",
]);

/**
 * `http.post("/users", { name: "Ann" })` sends no body: the second argument
 * is inject options. Fastify ignores keys it doesn't know, so say so.
 */
function warnAboutUnknownOptions(
  method: string,
  url: string,
  options: InjectOptions | undefined,
): void {
  const unknown = Object.keys(options ?? {}).filter(
    (key) => !INJECT_OPTIONS.has(key),
  );
  if (unknown.length === 0) return;
  console.warn(
    `[MeghTest] ${method} ${url}: unknown option(s) ${unknown.join(", ")} were ignored. ` +
      "Send a body with { payload: { ... } }.",
  );
}

export class MeghTest {
  /**
   * A new controller instance. `deps[i]` replaces constructor parameter `i`;
   * the rest are resolved from the container. Nothing is registered, so the
   * doubles don't leak into other tests.
   */
  static getController<T>(controller: Constructor<T>, deps: any[] = []): T {
    return constructWith(controller, deps);
  }

  /** A new service instance, built like {@link MeghTest.getController}. */
  static getProvider<T>(service: Constructor<T>, deps: any[] = []): T {
    return constructWith(service, deps);
  }

  /**
   * A fresh app with only the listed controllers and features, started like
   * {@link MeghTest.from}. Close it with `close()` on the result.
   *
   *   const t = MeghTest.createTestApplication({ features: [users] });
   *   await t.get("/users/1");
   *
   * `setup` configures the app before it starts, for what a feature expects
   * from the app it runs in: a global prefix, authentication, versioning.
   */
  static createTestApplication(options: TestAppOptions): TestApplication {
    const { controllers, features, setup, ...startOptions } = options;
    const app = MeghApplication.getInternalApp();
    setup?.(app);
    if (controllers) {
      app.useControllers(controllers as Constructor[]);
    }
    if (features) {
      app.useFeatures(features);
    }
    return MeghTest.from(app, startOptions);
  }

  /**
   * Wrap `app` for in-process requests. The app starts the way `run()`
   * starts it, without opening a port: `onInit` hooks, controllers (including
   * `useControllers({ auto: true })`), inline routes, OpenAPI, Socket.IO,
   * `@Listener` classes, then `onReady` hooks. Every request waits for that,
   * and a startup error is rethrown by each request (and by `ready()`).
   *
   * Calling it again for the same app returns a wrapper around the same
   * startup. 5xx responses include their details unless
   * `errorDetails: false` is passed.
   */
  static from(
    app: MeghApplication,
    options: TestStartOptions = {},
  ): TestApplication {
    const started: Promise<void> = app.startForTest(options);
    started.catch(() => {}); // reported through the requests, not as unhandled

    const request =
      (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS") =>
      async (url: string, options?: InjectOptions) => {
        warnAboutUnknownOptions(method, url, options);
        await started;
        return app.inject({ method, url, ...options });
      };

    return {
      app,
      ready: () => started,
      close: () => app.close(),
      get: request("GET"),
      post: request("POST"),
      put: request("PUT"),
      patch: request("PATCH"),
      delete: request("DELETE"),
      options: request("OPTIONS"),
      getController: <T>(controller: Constructor<T>, deps: any[] = []) => {
        return MeghTest.getController(controller, deps);
      },
    };
  }

  /**
   * Discard the container's built instances so the next test starts fresh.
   * Values set for tokens and strings are kept, unless `all: true` is passed:
   * then they are removed too, so a mock set with `Container.set(TOKEN, mock)`
   * doesn't leak into the next test.
   */
  static clean(options: ContainerResetOptions = {}) {
    Container.reset(options);
  }
}
