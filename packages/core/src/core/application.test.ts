import { describe, expect, it } from "vitest";
import { Megh } from "./megh";
import { MeghApplication } from "./application";
import { MeghTest } from "./testing";

describe("Megh.createApplication", () => {
  it("should return an instance of MeghApplication", () => {
    const app = Megh.createApplication();
    expect(app).toBeInstanceOf(MeghApplication);
  });

  it("returns a new app with its own options on every call", async () => {
    const app1 = Megh.createApplication();
    app1.mapGet("/which", () => "one");
    const t1 = MeghTest.from(app1);
    expect((await t1.get("/which")).body).toContain("one");

    // app1 has started; a second app can still be configured.
    const app2 = Megh.createApplication({ requestId: false });
    app2.mapGet("/which", () => "two");
    const t2 = MeghTest.from(app2);
    expect(app2).not.toBe(app1);
    const res = await t2.get("/which");
    expect(res.body).toContain("two");
    expect(res.headers["x-request-id"]).toBeUndefined();
    expect((await t1.get("/which")).body).toContain("one");
    await Promise.all([t1.close(), t2.close()]);
  });

  it("makes getApp() return the app created last", () => {
    Megh.createApplication();
    const app = Megh.createApplication();
    expect(MeghApplication.getApp()).toBe(app);
  });

  it("setGlobalPrefix exclude matches inline route without leading slash", () => {
    const app = new MeghApplication();
    app.setGlobalPrefix("/api", { exclude: ["/status"] });
    app.mapGet("status", () => "ok");

    const targets = (app as any).router.routeTargets("status", undefined);
    expect(targets[0].url).toBe("/status");
  });

  it("setGlobalPrefix exclude matches inline route with trailing slash", () => {
    const app = new MeghApplication();
    app.setGlobalPrefix("/api", { exclude: ["/status"] });
    app.mapGet("/status/", () => "ok");

    const targets = (app as any).router.routeTargets("/status/", undefined);
    expect(targets[0].url).toBe("/status");
  });

  it("setGlobalPrefix exclude / matches empty inline path", () => {
    const app = new MeghApplication();
    app.setGlobalPrefix("/api", { exclude: ["/"] });
    app.mapGet("", () => "ok");

    const targets = (app as any).router.routeTargets("", undefined);
    expect(targets[0].url).toBe("/");
  });
});
