/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */

import { Injectable } from "../di";
import { warnDeprecated } from "./deprecated";

/**
 * Mark a class as resolvable by the container. Its constructor parameters
 * are injected from their declared types. Use it as `@AppService` or
 * `@AppService()`.
 */
export function AppService(target: any): void;
export function AppService(): any;
export function AppService(target?: any) {
  if (target) {
    Injectable()(target);
  } else {
    return function (tg: any) {
      Injectable()(tg);
    };
  }
}

/** @deprecated Use {@link AppService}. Removed in 1.0. */
export function DeprecatedInjectable(): ClassDecorator {
  warnDeprecated("@Injectable()", "@AppService");
  return Injectable();
}
