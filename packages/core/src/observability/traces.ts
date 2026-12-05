import { AsyncLocalStorage } from "async_hooks";
import { performance } from "perf_hooks";

/** Values a span can carry. */
export type SpanAttributes = Record<string, string | number | boolean>;

/** One timed step inside a request, as `megh monit` shows it. */
export interface MonitorSpan {
  id: number;
  /** The span this one ran inside; `null` for the request itself. */
  parent: number | null;
  name: string;
  /**
   * `request` (the whole request), `phase` (a Fastify lifecycle step),
   * `span` (from `withSpan()`) or `db` (an ORM query).
   */
  kind: "request" | "phase" | "span" | "db";
  /** Ms since the request started. */
  start: number;
  duration: number;
  attrs?: SpanAttributes;
  /** Set when the span failed. */
  error?: string;
}

/** A log line, as the monitor keeps it. */
export interface TraceLog {
  t: number;
  level: string;
  msg: string;
  data?: Record<string, unknown>;
}

/** One request, as the trace list shows it. */
export interface MonitorTraceSummary {
  /** The monitor's own id, unique per process. */
  id: string;
  /** W3C trace id: from OpenTelemetry (`useTracing()`), the caller's `traceparent`, or made up. */
  traceId: string;
  reqId: string;
  method: string;
  path: string;
  /** The route pattern, e.g. `/todos/:id`; `(not found)` when nothing matched. */
  route: string;
  status: number;
  /** Unix ms when the request arrived. */
  t: number;
  durationMs: number;
  spanCount: number;
  queryCount: number;
  /** Wall-clock ms with at least one query running (parallel queries overlap). */
  queryMs: number;
  error?: string;
}

/** One request with its spans and the logs written while it ran. */
export interface MonitorTrace extends MonitorTraceSummary {
  spans: MonitorSpan[];
  logs: TraceLog[];
  errorStack?: string;
}

const MAX_SPANS = 300;
const MAX_LOGS = 100;
const MAX_SQL = 2000;

const PHASES: [mark: string, label: string][] = [
  ["start", "onRequest hooks"],
  ["preParsing", "Parse body"],
  ["preValidation", "Validation"],
  ["preHandler", "Handler"],
  ["preSerialization", "Serialize"],
  ["onSend", "Send"],
];

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Total length of the union of the spans' time ranges. */
function busyTime(spans: MonitorSpan[]): number {
  let total = 0;
  let end = -Infinity;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const stop = s.start + s.duration;
    if (stop <= end) continue;
    total += stop - Math.max(s.start, end);
    end = stop;
  }
  return total;
}

/** The SQL with every `(…)` group (innermost first) replaced by `_`, so subqueries don't name the query. */
function topLevel(sql: string): string {
  let flat = sql;
  for (let i = 0; i < 32; i++) {
    const next = flat.replace(/\([^()]*\)/g, "_");
    if (next === flat) break;
    flat = next;
  }
  return flat;
}

/** A request being traced. Collects spans and logs until it ends. */
export class ActiveTrace {
  readonly startedAt = Date.now();
  private readonly t0 = performance.now();
  private readonly marks = new Map<string, number>([["start", 0]]);
  private readonly spans: MonitorSpan[] = [];
  private readonly open = new Map<number, number>();
  private readonly logs: TraceLog[] = [];
  private nextId = 1;
  private dropped = 0;
  error: { message: string; stack?: string } | undefined;

  constructor(
    readonly id: string,
    public traceId: string,
  ) {}

  now(): number {
    return performance.now() - this.t0;
  }

  /** Note when a lifecycle step began (`preHandler`, `onSend`, …). */
  mark(step: string): void {
    if (!this.marks.has(step)) this.marks.set(step, this.now());
  }

