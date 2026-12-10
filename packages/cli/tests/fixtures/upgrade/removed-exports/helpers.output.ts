// TODO(megh-upgrade): sleep is no longer exported from @meghjs/core: replace it with your own code. See https://meghjs.github.io/getting-started/upgrading-0.9#internal-exports-are-removed
import { Get, sleep } from "@meghjs/core";
import * as megh from "@meghjs/core";

export class PingController {
  @Get("/ping")
  async ping() {
    await sleep(10);
    // TODO(megh-upgrade): pick is no longer exported from @meghjs/core: replace it with your own code. See https://meghjs.github.io/getting-started/upgrading-0.9#internal-exports-are-removed
    return megh.pick({ ok: true, at: Date.now() }, ["ok"]);
  }
}
