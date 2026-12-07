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
  MeghApplicationOptions,
  TestApplication,
  TestAppOptions,
  TestStartOptions,
} from "./interfaces";
import { InjectOptions } from "fastify";
import { MeghFeature } from "./feature";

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
      (method: InjectOptions["method"]) =>
      async (url: string, options?: InjectOptions) => {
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

export class Megh {
  /**
   * A feature: controllers, middleware, tasks and hooks grouped under one
   * name, added to an app with `app.useFeatures()`.
   *
   *   const users = Megh.createFeature("users");
   *   users.usePrefix("/users").useControllers([UsersController]);
   *   export default users;
   */
  static createFeature(name: string) {
    return new MeghFeature(name);
  }
  static createApplication(options?: MeghApplicationOptions) {
    const app = MeghApplication.getApp(options);
    return app;
  }
  static createTestApplication(options: TestAppOptions) {
    const app = MeghTest.createTestApplication(options);
    return app;
  }
}
