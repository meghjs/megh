/**
 * app.useWorker() starts workers at startup, and app.runWorkers() runs them
 * without the HTTP server (what `megh worker:run` calls).
 */
import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import { MeghApplication } from "../core/application";
import { Controller } from "../http/controller";
import { Get } from "../http/route-methods";
import { MeghTest } from "../core/testing";
import { Container } from "../di";
import { Job } from "./types";
import { MeghWorker, MeghWorkerBase } from "./worker";
import { MeghQueue, Queue } from "./queue";

const order: string[] = [];

@MeghWorker({ queue: "rw-email", transport: "memory" })
class EmailWorker extends MeghWorkerBase {
  async process(_job: Job) {}
  start() {
    order.push("EmailWorker");
    return super.start();
  }
}

@MeghWorker({ queue: "rw-report", transport: "memory" })
class ReportWorker extends MeghWorkerBase {
  async process(_job: Job) {}
}

@Queue({ name: "rw-producer", transport: "memory", worker: false })
class ProducerQueue extends MeghQueue {}

class NotAWorker {}

let apps: MeghApplication[] = [];
const newApp = () => {
  const app = MeghApplication.getInternalApp();
  apps.push(app);
  return app;
};
afterEach(async () => {
  await Promise.all(apps.map((a) => a.close()));
  apps = [];
  order.length = 0;
});

const running = (cls: Function) => {
  // Resolved through the container, so this is the instance the app started.
  return (Container.get(cls) as MeghWorkerBase).isRunning();
};

describe("useWorker()", () => {
  it("starts workers at startup, after the onInit hooks", async () => {
    const app = newApp();
    app.onInit(() => {
      order.push("onInit");
    });
    app.useWorker([EmailWorker]);
    expect(order).toEqual([]);
    const t = MeghTest.from(app);
    await t.ready();
    expect(order).toEqual(["onInit", "EmailWorker"]);
    await t.close();
  });

  it("starts a worker at once when the app already started", async () => {
    const app = newApp();
    const t = MeghTest.from(app);
    await t.ready();
    app.useWorker([EmailWorker]);
    expect(order).toEqual(["EmailWorker"]);
    await t.close();
  });

  it("rejects something that isn't a class", () => {
    expect(() => newApp().useWorker(["EmailWorker" as any])).toThrow(
      /queue or worker classes/,
    );
  });
});

describe("runWorkers()", () => {
  it("runs every registered worker, without the HTTP server or controllers", async () => {
    @Controller("/rw")
    class RwController {
      @Get("/")
      hi() {
        return {};
      }
    }
    const app = newApp();
    app.useControllers([RwController]);
    app.useWorker([EmailWorker, ReportWorker]);
    const names = await app.runWorkers();
    expect(names).toEqual(["EmailWorker", "ReportWorker"]);
    expect(running(EmailWorker)).toBe(true);
    expect(running(ReportWorker)).toBe(true);
    const fastify = (app as any).fastify;
    expect(fastify.server.listening).toBe(false);
    expect(fastify.hasRoute({ method: "GET", url: "/rw" })).toBe(false);
  });

  it("runs only the workers named, by class or queue name", async () => {
    const app = newApp();
    app.useWorker([EmailWorker, ReportWorker]);
    expect(await app.runWorkers(["rw-report"])).toEqual(["ReportWorker"]);
    expect(order).toEqual([]);
  });

  it("finds a @MeghWorker the app doesn't register", async () => {
    const app = newApp();
    expect(await app.runWorkers(["EmailWorker"])).toEqual(["EmailWorker"]);
  });

  it("runs the onInit hooks first", async () => {
    const app = newApp();
    app.onInit(() => {
      order.push("onInit");
    });
    await app.runWorkers([EmailWorker]);
    expect(order).toEqual(["onInit", "EmailWorker"]);
  });

  it("explains what's wrong with the selection", async () => {
    await expect(newApp().runWorkers()).rejects.toThrow(/No workers to run/);
    await expect(newApp().runWorkers(["Nope"])).rejects.toThrow(
      /No worker named "Nope".*EmailWorker/,
    );
    await expect(newApp().runWorkers([NotAWorker])).rejects.toThrow(
      /NotAWorker is not a worker/,
    );
    await expect(newApp().runWorkers([ProducerQueue])).rejects.toThrow(
      /only adds jobs to "rw-producer"/,
    );
  });

  it("can't run twice", async () => {
    const app = newApp();
    await app.runWorkers([EmailWorker]);
    await expect(app.runWorkers([EmailWorker])).rejects.toThrow(
      /already running/,
    );
  });
});
