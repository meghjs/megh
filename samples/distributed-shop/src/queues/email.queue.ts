import { AppQueue, MeghQueue } from "@meghjs/core";

export type EmailPayload = { orderId: number };

/**
 * Producer only (worker: false): the web replicas add jobs here, and
 * EmailWorker, in the worker process, takes them.
 */
@AppQueue({ name: "email", worker: false })
export class EmailQueue extends MeghQueue<EmailPayload> {}
