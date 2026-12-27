import * as megh from "@meghjs/core";
import { MeghWorker as Work } from "@meghjs/core";
import { BaseWorker } from "./base";

@Work({ queue: "a" })
export class A extends BaseWorker {}

@megh.MeghWorker({ queue: "b" })
export class B extends megh.MeghWorkerBase {
  async process() {}
}
