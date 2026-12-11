import { dispatch } from "@meghjs/core";
import { OrderPlaced } from "./events";

export async function place() {
  // TODO(megh-upgrade): broadcast type 'rabbitmq' isn't supported: use @DistributedEvent with the kafka, rabbitmq or redis messaging transport. See https://meghjs.github.io/getting-started/upgrading-0.8#events-kafka-and-rabbitmq-broadcast
  await dispatch(new OrderPlaced(), { broadcast: { type: "rabbitmq", exchange: "orders" } });
  await dispatch(new OrderPlaced(), { broadcast: { type: "socketio" } });
}
