import { DistributedEvent, MeghEvent } from "@meghjs/core";

export type OrderPlacedPayload = { orderId: number; productId: number; quantity: number };

/**
 * Dispatched by the replica that took the order. @DistributedEvent publishes
 * it on the messaging transport, so a listener on any replica can take it.
 */
@DistributedEvent("shop.order.placed")
export class OrderPlacedEvent extends MeghEvent<OrderPlacedPayload> {}
