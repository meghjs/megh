import { defineMigration } from "@meghjs/core";

/** What each listener, worker, queue and task did, and on which process: the dashboard's feed. */
export default defineMigration({
  async up(schema) {
    await schema.create("activity", (table) => {
      table.id();
      table.string("kind", 16); // listener | broadcast | worker | queue | task
      table.string("handler", 64);
      table.string("instance", 64);
      table.text("message");
      table.timestamp("created_at");
    });
  },

  async down(schema) {
    await schema.drop("activity");
  },
});
