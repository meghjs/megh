import { Model, belongsTo } from "@meghjs/core";
import { Product } from "./product.model";

export type OrderStatus = "placed" | "reserved" | "confirmed" | "rejected";

export class Order extends Model {
  static readonly table = "orders";
  static readonly timestamps = true;

  id!: number;
  product_id!: number;
  quantity!: number;
  total_cents!: number;
  status!: OrderStatus;
  placed_on!: string;
  created_at!: Date;
  updated_at!: Date;

  product = belongsTo(() => Product, "product_id");
}
