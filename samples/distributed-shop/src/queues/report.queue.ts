import { AppQueue, Job, JobHandler, MeghQueue } from "@meghjs/core";
import { Order } from "../models/order.model";
import { Product } from "../models/product.model";
import { ActivityService } from "../services/activity.service";

export type ReportPayload = { requestedOn: string };

/**
 * A queue that adds and handles its own jobs. The web replicas only add them
 * (they don't register it with useWorkers); the worker process runs the handlers.
 */
@AppQueue({ name: "reports", worker: { concurrency: 1 } })
export class ReportQueue extends MeghQueue<ReportPayload> {
  constructor(private readonly activity: ActivityService) {
    super();
  }

  @JobHandler("inventory")
  async inventory(job: Job<ReportPayload>) {
    const products = await Product.query().orderBy("stock").get();
    const units = products.reduce((sum, p) => sum + p.stock, 0);
    const low = products.filter((p) => p.stock < 5).map((p) => p.sku);
    await this.activity.record(
      "queue",
      "ReportQueue#inventory",
      `Inventory report (asked on ${job.data.requestedOn}): ${units} units, low stock: ${low.join(", ") || "none"}`,
    );
  }

  @JobHandler("sales")
  async sales(job: Job<ReportPayload>) {
    const orders = await Order.where("status", "confirmed").get();
    const total = orders.reduce((sum, o) => sum + o.total_cents, 0);
    await this.activity.record(
      "queue",
      "ReportQueue#sales",
      `Sales report (asked on ${job.data.requestedOn}): ${orders.length} confirmed orders, $${(total / 100).toFixed(2)}`,
    );
  }
}
