import { defineSeeder } from "@meghjs/core";
import { Product } from "../../models/product.model";

const PRODUCTS = [
  { sku: "NB-14", name: "Nimbus notebook", price_cents: 1250, stock: 40 },
  { sku: "ST-07", name: "Stratus pen set", price_cents: 890, stock: 25 },
  { sku: "CU-03", name: "Cumulus desk lamp", price_cents: 4590, stock: 8 },
  { sku: "CI-21", name: "Cirrus headphones", price_cents: 12900, stock: 5 },
  { sku: "AL-02", name: "Altus backpack", price_cents: 6450, stock: 12 },
];

// `megh migrate --seed` (or `megh db:seed`) runs this. Safe to run twice.
export default defineSeeder({
  async run() {
    for (const product of PRODUCTS) {
      if (!(await Product.where("sku", product.sku).first())) await Product.create(product);
    }
  },
});