  /** Start a span; returns its id, or 0 when the trace is full. */
  begin(
    name: string,
    kind: MonitorSpan["kind"],
    parent: number | null,
    attrs?: SpanAttributes,
  ): number {
    if (this.spans.length >= MAX_SPANS) {
      this.dropped++;
      return 0;
    }
    const id = this.nextId++;
    this.spans.push({
      id,
      parent,
      name,
      kind,
      start: round(this.now()),
      duration: 0,
      attrs,
    });
    this.open.set(id, this.spans.length - 1);
    return id;
  }

  end(id: number, error?: unknown): void {
    const i = this.open.get(id);
    if (i === undefined) return;
    this.open.delete(id);
    const span = this.spans[i];
    span.duration = round(this.now() - span.start);
    if (error !== undefined)
      span.error = error instanceof Error ? error.message : String(error);
  }

  /** Add a span that already finished, e.g. a query Kysely just timed. */
  add(
    name: string,
    kind: MonitorSpan["kind"],
    parent: number | null,
    durationMs: number,
    attrs?: SpanAttributes,
    error?: string,
  ): void {
    if (this.spans.length >= MAX_SPANS) {
      this.dropped++;
      return;
    }
    const end = this.now();
    this.spans.push({
      id: this.nextId++,
      parent,
      name,
      kind,
      start: round(Math.max(0, end - durationMs)),
      duration: round(durationMs),
      attrs,
      error,
    });
  }

  log(entry: TraceLog): void {
    if (this.logs.length < MAX_LOGS) this.logs.push(entry);
  }

  /** Close the trace: build the request and phase spans around what ran. */
  finish(info: {
    reqId: string;
    method: string;
    path: string;
    route: string;
    status: number;
  }): MonitorTrace {
    const total = this.now();
    for (const id of [...this.open.keys()])
      this.end(id, "Didn't finish before the response was sent");

    const rootId = this.nextId++;
    const root: MonitorSpan = {
      id: rootId,
      parent: null,
      name: `${info.method} ${info.route}`,
      kind: "request",
      start: 0,
      duration: round(total),
      attrs: {
        "http.request.method": info.method,
        "url.path": info.path,
        "http.route": info.route,
        "http.response.status_code": info.status,
        "request.id": info.reqId,
      },
    };
    if (info.status >= 500)
      root.error = this.error?.message ?? `HTTP ${info.status}`;
    if (this.dropped) root.attrs!["megh.spans_dropped"] = this.dropped;

    // Consecutive lifecycle marks become phase spans. A step Fastify skipped
    // (no body, no serializer) just has no mark.
    const marks = PHASES.filter(([m]) => this.marks.has(m)).map(
      ([m, label]) => ({ label, at: this.marks.get(m)! }),
    );
    const phases: MonitorSpan[] = [];
    marks.forEach((m, i) => {
      const next = i + 1 < marks.length ? marks[i + 1].at : total;
      if (next - m.at < 0) return;
      phases.push({
        id: this.nextId++,
        parent: rootId,
        name: m.label,
        kind: "phase",
        start: round(m.at),
        duration: round(next - m.at),
      });
    });

    // Spans started outside any withSpan() hang under the phase they began in.
    for (const s of this.spans) {
      if (s.parent !== null) continue;
      const home =
        phases.find(
          (p) => s.start >= p.start && s.start <= p.start + p.duration,
        ) ?? root;
      s.parent = home.id;
    }

    const spans = [root, ...phases, ...this.spans].sort(
      (a, b) => a.start - b.start || a.id - b.id,
    );
    const queries = this.spans.filter((s) => s.kind === "db");
    return {
      id: this.id,
      traceId: this.traceId,
      reqId: info.reqId,
      method: info.method,
      path: info.path,
      route: info.route,
      status: info.status,
      t: this.startedAt,
      durationMs: round(total),
      spanCount: spans.length,
      queryCount: queries.length,
      queryMs: round(busyTime(queries)),
      error: root.error,
      spans,
      logs: this.logs,
      errorStack: this.error?.stack,
    };
  }
}

interface TraceStore {
  trace: ActiveTrace;
  /** The span new spans nest under; `null` at the request's top level. */
  parent: number | null;
}

