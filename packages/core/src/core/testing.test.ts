/**
 * MeghTest starts the app through the same path as run(), without a port (#96).
 */
import "reflect-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeghApplication } from "./application";
import { MeghTest } from "./testing";
import { Controller } from "../http/controller";
import { Get } from "../http/route-methods";
import { Container, Token } from "../di";
import { Injectable } from "../di";
import { Interval, ScheduledTask } from "../scheduler";

const apps: MeghApplication[] = [];
const createApp = () => {
  const app = MeghApplication.getInternalApp();
  apps.push(app);
  return app;
};

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.restoreAllMocks();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Controller("/hello")
class HelloController {
  @Get("/")
  index() {
    return { hello: "world" };
  }
}

describe("MeghTest.from", () => {
  it("warns when a body is passed as the options", async () => {
    const app = createApp();
    app.mapPost("/users", (req) => ({ body: req.body ?? null }));
    const http = MeghTest.from(app);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await http.post("/users", { name: "Ann" } as object);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /POST \/users: unknown option\(s\) name .*payload/,
      );
      warn.mockClear();
      const res = await http.post("/users", {
        payload: { name: "Ann" },
        headers: { "x-a": "1" },
      });
      expect(res.json()).toEqual({ body: { name: "Ann" } });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      await http.close();
    }
  });

  it("maps inline routes", async () => {
    const app = createApp();
    app.mapGet("/inline", () => ({ inline: true }));
    const http = MeghTest.from(app);
    const res = await http.get("/inline");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ inline: true });
  });

  it("runs onInit before routes are mapped and onReady after", async () => {
    const app = createApp();
    const calls: string[] = [];
    app.onInit(() => {
      calls.push("init");
    });
    app.onReady(() => {
      calls.push("ready");
    });
    app.mapGet("/x", () => {
      calls.push("request");
      return {};
    });
    const http = MeghTest.from(app);
    await http.ready();
    expect(calls).toEqual(["init", "ready"]);
    await http.get("/x");
    expect(calls).toEqual(["init", "ready", "request"]);
  });

  it("discovers controllers for useControllers({ auto: true })", async () => {
    const app = createApp();
    const scan = vi
      .spyOn(app as any, "autoControllers")
      .mockImplementation(async () => {
        (app as any).controllers.push(HelloController);
      });
    app.useControllers({ auto: true });
    const res = await MeghTest.from(app).get("/hello");
    expect(scan).toHaveBeenCalledTimes(1);
    expect(res.json()).toEqual({ hello: "world" });
  });

  it("sets up the OpenAPI document", async () => {
    const app = createApp();
    app.useOpenApi({ info: { title: "t", version: "1" } });
    app.useControllers([HelloController]);
    const res = await MeghTest.from(app).get("/swagger/json");
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths)).toContain("/hello");
  });

  it("sets up Socket.IO without listening", async () => {
    const app = createApp();
    app.useSocketIo();
    const http = MeghTest.from(app);
    await http.ready();
    expect((app as any).fastify.io).toBeDefined();
    expect(app.address()).toBeNull();
  });

  it("is idempotent: calling it twice shares one startup", async () => {
    const app = createApp();
    const init = vi.fn();
    app.onInit(init);
    app.useControllers([HelloController]);
    app.mapGet("/inline", () => ({ ok: true }));
    const first = MeghTest.from(app);
    const second = MeghTest.from(app);
    expect((await first.get("/hello")).statusCode).toBe(200);
    expect((await second.get("/hello")).statusCode).toBe(200);
    expect((await second.get("/inline")).statusCode).toBe(200);
    expect(init).toHaveBeenCalledTimes(1);
  });

  it("rethrows a startup error from every request and from ready()", async () => {
    const app = createApp();
    app.onInit(() => {
      throw new Error("db down");
    });
    const http = MeghTest.from(app);
    await expect(http.ready()).rejects.toThrow("db down");
    await expect(http.get("/")).rejects.toThrow("db down");
  });

  it("locks the app like run(): no hooks can be added after it", () => {
    const app = createApp();
    MeghTest.from(app);
    expect(() => app.onInit(() => {})).toThrow("before run()");
  });

  it("closes the app with close()", async () => {
    const app = createApp();
    const closed = vi.fn();
    app.onClose(closed);
    const http = MeghTest.from(app);
    expect(http.app).toBe(app);
    await http.ready();
    await http.close();
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe("MeghTest scheduled tasks", () => {
  let runs = 0;

  @ScheduledTask()
  class TickTask {
    @Interval(10, { perInstance: true })
    tick() {
      runs++;
    }
  }

  it("registers tasks but doesn't start them by default", async () => {
    runs = 0;
    const app = createApp();
    app.useScheduler([TickTask]);
    await MeghTest.from(app).ready();
    await wait(50);
    expect(runs).toBe(0);
  });

  it("starts them with scheduler: true, and close() stops them", async () => {
    runs = 0;
    const app = createApp();
    app.useScheduler([TickTask]);
    const http = MeghTest.from(app, { scheduler: true });
    await http.ready();
    await wait(50);
    expect(runs).toBeGreaterThan(0);
    await http.close();
    const after = runs;
    await wait(50);
    expect(runs).toBe(after);
  });
});

describe("MeghTest.createTestApplication", () => {
  it("returns the app and close()", async () => {
    const http = MeghTest.createTestApplication({
      controllers: [HelloController],
    });
    apps.push(http.app);
    expect(http.app).toBeInstanceOf(MeghApplication);
    expect((await http.get("/hello")).statusCode).toBe(200);
    await http.close();
  });
});

describe("MeghTest.clean", () => {
  const MAILER = new Token<{ send(): string }>("mailer");

  @Injectable()
  class Counter {
    n = 0;
  }

  it("keeps token values by default", () => {
    Container.set(MAILER, { send: () => "fake" });
    Container.get(Counter).n = 5;
    MeghTest.clean();
    expect(Container.get(MAILER).send()).toBe("fake");
    expect(Container.get(Counter).n).toBe(0);
    MeghTest.clean({ all: true });
  });

  it("removes token and string values with { all: true }", () => {
    Container.set(MAILER, { send: () => "fake" });
    Container.set("api-key", "secret");
    Container.get(Counter).n = 5;
    MeghTest.clean({ all: true });
    expect(Container.has(MAILER)).toBe(false);
    expect(Container.has("api-key")).toBe(false);
    // Classes are still known, and rebuilt.
    expect(Container.get(Counter).n).toBe(0);
  });

  it("Container.reset({ all: true }) does the same", () => {
    Container.set("api-key", "secret");
    Container.reset({ all: true });
    expect(Container.has("api-key")).toBe(false);
  });
});
