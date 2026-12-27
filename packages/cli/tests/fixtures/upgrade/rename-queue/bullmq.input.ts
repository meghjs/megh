import { MeghQueue, Queue } from "@meghjs/core";
import type { Queue as BullQueue } from "bullmq";

@Queue({ name: "email" })
export class EmailQueue extends MeghQueue {
  raw!: BullQueue;
}
