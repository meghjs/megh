/**
 * Features: Megh.createFeature() groups controllers, middleware, tasks and
 * hooks; app.useFeatures() installs them.
 */
import "reflect-metadata";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { MeghApplication } from "./application";
import { Megh } from "./megh";
import { MeghTest } from "./testing";
import { isFeature } from "./feature";
import { Controller } from "../http/controller";
import { Get } from "../http/route-methods";
import { MeghMiddleware, UseMiddlewares } from "../http/middleware";
import { Version } from "../http/versioning";
import { ForbiddenException } from "../errors/http-exceptions";
import { Injectable } from "../di";
import { TestApplication } from "./interfaces";

const running: TestApplication[] = [];
const start = (t: TestApplication) => {
  running.push(t);
  return t;
};
afterEach(async () => {
  await Promise.all(running.splice(0).map((t) => t.close()));
});

let calls: string[] = [];

@Injectable()
class FeatureMw extends MeghMiddleware {
  async invoke(req: any) {
    calls.push("feature");
    return req;
  }
}
@Injectable()
class ControllerMw extends MeghMiddleware {
  async invoke(req: any) {
    calls.push("controller");
    return req;
  }
}
@Injectable()
class DenyAll extends MeghMiddleware {
  async invoke(): Promise<any> {
    throw new ForbiddenException("no");
  }
}

@Controller("/invoices")
@UseMiddlewares(ControllerMw)
class InvoicesController {
  @Get("/")
  list() {
    calls.push("handler");
    return { invoices: [] };
  }
  @Get("/boom")
  boom() {
    throw new Error("boom");
  }
}

@Controller("/me")
class ProfileController {
  @Get("/")
  me() {
    return { me: true };
  }
}

@Controller("/ping")
class PingController {
  @Get("/")
  ping() {
    return { pong: true };
  }
}

const billingFeature = () =>
  Megh.createFeature("billing")
    .usePrefix("/billing")
    .useMiddlewares([FeatureMw])
    .useControllers([InvoicesController]);

describe("Megh.createFeature", () => {
  it("requires a name", () => {
    expect(() => Megh.createFeature("")).toThrow(/needs a name/);
  });

  it("is recognized by isFeature", () => {
    expect(isFeature(Megh.createFeature("x"))).toBe(true);
    expect(isFeature({ name: "x" })).toBe(false);
  });

  it("scans src/features/<name> when an auto controller scan has no path", () => {
    const billing = Megh.createFeature("billing").useControllers({
      auto: true,
    });
    expect(billing.controllerScans).toEqual(["src/features/billing"]);
  });

  it("scans the given path for an auto controller scan", () => {
    const billing = Megh.createFeature("billing").useControllers({
      auto: true,
      path: "src/modules/billing",
    });
    expect(billing.controllerScans).toEqual(["src/modules/billing"]);
  });
});

describe("feature routes", () => {
  it("puts the feature prefix after the global prefix", async () => {
    calls = [];
    const t = start(
      MeghTest.createTestApplication({
        features: [billingFeature()],
        setup: (app) => app.setGlobalPrefix("/api"),
      }),
    );
    expect((await t.get("/api/billing/invoices")).statusCode).toBe(200);
    expect((await t.get("/api/invoices")).statusCode).toBe(404);
  });

  it("runs feature middleware before controller middleware", async () => {
    calls = [];
    const t = start(
      MeghTest.createTestApplication({ features: [billingFeature()] }),
    );
    await t.get("/billing/invoices");
    expect(calls).toEqual(["feature", "controller", "handler"]);
  });

  it("keeps a feature's middleware off other features' routes", async () => {
    const locked = Megh.createFeature("locked")
      .usePrefix("/locked")
      .useMiddlewares([DenyAll])
      .useControllers([ProfileController]);
    const open = Megh.createFeature("open").useControllers([PingController]);
    const t = start(
      MeghTest.createTestApplication({ features: [locked, open] }),
    );
    expect((await t.get("/locked/me")).statusCode).toBe(403);
    expect((await t.get("/ping")).statusCode).toBe(200);
  });

  it("applies the feature version unless the controller sets one", async () => {
    @Controller("/items")
    class ItemsController {
      @Get("/")
      list() {
        return { v: "feature" };
      }
    }
    @Controller("/legacy")
    @Version("1")
    class LegacyController {
      @Get("/")
      list() {
        return { v: "own" };
      }
    }
    const shop = Megh.createFeature("shop")
      .useVersion("2")
      .useControllers([ItemsController, LegacyController]);
    const t = start(
      MeghTest.createTestApplication({
        features: [shop],
        setup: (app) => app.useVersioning({ type: "uri" }),
      }),
    );
    expect((await t.get("/v2/items")).json()).toEqual({ v: "feature" });
    expect((await t.get("/v1/legacy")).json()).toEqual({ v: "own" });
    expect((await t.get("/v2/legacy")).statusCode).toBe(404);
  });

  it("fails when a feature sets a version but versioning is off", async () => {
    const shop = Megh.createFeature("shop")
      .useVersion("2")
      .useControllers([PingController]);
    const t = start(MeghTest.createTestApplication({ features: [shop] }));
    await expect(t.ready()).rejects.toThrow(
      /Feature "shop" calls useVersion\(\), but versioning is off/,
    );
  });

  it("runs feature exception filters only for its routes", async () => {
    @Controller("/fail")
    class OtherController {
      @Get("/")
      fail() {
        throw new Error("other");
      }
    }
    const billing = billingFeature().useExceptionFilters(() => ({
      handledBy: "billing",
    }));
    const other = Megh.createFeature("other").useControllers([OtherController]);
    const t = start(
      MeghTest.createTestApplication({
        features: [billing, other],
        setup: (app) => app.useErrorLogger(false),
      }),
    );
    expect((await t.get("/billing/invoices/boom")).json()).toEqual({
      handledBy: "billing",
    });
    expect((await t.get("/fail")).statusCode).toBe(500);
  });
});

