import { Interval, ScheduledTask } from "@meghjs/core";
import { Product } from "../models/product.model";
import { ActivityService } from "../services/activity.service";

@ScheduledTask()
export class StockSnapshotTask {
  constructor(private readonly activity: ActivityService) {}

  /**
   * Once per tick across all replicas: they agree through a lock in Redis, so
   * with two web replicas the feed still shows one snapshot every 30 seconds.
   */
  @Interval(30_000, { name: "stock-snapshot" })
  async snapshot() {
    const products = await Product.all();
    const low = products.filter((p) => p.stock < 5);
    await this.activity.record(
      "task",
      "StockSnapshotTask",
      `Stock snapshot: ${products.reduce((s, p) => s + p.stock, 0)} units, ${low.length} low`,
    );
  }
}
