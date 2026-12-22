/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { MeghApplication } from "./application";
import { MeghFeature } from "./feature";
import { MeghApplicationOptions, TestAppOptions } from "./interfaces";
import { MeghTest } from "./testing";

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

  /**
   * A new application with `options`. Every call returns its own app, so one
   * process can run several. `MeghApplication.getApp()` returns the one
   * created last.
   */
  static createApplication(options?: MeghApplicationOptions) {
    return MeghApplication.createApp(options);
  }

  static createTestApplication(options: TestAppOptions) {
    return MeghTest.createTestApplication(options);
  }
}
