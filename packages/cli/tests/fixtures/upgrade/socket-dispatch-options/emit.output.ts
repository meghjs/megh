import { SocketEventDispatcher } from "@meghjs/core";
import type { SocketDispatchOptions } from "@meghjs/core";

export function emit(dispatcher: SocketEventDispatcher, options: SocketDispatchOptions) {
  return dispatcher.dispatch("ping", {}, options);
}
