import { EventDispatcher, Listener, MeghEventListener } from "@meghjs/core";
import { OrderPlacedEvent } from "../events/order-placed.event";
import { StockChangedEvent } from "../events/stock-changed.event";
import { Order } from "../models/order.model";
import { Product } from "../models/product.model";
import { EmailQueue } from "../queues/email.queue";
import { ActivityService } from "../services/activity.service";

/**
 * A shared group ("inventory"): however many replicas run, each order is
 * reserved once, by whichever replica takes the event.
 */
@Listener(OrderPlacedEvent, { group: "inventory" })
export class ReserveStockListener extends MeghEventListener<OrderPlacedEvent> {
  private readonly events = new EventDispatcher();

  constructor(
    private readonly emails: EmailQueue,
    private readonly activity: ActivityService,
  ) {
    super();
  }

  async handler(event: OrderPlacedEvent) {
    const { orderId, productId, quantity } = event.payload;
    // One statement, so two replicas can't both take the last units.
    const taken = await Product.where("id", productId).where("stock", ">=", quantity).decrement("stock", quantity);
    const order = await Order.findOrFail(orderId);

    if (!taken) {
      await order.fill({ status: "rejected" }).save();
      await this.activity.record("listener", "ReserveStockListener", `Order #${orderId} rejected: not enough stock`);
      return;
    }

    await order.fill({ status: "reserved" }).save();
    await this.activity.record("listener", "ReserveStockListener", `Reserved ${quantity} for order #${orderId}`);

    const product = await Product.findOrFail(productId);
    await this.events.dispatch(new StockChangedEvent({ productId, stock: product.stock }));
    await this.emails.add("confirmation", { orderId });
  }
}
