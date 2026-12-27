import { warnDeprecated } from "../common/deprecated";
import type { MeghEvent, MeghEventListenerInterface } from "./event-registry";

/**
 * The method that receives the listener's events: `handle()`, or the
 * `handler()` it was called before 0.11. Undefined when it has neither.
 * @internal
 */
export function listenerMethod(
  listener: MeghEventListenerInterface | undefined,
): ((event: MeghEvent) => void | Promise<void>) | undefined {
  if (typeof listener?.handle === "function")
    return (event) => listener.handle!(event);
  if (typeof listener?.handler === "function") {
    warnDeprecated("A listener's handler() method", "handle()");
    return (event) => listener.handler!(event);
  }
  return undefined;
}
