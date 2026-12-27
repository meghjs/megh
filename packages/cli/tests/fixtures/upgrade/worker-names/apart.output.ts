import * as megh from "@meghjs/core";
import { AppWorker as Work } from "@meghjs/core";
import { BaseWorker } from "./base";

@Work({ queue: "a" })
export class A extends BaseWorker {}

@megh.AppWorker({ queue: "b" })
export class B extends megh.MeghWorker {
  async process() {}
}
