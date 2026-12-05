import { EventDispatcher, MeghEvent, type DispatchOption } from "@meghjs/core";

export async function send(dispatcher: EventDispatcher, event: MeghEvent) {
  const option: DispatchOption = { queue: true, retry: 2 };
  await dispatcher.dispatch(event, option);
}
