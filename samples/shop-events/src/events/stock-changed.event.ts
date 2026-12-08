import { DistributedEvent, MeghEvent } from "@meghjs/core";

export type StockChangedPayload = { productId: number; stock: number };

/** A product's stock changed: every replica must drop its cached copy. */
@DistributedEvent("shop.stock.changed")
export class StockChangedEvent extends MeghEvent<StockChangedPayload> {}
