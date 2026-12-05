import { SocketEventDispatcher } from "@meghjs/core";
import type { DispatchOptions } from "@meghjs/core";

export function emit(dispatcher: SocketEventDispatcher, options: DispatchOptions) {
  return dispatcher.dispatch("ping", {}, options);
}
