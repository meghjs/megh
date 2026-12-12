import { Controller, Get } from "@meghjs/core";

@Controller("/health")
export class HealthController {
  @Get()
  index() {
    return { ok: true };
  }
}
