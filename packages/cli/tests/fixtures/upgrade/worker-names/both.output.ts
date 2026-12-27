import { Job, AppWorker, MeghWorker } from "@meghjs/core";

@AppWorker({ queue: "email", concurrency: 5 })
export class EmailWorker extends MeghWorker<{ to: string }> {
  async process(job: Job<{ to: string }>) {}
}

export const all: MeghWorker[] = [];
