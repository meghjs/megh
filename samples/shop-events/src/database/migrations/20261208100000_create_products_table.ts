import { defineMigration } from "@meghjs/core";

export default defineMigration({
  async up(schema) {
    await schema.create("products", (table) => {
      table.id();
      table.string("sku", 32).unique();
      table.string("name");
      table.integer("price_cents");
      table.integer("stock");
      table.timestamps();
    });
  },

  async down(schema) {
    await schema.drop("products");
  },
});
