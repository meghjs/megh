import { Model } from "@meghjs/core";

export class Product extends Model {
  static readonly table = "products";
  static readonly timestamps = true;

  id!: number;
  sku!: string;
  name!: string;
  price_cents!: number;
  stock!: number;
  created_at!: Date;
  updated_at!: Date;
}
