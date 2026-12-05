import { Get, sleep } from "@meghjs/core";
import * as megh from "@meghjs/core";

export class PingController {
  @Get("/ping")
  async ping() {
    await sleep(10);
    return megh.pick({ ok: true, at: Date.now() }, ["ok"]);
  }
}