describe("feature ownership", () => {
  it("fails when a controller is in two features", async () => {
    const a = Megh.createFeature("a").useControllers([PingController]);
    const b = Megh.createFeature("b").useControllers([PingController]);
    const t = start(MeghTest.createTestApplication({ features: [a, b] }));
    await expect(t.ready()).rejects.toThrow(/in two features, "a" and "b"/);
  });

  it("fails when a controller is in a feature and in useControllers", async () => {
    const a = Megh.createFeature("a").useControllers([PingController]);
    const t = start(
      MeghTest.createTestApplication({
        controllers: [PingController],
        features: [a],
      }),
    );
    await expect(t.ready()).rejects.toThrow(/in feature "a" and in app/);
  });

  it("leaves a controller the app's scan found to the feature that owns it", async () => {
    const app = MeghApplication.getInternalApp();
    // What useControllers({ auto: true }) does for each scanned file.
    (app as any).collectControllers([PingController]);
    app.useFeatures([
      Megh.createFeature("owned")
        .usePrefix("/f")
        .useControllers([PingController]),
    ]);
    const t = start(MeghTest.from(app));
    expect((await t.get("/f/ping")).statusCode).toBe(200);
    expect((await t.get("/ping")).statusCode).toBe(404);
  });

  it("rejects two different features with the same name", () => {
    const app = MeghApplication.getInternalApp();
    app.useFeatures([Megh.createFeature("dup")]);
    expect(() => app.useFeatures([Megh.createFeature("dup")])).toThrow(
      /Two features are named "dup"/,
    );
  });

  it("freezes a feature once it is added to an app", () => {
    const f = Megh.createFeature("frozen");
    MeghApplication.getInternalApp().useFeatures([f]);
    expect(() => f.usePrefix("/late")).toThrow(/before the feature is added/);
  });

  it("can be installed in several test apps", async () => {
    const f = billingFeature();
    const t1 = start(MeghTest.createTestApplication({ features: [f] }));
    const t2 = start(MeghTest.createTestApplication({ features: [f] }));
    expect((await t1.get("/billing/invoices")).statusCode).toBe(200);
    expect((await t2.get("/billing/invoices")).statusCode).toBe(200);
  });
});

describe("feature hooks and health checks", () => {
  it("runs feature hooks with the app's", async () => {
    const order: string[] = [];
    const f = Megh.createFeature("hooks")
      .onInit(() => {
        order.push("feature:init");
      })
      .onReady(() => {
        order.push("feature:ready");
      })
      .onClose(() => {
        order.push("feature:close");
      });
    const t = MeghTest.createTestApplication({
      features: [f],
      setup: (app) =>
        app.onInit(() => {
          order.push("app:init");
        }),
    });
    await t.ready();
    await t.close();
    expect(order).toEqual([
      "app:init",
      "feature:init",
      "feature:ready",
      "feature:close",
    ]);
  });

  it("reports feature health checks under the feature name", async () => {
    const f = Megh.createFeature("pay").addHealthCheck("gateway", () => false);
    const t = start(
      MeghTest.createTestApplication({
        features: [f],
        setup: (app) => app.useHealth(),
      }),
    );
    const res = await t.get("/ready");
    expect(res.statusCode).toBe(503);
    expect(JSON.stringify(res.json())).toContain("pay.gateway");
  });
});

describe("useFeatures({ auto: true })", () => {
  it("imports every feature exported under the folder", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "megh-features-"));
    const featureFile = path.join(dir, "ping.feature.ts");
    const megh = path.resolve(__dirname, "megh.ts").replace(/\\/g, "/");
    const controller = path
      .resolve(__dirname, "../http/controller.ts")
      .replace(/\\/g, "/");
    const routes = path
      .resolve(__dirname, "../http/route-methods.ts")
      .replace(/\\/g, "/");
    fs.writeFileSync(
      featureFile,
      `import { Megh } from "${megh}";
import { Controller } from "${controller}";
import { Get } from "${routes}";
// No decorator syntax: files outside the project aren't compiled with it.
class AutoController {
  hi() { return { auto: true }; }
}
Get("/")(AutoController.prototype, "hi", Object.getOwnPropertyDescriptor(AutoController.prototype, "hi")!);
Controller("/auto")(AutoController);
const scanned = Megh.createFeature("scanned").usePrefix("/f").useControllers([AutoController]);
export default scanned;
`,
    );
    const savedTsNode = process.env.TS_NODE_DEV;
    process.env.TS_NODE_DEV = "1"; // scan .ts files, as under ts-node
    try {
      const app = MeghApplication.getInternalApp().useFeatures({
        auto: true,
        path: dir,
      });
      const t = start(MeghTest.from(app));
      expect((await t.get("/f/auto")).json()).toEqual({ auto: true });
    } finally {
      if (savedTsNode === undefined) delete process.env.TS_NODE_DEV;
      else process.env.TS_NODE_DEV = savedTsNode;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
