import "reflect-metadata";
import { afterEach, expect, it, vi } from "vitest";
import {
  Controller,
  Get,
  MeghApplication,
  MeghRequest,
  Post,
  Session,
  SkipCsrf,
  csrfToken,
  inject,
  type HttpRequest,
  type MeghSession,
} from "@meghjs/core";
import { Tool, ToolSet, aiPlugin } from "../src";

@Controller("/t")
class ToolController {
  private readonly tools = inject(ToolSet);

  @Get("/token")
  token(@Session() session: MeghSession) {
    session.set("name", "Ana");
    return { token: csrfToken() };
  }

  @Post("/order")
  @Tool({ name: "order", description: "Place an order.", confirm: false })
  order(@Session() session: MeghSession) {
    return { by: session.get("name") ?? "guest" };
  }

  @Post("/chat")
  chat(@MeghRequest() request: HttpRequest) {
    return this.tools.call("order", {}, { request: request as any });
  }

  @Post("/open-chat")
  @SkipCsrf()
  openChat(@MeghRequest() request: HttpRequest) {
    return this.tools.call("order", {}, { request: request as any });
  }
}

let app: MeghApplication;
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

async function boot() {
  vi.spyOn(console, "log").mockImplementation(() => {});
  app = MeghApplication.getInternalApp({ plugins: [aiPlugin], autoloadPlugins: false });
  app.useErrorLogger(false);
  app.useSession({ secret: "s".repeat(32) });
  app.useCsrf();
  app.useControllers([ToolController]);
  await app.startForTest();
}

it("lets the app's own tool calls through as the session's user", async () => {
  await boot();
  const page = await app.inject("/t/token");
  const cookie = String(page.headers["set-cookie"]).split(";")[0];
  const res = await app.inject({
    method: "POST",
    url: "/t/chat",
    headers: { cookie, "x-csrf-token": page.json().token },
  });
  expect(res.json()).toMatchObject({ ok: true, data: { by: "Ana" } });

  const guest = await app.inject({ method: "POST", url: "/t/open-chat" });
  expect(guest.json()).toMatchObject({ ok: true, data: { by: "guest" } });
});

it("still checks the tool's route when a client calls it", async () => {
  await boot();
  // Headers the internal call carries prove nothing from outside.
  const res = await app.inject({
    method: "POST",
    url: "/t/order",
    headers: { "x-megh-tool": "order" },
  });
  expect(res.statusCode).toBe(403);
});
