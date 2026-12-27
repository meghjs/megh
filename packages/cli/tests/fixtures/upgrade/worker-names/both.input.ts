import { Job, MeghWorker, MeghWorkerBase } from "@meghjs/core";

@MeghWorker({ queue: "email", concurrency: 5 })
export class EmailWorker extends MeghWorkerBase<{ to: string }> {
  async process(job: Job<{ to: string }>) {}
}

export const all: MeghWorkerBase[] = [];
