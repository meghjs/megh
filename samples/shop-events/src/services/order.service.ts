import { AppService, EventDispatcher } from "@meghjs/core";
import { OrderPlacedEvent } from "../events/order-placed.event";
import { instanceName } from "../instance";
import { Order } from "../models/order.model";
import { Product } from "../models/product.model";

export class OrderError extends Error {}

@AppService
export class OrderService {
  private readonly events = new EventDispatcher();

  /** Save the order, then publish OrderPlaced. Stock is reserved by a listener, not here. */
  async place(productId: number, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new OrderError("Quantity must be between 1 and 10.");
    }
    const product = await Product.find(productId);
    if (!product) throw new OrderError("That product doesn't exist.");

    const order = await Order.create({
      product_id: product.id,
      quantity,
      total_cents: product.price_cents * quantity,
      status: "placed",
      placed_on: instanceName,
    });
    await this.events.dispatch(new OrderPlacedEvent({ orderId: order.id, productId: product.id, quantity }));
    return order;
  }

  recent(limit = 10) {
    return Order.with("product").orderBy("id", "desc").limit(limit).get();
  }

  async stats() {
    const [orders, reserved, confirmed, rejected, units] = await Promise.all([
      Order.count(),
      Order.where("status", "reserved").count(),
      Order.where("status", "confirmed").count(),
      Order.where("status", "rejected").count(),
      Product.sum("stock"),
    ]);
    return { orders, reserved, confirmed, rejected, units: Number(units ?? 0) };
  }
}
