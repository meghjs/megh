import { MeghQueue, AppQueue } from "@meghjs/core";
import type { Queue as BullQueue } from "bullmq";

@AppQueue({ name: "email" })
export class EmailQueue extends MeghQueue {
  raw!: BullQueue;
}