const storage = new AsyncLocalStorage<TraceStore>();

/** The trace of the request running now, when the monitor is on. */
export function currentTrace(): ActiveTrace | undefined {
  return storage.getStore()?.trace;
}

/** Run `fn` (and the rest of the request) with `trace` as the current trace. */
export function runInTrace(trace: ActiveTrace, fn: () => void): void {
  storage.run({ trace, parent: null }, fn);
}

/**
 * Time a piece of work as a span of the current request's trace, shown in
 * the waterfall of `megh monit`. Spans nest: a `withSpan()` inside another
 * becomes its child. Outside a request, or without `app.useMonitor()`, it
 * just runs `fn`.
 *
 *   const rates = await withSpan("fetch exchange rates", () => api.rates(), { "rates.base": "USD" });
 */
export async function withSpan<T>(
  name: string,
  fn: () => T | Promise<T>,
  attributes?: SpanAttributes,
): Promise<T> {
  const store = storage.getStore();
  if (!store) return fn();
  const id = store.trace.begin(name, "span", store.parent, attributes);
  if (id === 0) return fn();
  try {
    const result = await storage.run({ trace: store.trace, parent: id }, fn);
    store.trace.end(id);
    return result;
  } catch (err) {
    store.trace.end(id, err);
    throw err;
  }
}

/**
 * Record a database query on the current trace; does nothing outside a
 * traced request. Parameters are left out: they may
 * hold passwords or personal data.
 */
export function recordQuery(
  dialect: string,
  sql: string,
  durationMs: number,
  error?: unknown,
): void {
  const store = storage.getStore();
  if (!store) return;
  const verb = /^\s*(\w+)/.exec(sql)?.[1]?.toUpperCase() ?? "QUERY";
  const table = /\b(?:from|into|update|join)\s+["`[]?([\w.]+)/i.exec(
    topLevel(sql.slice(0, MAX_SQL)),
  )?.[1];
  store.trace.add(
    table ? `${verb} ${table}` : verb,
    "db",
    store.parent,
    durationMs,
    {
      "db.system": dialect,
      "db.statement": sql.length > MAX_SQL ? sql.slice(0, MAX_SQL) + "…" : sql,
    },
    error === undefined
      ? undefined
      : error instanceof Error
        ? error.message
        : String(error),
  );
}

const PATCHED = Symbol.for("megh.monitor.kysely");

/** `SqliteAdapter` → `sqlite`, from the executor running the query. */
function dialectOf(executor: any): string {
  const name: string = executor?.adapter?.constructor?.name ?? "";
  return name.replace(/Adapter$/, "").toLowerCase() || "sql";
}

/**
 * Time every query of `db`'s Kysely copy as a span of the current trace.
 * Wraps `executeQuery` once on the executor's prototype, so transactions,
 * `withPlugin()` copies and the app's own `db` variable are covered too.
 * Outside a traced request the wrapper only forwards the call.
 */
export function instrumentKysely(db: { getExecutor(): object }): void {
  let proto = Object.getPrototypeOf(db.getExecutor());
  while (
    proto &&
    !Object.prototype.hasOwnProperty.call(proto, "executeQuery")
  ) {
    proto = Object.getPrototypeOf(proto);
  }
  if (!proto || proto[PATCHED] || typeof proto.executeQuery !== "function")
    return;
  const original = proto.executeQuery;
  proto[PATCHED] = true;
  proto.executeQuery = async function (
    this: unknown,
    compiled: { sql?: string },
    ...rest: unknown[]
  ) {
    if (!storage.getStore()) return original.call(this, compiled, ...rest);
    const started = performance.now();
    const sql = String(compiled?.sql ?? "");
    try {
      const result = await original.call(this, compiled, ...rest);
      recordQuery(dialectOf(this), sql, performance.now() - started);
      return result;
    } catch (err) {
      recordQuery(
        dialectOf(this),
        sql,
        performance.now() - started,
        err ?? "Query failed",
      );
      throw err;
    }
  };
}
