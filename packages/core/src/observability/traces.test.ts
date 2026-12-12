import "reflect-metadata";
import Database from "better-sqlite3";
import { Kysely, SqliteDialect, sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { MeghApplication } from "../core/application";
import { Controller } from "../http/controller";
import { Get } from "../http/route-methods";
import { LoggerService } from "./logger";
import { instrumentKysely, withSpan } from "./traces";

let db: Kysely<any>;

@Controller("/t")
class TracedController {
  @Get("/work")
  async work() {
    new LoggerService().info("working");
    return withSpan(
      "load report",
      async () => {
        await withSpan("inner step", async () => {
          await sql`select 1 as one`.execute(db);
        });
        // Parallel, and named by the outer table, not the subquery's.
        await Promise.all([
          sql`select (select count(*) from notes) as n from labels`.execute(db),
          sql`select * from labels`.execute(db),
        ]);
        await db
          .transaction()
          .execute((trx) => sql`select count(*) as n from notes`.execute(trx));
        return { ok: true };
      },
      { "report.kind": "daily" },
    );
  }

  @Get("/boom")
  async boom() {
    await withSpan("about to fail", async () => {
      throw new Error("span failed");
    }).catch(() => undefined);
    throw new Error("handler blew up");
  }
}

const apps: MeghApplication[] = [];

async function boot(
  options: Parameters<MeghApplication["useMonitor"]>[0] = {},
) {
  const app = MeghApplication.getInternalApp({ autoloadPlugins: false });
  app.useErrorLogger(false);
  app.useMonitor(options);
  app.useControllers([TracedController]);
  apps.push(app);
  await app.run(0);
  return app;
}

const local = { remoteAddress: "127.0.0.1" };

beforeAll(async () => {
  // Like a sample app: its own Kysely, instrumented the way @meghjs/orm
  // does when it connects. Queries on this very instance (and its
  // transactions) are traced.
  db = new Kysely<any>({
    dialect: new SqliteDialect({ database: new Database(":memory:") }),
  });
  instrumentKysely(db);
  await sql`create table notes (id integer primary key, body text)`.execute(db);
  await sql`create table labels (id integer primary key)`.execute(db);
});
afterAll(async () => {
  await db.destroy();
});
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

describe("monitor traces", () => {
  it("records lifecycle phases, nested spans, ORM queries and logs", async () => {
    const app = await boot();
    expect((await app.inject({ url: "/t/work" })).statusCode).toBe(200);

    const list = (
      await app.inject({ url: "/_megh/monitor/traces", ...local })
    ).json();
    expect(list.enabled).toBe(true);
    expect(list.traces).toHaveLength(1);
    const item = list.traces[0];
    expect(item).toMatchObject({
      method: "GET",
      path: "/t/work",
      route: "/t/work",
      status: 200,
      queryCount: 4,
    });
    // Wall-clock DB time: overlapping queries count once.
    expect(item.queryMs).toBeLessThanOrEqual(item.durationMs);
    expect(item.traceId).toMatch(/^[\da-f]{32}$/);
    expect(item.spans).toBeUndefined();

    const res = await app.inject({
      url: `/_megh/monitor/traces/${item.id}`,
      ...local,
    });
    expect(res.statusCode).toBe(200);
    const trace = res.json();
    const byName = (n: string) => trace.spans.find((s: any) => s.name === n);

    const root = trace.spans.find((s: any) => s.kind === "request");
    expect(root).toMatchObject({ parent: null, name: "GET /t/work" });
    const handler = byName("Handler");
    expect(handler).toMatchObject({ kind: "phase", parent: root.id });

    const report = byName("load report");
    expect(report).toMatchObject({
      kind: "span",
      parent: handler.id,
      attrs: { "report.kind": "daily" },
    });
    const inner = byName("inner step");
    expect(inner.parent).toBe(report.id);

    const queries = trace.spans.filter((s: any) => s.kind === "db");
    expect(queries).toHaveLength(4);
    expect(queries[0]).toMatchObject({
      parent: inner.id,
      name: "SELECT",
      attrs: { "db.system": "sqlite" },
    });
    expect(queries.slice(1, 3).map((q: any) => q.name)).toEqual([
      "SELECT labels",
      "SELECT labels",
    ]);
    expect(queries[3]).toMatchObject({
      parent: report.id,
      name: "SELECT notes",
    });
    expect(queries[3].attrs["db.statement"]).toContain("from notes");

    for (const s of trace.spans) {
      expect(s.start).toBeGreaterThanOrEqual(0);
      expect(s.start + s.duration).toBeLessThanOrEqual(root.duration + 0.01);
    }
    expect(trace.logs.map((l: any) => l.msg)).toContain("working");
  });

  it("marks failed spans and keeps the error", async () => {
    const app = await boot();
    expect((await app.inject({ url: "/t/boom" })).statusCode).toBe(500);
    const [item] = (
      await app.inject({ url: "/_megh/monitor/traces", ...local })
    ).json().traces;
    expect(item).toMatchObject({ status: 500, error: "handler blew up" });
    const trace = (
      await app.inject({ url: `/_megh/monitor/traces/${item.id}`, ...local })
    ).json();
    expect(trace.errorStack).toContain("handler blew up");
    expect(trace.spans.find((s: any) => s.name === "about to fail").error).toBe(
      "span failed",
    );
  });

  it("continues the caller's trace id from traceparent", async () => {
    const app = await boot();
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    await app.inject({
      url: "/t/work",
      headers: { traceparent: `00-${traceId}-00f067aa0ba902b7-01` },
    });
    const [item] = (
      await app.inject({ url: "/_megh/monitor/traces", ...local })
    ).json().traces;
    expect(item.traceId).toBe(traceId);
  });

  it("keeps only the newest traces and 404s the dropped ones", async () => {
    const app = await boot({ traces: 2 });
    for (let i = 0; i < 3; i++) await app.inject({ url: "/t/work" });
    const { traces } = (
      await app.inject({ url: "/_megh/monitor/traces", ...local })
    ).json();
    expect(traces.map((t: any) => t.id)).toEqual(["3", "2"]);
    expect(
      (await app.inject({ url: "/_megh/monitor/traces/1", ...local }))
        .statusCode,
    ).toBe(404);
  });

  it("can be turned off, and withSpan still runs the work", async () => {
    const app = await boot({ traces: 0 });
    expect((await app.inject({ url: "/t/work" })).json()).toEqual({ ok: true });
    expect(
      (await app.inject({ url: "/_megh/monitor/traces", ...local })).json(),
    ).toMatchObject({ enabled: false, traces: [] });
  });

  it("needs the same access as the rest of the monitor", async () => {
    const app = await boot();
    const res = await app.inject({
      url: "/_megh/monitor/traces",
      remoteAddress: "10.0.0.5",
    });
    expect(res.statusCode).toBe(403);
  });

  it("withSpan outside a request just runs the function", async () => {
    await expect(withSpan("free", () => 42)).resolves.toBe(42);
  });
});
