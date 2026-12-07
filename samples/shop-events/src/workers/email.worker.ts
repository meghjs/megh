import { Job, MeghWorker, MeghWorkerBase } from "@meghjs/core";
import { Order } from "../models/order.model";
import { ActivityService } from "../services/activity.service";
import type { EmailPayload } from "../queues/email.queue";

/** Takes the "email" queue's jobs: confirms the order and "sends" the email. */
@MeghWorker({ queue: "email", concurrency: 2 })
export class EmailWorker extends MeghWorkerBase<EmailPayload> {
  constructor(private readonly activity: ActivityService) {
    super();
  }

  async process(job: Job<EmailPayload>) {
    const order = await Order.with("product").where("id", job.data.orderId).first();
    if (!order) return;
    await order.fill({ status: "confirmed" }).save();
    await this.activity.record(
      "worker",
      "EmailWorker",
      `Confirmation email for order #${order.id} (${order.quantity} × ${order.product?.name})`,
    );
  }
}
