import { defineMigration } from "@meghjs/core";

export default defineMigration({
  async up(schema) {
    await schema.create("orders", (table) => {
      table.id();
      table.foreignId("product_id").constrained();
      table.integer("quantity");
      table.integer("total_cents");
      // placed → reserved → confirmed, or placed → rejected (not enough stock).
      table.string("status", 16);
      // The replica that took the order.
      table.string("placed_on", 64);
      table.timestamps();
    });
  },

  async down(schema) {
    await schema.drop("orders");
  },
});
