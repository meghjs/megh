import { EventDispatcher, MeghEvent, type EventDispatchOptions } from "@meghjs/core";

export async function send(dispatcher: EventDispatcher, event: MeghEvent) {
  const option: EventDispatchOptions = { queue: true, retry: 2 };
  await dispatcher.dispatch(event, option);
}
