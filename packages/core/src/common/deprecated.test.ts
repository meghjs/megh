import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pino from "pino";
import * as core from "../index";
import { LoggerService } from "../observability/logger";
import { resetDeprecationWarnings } from "./deprecated";

/** The names #279 replaced: each must keep working until 1.0. */

let lines: string[];
const warnings = () =>
  lines.map((l) => JSON.parse(l)).filter((l) => l.module === "deprecations");

beforeEach(() => {
  lines = [];
  resetDeprecationWarnings();
  vi.spyOn(LoggerService, "child").mockImplementation((bindings) =>
    pino({}, { write: (l: string) => void lines.push(l) }).child(bindings),
  );
});
afterEach(() => vi.restoreAllMocks());

class Created extends core.MeghEvent<{ id: number }> {}

describe("renamed classes", () => {
  it.each([
    ["ValidationErrorException", "ValidationException"],
    ["InternalErrorException", "InternalServerErrorException"],
    ["EnvironmentVariableNotFound", "EnvironmentVariableError"],
    ["SmtpTransport", "SmtpMailTransport"],
    ["LogTransport", "LogMailTransport"],
    ["ArrayTransport", "ArrayMailTransport"],
    ["FailoverTransport", "FailoverMailTransport"],
    ["SendGridTransport", "SendGridMailTransport"],
    ["MailgunTransport", "MailgunMailTransport"],
    ["PostmarkTransport", "PostmarkMailTransport"],
    ["ResendTransport", "ResendMailTransport"],
  ])("%s is the same class as %s", (oldName, newName) => {
    const exports = core as unknown as Record<string, unknown>;
    expect(exports[newName]).toBeTypeOf("function");
    expect(exports[oldName]).toBe(exports[newName]);
  });

  it("keeps the error names that apps may compare", () => {
    expect(new core.ValidationException().name).toBe("ValidationError");
    expect(new core.InternalServerErrorException().name).toBe("InternalError");
  });

  it("MeghWorker is the base class now and MeghWorkerBase is gone", () => {
    expect(core.MeghWorker.prototype.start).toBeTypeOf("function");
    expect(core).not.toHaveProperty("MeghWorkerBase");
  });
});

describe("names that warn once when used", () => {
  const expectWarning = (oldName: string, newName: string) => {
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0].msg).toContain(`${oldName} is deprecated`);
    expect(warnings()[0].msg).toContain(newName);
  };

  it("app.useWorker and feature.useWorker", () => {
    class Jobs {}
    const app = core.MeghApplication.getInternalApp();
    expect(app.useWorker([Jobs])).toBe(app);
    app.useWorker([Jobs]);
    expectWarning("app.useWorker()", "app.useWorkers()");

    resetDeprecationWarnings();
    lines = [];
    const feature = core.Megh.createFeature("jobs");
    expect(feature.useWorker([Jobs])).toBe(feature);
    expect(feature.workers).toEqual([Jobs]);
    expectWarning("feature.useWorker()", "feature.useWorkers()");
  });

  it("@UseMiddleware runs the middleware", async () => {
    @core.AppMiddleware
    class Tag extends core.MeghMiddleware {
      async invoke(req: core.IRequest) {
        req.headers.tag = "yes";
        return req;
      }
    }
    @core.Controller("/old")
    @core.UseMiddleware(Tag)
    class OldController {
      @core.Get("/")
      get(@core.MeghRequest() req: core.IRequest) {
        return { tag: req.headers.tag };
      }
    }
    expectWarning("@UseMiddleware", "@UseMiddlewares");
    const t = core.MeghTest.createTestApplication({
      controllers: [OldController],
    });
    expect((await t.get("/old")).json()).toEqual({ tag: "yes" });
    await t.close();
  });

  it("an inline route's useMiddleware", async () => {
    @core.AppMiddleware
    class Tag extends core.MeghMiddleware {
      async invoke(req: core.HttpRequest) {
        req.headers.tag = "yes";
        return req;
      }
    }
    const app = core.MeghApplication.getInternalApp();
    app
      .mapGet("/inline", (req: core.HttpRequest) => ({ tag: req.headers.tag }))
      .useMiddleware([Tag]);
    expectWarning("route.useMiddleware()", "route.useMiddlewares()");
    const t = core.MeghTest.from(app);
    expect((await t.get("/inline")).json()).toEqual({ tag: "yes" });
    await t.close();
  });

  it("@Injectable", () => {
    @core.Injectable()
    class Service {}
    expect(core.MeghContainer.get(Service)).toBeInstanceOf(Service);
    expectWarning("@Injectable()", "@AppService");
  });

  it("@Queue", async () => {
    @core.Queue({ name: "old", worker: false, transport: "memory" })
    class OldQueue extends core.MeghQueue {
      constructor() {
        super();
      }
    }
    const queue = core.MeghContainer.get(OldQueue);
    expect(queue).toBeInstanceOf(OldQueue);
    await queue.close();
    expectWarning("@Queue", "@AppQueue");
  });

  it("Megh.createTestApplication", async () => {
    const t = core.Megh.createTestApplication({});
    await t.close();
    expectWarning(
      "Megh.createTestApplication()",
      "MeghTest.createTestApplication()",
    );
  });

  it("HttpResponse, once for all its methods", () => {
    expect(core.HttpResponse.Ok(1)).toEqual({ message: "success", data: 1 });
    core.HttpResponse.Created(1);
    core.HttpResponse.NoContent();
    expectWarning("HttpResponse", "Results");
  });

  it("a listener's handler() method", async () => {
    const seen: number[] = [];
    class Old extends core.MeghEventListener<Created> {
      private ids = seen;
      handler(event: Created) {
        this.ids.push(event.payload.id);
      }
    }
    const registry = core.EventRegistry.getInstance();
    registry.register(Created, new Old());
    await new core.EventDispatcher().dispatch(new Created({ id: 7 }));
    registry.clear(Created);
    expect(seen).toEqual([7]);
    expectWarning("A listener's handler() method", "handle()");
  });

  it("the new names don't warn", () => {
    class Listener extends core.MeghEventListener<Created> {
      handle() {}
    }
    core.EventRegistry.getInstance().register(Created, new Listener());
    core.EventRegistry.getInstance().clear(Created);
    @core.AppService
    class Service {}
    void Service;
    core.MeghApplication.getInternalApp().useWorkers([]);
    expect(warnings()).toEqual([]);
  });
});

describe("listeners", () => {
  it("prefers handle() when a class has both", async () => {
    const calls: string[] = [];
    core.EventRegistry.getInstance().register(Created, {
      handle: () => void calls.push("handle"),
      handler: () => void calls.push("handler"),
    });
    await new core.EventDispatcher().dispatch(new Created({ id: 1 }));
    core.EventRegistry.getInstance().clear(Created);
    expect(calls).toEqual(["handle"]);
  });

  it("fails when registered without handle(), naming the class", () => {
    class Nothing extends core.MeghEventListener<Created> {}
    expect(() =>
      core.EventRegistry.getInstance().register(Created, new Nothing()),
    ).toThrow(/Nothing for Created has no handle\(event\) method/);
  });
});
