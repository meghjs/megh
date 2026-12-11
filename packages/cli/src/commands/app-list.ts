/**
 * `megh event:list`, `listener:list`, `queue:list`, `worker:list`,
 * `task:list`, `feature:list` and `agent:list`: what the app declares, read
 * from the metadata its decorators leave, like `megh route:list` does for
 * routes.
 *
 * The sources are compiled with SWC to .megh/list and the files named by
 * kind (*.event.ts, *.listener.ts, *.queue.ts, *.worker.ts, *.task.ts,
 * *.feature.ts, *.agent.ts) are loaded in a child process, so the app's
 * import side effects can't reach the CLI and app.ts never runs.
 */
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { SwcCompiler } from "../compiler";
import { CliError } from "../errors";
import { meghDir, projectLayout } from "../utils/entry";
import { loadModuleWorkerSnippet, projectModuleFormat } from "../utils/module-format";
import { c } from "../utils/log";
import { requireProjectRoot } from "../utils/project";

export type EventInfo = {
  name: string;
  /** The wire type of a `@DistributedEvent()`; absent for a local event. */
  distributed?: string;
  listeners: string[];
  file: string;
};

export type ListenerInfo = {
  name: string;
  /** The event it handles; absent when it can't be told from the source. */
  event?: string;
  /** `@Listener(Event)`, or a `MeghEventListener` registered with `EventRegistry`. */
  via: "@Listener" | "EventRegistry";
  /** Consumer group of a `@Listener` (distributed events). */
  group?: string;
  /** `@Listener({ broadcast: true })`: every instance handles each event, in a group of its own. */
  broadcast?: boolean;
  file: string;
};

export type QueueInfo = {
  name: string;
  class: string;
  jobs: string[];
  /** `false` for a producer-only queue (`worker: false`). */
  worker: boolean;
  concurrency?: number;
  transport?: string;
  file: string;
};

export type WorkerInfo = { name: string; queue: string; concurrency?: number; transport?: string; file: string };

export type TaskInfo = {
  /** `Class#method`, or the `name` option. */
  name: string;
  class: string;
  method: string;
  type: "cron" | "interval" | "timeout";
  /** The cron expression, or the interval/timeout in ms. */
  schedule: string | number;
  timezone?: string;
  disabled: boolean;
  runOnInit: boolean;
  perInstance: boolean;
  file: string;
};

export type FeatureInfo = {
  name: string;
  prefix: string;
  version?: string | string[];
  controllers: string[];
  tasks: string[];
  workers: string[];
  file: string;
};

export type AgentInfo = { name: string; class: string; model: string; queue: string; file: string };

export type AppInventory = {
  events: EventInfo[];
  listeners: ListenerInfo[];
  queues: QueueInfo[];
  workers: WorkerInfo[];
  tasks: TaskInfo[];
  features: FeatureInfo[];
  agents: AgentInfo[];
};

export type ListKind = keyof AppInventory;

/** The file suffixes loaded to find each kind of class. */
const SUFFIXES = [".event.ts", ".listener.ts", ".queue.ts", ".worker.ts", ".task.ts", ".feature.ts", ".agent.ts"];

function sourceFiles(srcDir: string): string[] {
  if (!fs.existsSync(srcDir)) return [];
  return fs
    .readdirSync(srcDir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && SUFFIXES.some((s) => e.name.endsWith(s)))
    .map((e) => path.join((e as any).parentPath ?? (e as any).path, e.name))
    .sort();
}

// ── Runtime: compile, require, read the decorators' metadata ──────────────

const MARKER = "__MEGH_LIST__";

/**
 * Runs in a child process in the project root. Loads @meghjs/core from the
 * project, so `instanceof` and the `@Listener` registry are the ones the
 * compiled files use.
 */
const buildWorker = (isEsm: boolean) => `
${loadModuleWorkerSnippet(isEsm)}
(async () => {
const files = JSON.parse(process.argv[process.argv.length - 1]);
const errors = [];
let core;
try { core = require(require.resolve("@meghjs/core", { paths: [process.cwd()] })); }
catch (e) { console.log(${JSON.stringify(MARKER)} + JSON.stringify({ errors: ["@meghjs/core is not installed: " + (e && e.message || e)] })); process.exit(0); }

const sym = (name) => Symbol.for(name);
const ownSymbol = (target, description) =>
  (Reflect.getOwnMetadataKeys(target) || []).find((k) => typeof k === "symbol" && k.description === description);
const extendsClass = (value, base) => typeof base === "function" && value.prototype instanceof base;

const seen = new Set();
const out = { events: [], listenerClasses: [], queues: [], workers: [], tasks: [], features: [], agents: [], fileOf: new Map() };

for (const [src, compiled] of files) {
  let mod;
  try { mod = await __meghLoadModule(compiled); } catch (e) { errors.push(src + ": " + (e && e.message || e)); continue; }
  for (const [exportName, value] of Object.entries(mod)) {
    if (!value || seen.has(value)) continue;
    if (core.isFeature && core.isFeature(value)) {
      seen.add(value);
      out.features.push({
        name: value.name, prefix: value.prefix || "", version: value.version,
        controllers: (value.controllers || []).map((c) => c.name),
        tasks: (value.tasks || []).map((c) => c.name),
        workers: (value.workers || []).map((c) => c.name),
        file: src,
      });
      continue;
    }
    if (typeof value !== "function") continue;
    seen.add(value);
    const className = exportName !== "default" ? exportName : value.name;
    out.fileOf.set(value, src);

    if (extendsClass(value, core.MeghEvent)) {
      out.events.push({ cls: value, name: className, distributed: value[sym("megh:event:type")], file: src });
    }
    if (extendsClass(value, core.MeghEventListener)) {
      out.listenerClasses.push({ cls: value, name: className, file: src });
    }
    const queue = value[sym("megh:queue:config")];
    if (queue) {
      const jobs = [];
      for (let p = value.prototype; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        if (Object.prototype.hasOwnProperty.call(p, sym("megh:jobs"))) {
          for (const j of p[sym("megh:jobs")]) if (!jobs.includes(j.name)) jobs.push(j.name);
        }
      }
      out.queues.push({
        name: queue.name, class: className, jobs, worker: queue.worker !== false,
        concurrency: queue.worker ? queue.worker.concurrency : undefined, transport: queue.transport, file: src,
      });
    }
    const worker = Object.prototype.hasOwnProperty.call(value, sym("megh:worker:config")) && value[sym("megh:worker:config")];
    if (worker) {
      out.workers.push({ name: className, queue: worker.queue, concurrency: worker.concurrency, transport: worker.transport, file: src });
    }
    for (const kind of ["cron", "interval", "timeout"]) {
      const key = ownSymbol(value, "megh:" + kind);
      if (!key) continue;
      for (const job of Reflect.getOwnMetadata(key, value) || []) {
        const o = job.options || {};
        out.tasks.push({
          name: o.name || className + "#" + job.methodName, class: className, method: job.methodName,
          type: kind, schedule: kind === "cron" ? job.expression : job.ms, timezone: o.timezone,
          disabled: !!o.disabled, runOnInit: !!o.runOnInit, perInstance: !!o.perInstance, file: src,
        });
      }
    }
    const agent = Object.prototype.hasOwnProperty.call(value, sym("megh:agent")) && value[sym("megh:agent")];
    if (agent) {
      const base = value.name.replace(/Agent$/, "") || value.name;
      const name = agent.name || base.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();
      out.agents.push({
        name, class: className,
        model: agent.model ? agent.model.provider + "/" + agent.model.id : "",
        queue: agent.queue || "agents", file: src,
      });
    }
  }
}

const listeners = [];
const decorated = new Set();
for (const r of (core.getRegisteredListeners ? core.getRegisteredListeners() : [])) {
  decorated.add(r.listener);
  listeners.push({
    name: r.listener.name, event: r.event && r.event.name, via: "@Listener",
    group: (r.options && r.options.group) || r.listener.name, file: out.fileOf.get(r.listener),
    ...(r.options && r.options.broadcast ? { broadcast: true } : {}),
  });
}
for (const l of out.listenerClasses) {
  if (!decorated.has(l.cls)) listeners.push({ name: l.name, via: "EventRegistry", file: l.file });
}
console.log(${JSON.stringify(MARKER)} + JSON.stringify({
  inventory: {
    events: out.events.map(({ cls, ...e }) => e),
    listeners, queues: out.queues, workers: out.workers, tasks: out.tasks, features: out.features, agents: out.agents,
  },
  errors,
}));
process.exit(0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
`;

/** The event a `class X extends MeghEventListener<Event>` handles, from its source. */
export function listenerEventFromSource(source: string, className: string): string | undefined {
  const re = new RegExp(`class\\s+${className}\\b[^{]*?extends\\s+MeghEventListener\\s*<\\s*([A-Za-z_$][\\w$]*)`);
  return source.match(re)?.[1];
}

export function inspectApp(root: string): AppInventory {
  const layout = projectLayout(root);
  const files = sourceFiles(layout.srcDir);
  const empty: AppInventory = { events: [], listeners: [], queues: [], workers: [], tasks: [], features: [], agents: [] };
  if (!files.length) return empty;

  const format = projectModuleFormat(root);
  const cacheDir = path.join(meghDir(root), "list");
  fs.rmSync(cacheDir, { recursive: true, force: true });
  const compiler = new SwcCompiler(layout.srcDir, cacheDir, layout.compilerOptions, format);
  const failures = compiler.compileAll();
  if (failures.size) {
    const list = [...failures].map(([f, e]) => `${path.relative(root, f)}: ${e.split("\n")[0]}`).join("\n  ");
    throw new CliError(`Compilation failed:\n  ${list}`);
  }
  const pairs = files.map((f) => [path.relative(root, f).split(path.sep).join("/"), compiler.outFileFor(f)]);
  const result = spawnSync(process.execPath, ["-e", buildWorker(format === "esm"), JSON.stringify(pairs)], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: process.env.NODE_ENV ?? "development" },
    maxBuffer: 64 * 1024 * 1024,
  });
  const line = (result.stdout ?? "").split(/\r?\n/).find((l) => l.startsWith(MARKER));
  if (!line) {
    throw new CliError(`Could not load the app's files:\n${result.stderr || result.stdout || result.error?.message}`);
  }
  const { inventory, errors } = JSON.parse(line.slice(MARKER.length)) as { inventory?: AppInventory; errors: string[] };
  if (errors.length || !inventory) {
    throw new CliError(`Could not load the app's files:\n  ${errors.join("\n  ")}`);
  }

  // A MeghEventListener's event is a type argument, gone at runtime: read it from the source.
  for (const l of inventory.listeners) {
    if (l.event || !l.file) continue;
    const event = listenerEventFromSource(fs.readFileSync(path.join(root, l.file), "utf8"), l.name);
    if (event) l.event = event;
  }
  for (const e of inventory.events) {
    e.listeners = inventory.listeners.filter((l) => l.event === e.name).map((l) => l.name);
  }
  return inventory;
}

// ── Output ────────────────────────────────────────────────────────────────

function table(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (row: string[]) => row.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
  return [c.bold(fmt(head)), ...rows.map(fmt)].join("\n");
}

/** `90000` → `1m30s`. */
export function formatMs(ms: number): string {
  if (ms < 1000 || ms % 1000) return `${ms}ms`;
  let s = ms / 1000;
  const parts: string[] = [];
  for (const [unit, size] of [["d", 86400], ["h", 3600], ["m", 60]] as const) {
    if (s >= size) {
      parts.push(`${Math.floor(s / size)}${unit}`);
      s %= size;
    }
  }
  if (s) parts.push(`${s}s`);
  return parts.join("");
}

const list = (items: string[]) => (items.length ? items.join(", ") : "-");
const file = (f?: string) => f ?? "-";

export function formatList(kind: ListKind, inv: AppInventory): string {
  switch (kind) {
    case "events":
      if (!inv.events.length) return "No events found (src/**/*.event.ts).";
      return table(
        ["EVENT", "DISTRIBUTED", "LISTENERS", "FILE"],
        inv.events.map((e) => [e.name, e.distributed ?? "-", list(e.listeners), e.file]),
      );
    case "listeners":
      if (!inv.listeners.length) return "No listeners found (src/**/*.listener.ts).";
      return table(
        ["LISTENER", "EVENT", "VIA", "GROUP", "FILE"],
        inv.listeners.map((l) => [
          l.name,
          l.event ?? "?",
          l.via,
          l.group ? (l.broadcast ? `${l.group} (broadcast)` : l.group) : "-",
          file(l.file),
        ]),
      );
    case "queues":
      if (!inv.queues.length) return "No queues found (src/**/*.queue.ts).";
      return table(
        ["QUEUE", "CLASS", "JOBS", "WORKER", "TRANSPORT", "FILE"],
        inv.queues.map((q) => [
          q.name,
          q.class,
          list(q.jobs),
          q.worker ? (q.concurrency ? `yes (${q.concurrency})` : "yes") : "no",
          q.transport ?? "default",
          q.file,
        ]),
      );
    case "workers":
      if (!inv.workers.length) return "No workers found (src/**/*.worker.ts).";
      return table(
        ["WORKER", "QUEUE", "CONCURRENCY", "TRANSPORT", "FILE"],
        inv.workers.map((w) => [w.name, w.queue, String(w.concurrency ?? 1), w.transport ?? "default", w.file]),
      );
    case "tasks":
      if (!inv.tasks.length) return "No scheduled tasks found (src/**/*.task.ts).";
      return table(
        ["TASK", "SCHEDULE", "TIMEZONE", "FLAGS", "FILE"],
        inv.tasks.map((t) => [
          t.name,
          t.type === "cron"
            ? `cron ${t.schedule}`
            : t.type === "interval"
              ? `every ${formatMs(t.schedule as number)}`
              : `once after ${formatMs(t.schedule as number)}`,
          t.timezone ?? "-",
          list(
            [t.disabled && "disabled", t.runOnInit && "runOnInit", t.perInstance && "perInstance"].filter(
              (f): f is string => !!f,
            ),
          ),
          t.file,
        ]),
      );
    case "features":
      if (!inv.features.length) return "No features found (src/**/*.feature.ts).";
      return table(
        ["FEATURE", "PREFIX", "VERSION", "CONTROLLERS", "TASKS", "WORKERS", "FILE"],
        inv.features.map((f) => [
          f.name,
          f.prefix || "-",
          f.version === undefined ? "-" : [f.version].flat().join(", "),
          list(f.controllers),
          list(f.tasks),
          list(f.workers),
          f.file,
        ]),
      );
    case "agents":
      if (!inv.agents.length) return "No agents found (src/**/*.agent.ts).";
      return table(
        ["AGENT", "CLASS", "MODEL", "QUEUE", "FILE"],
        inv.agents.map((a) => [a.name, a.class, a.model, a.queue, a.file]),
      );
  }
}

export type AppListOptions = { cwd?: string; json?: boolean };

/** Print one kind of the app's declarations, as a table or JSON. */
export function appList<K extends ListKind>(kind: K, opts: AppListOptions = {}): AppInventory[K] {
  const root = requireProjectRoot(opts.cwd ?? process.cwd());
  const inv = inspectApp(root);
  console.log(opts.json ? JSON.stringify(inv[kind], null, 2) : formatList(kind, inv));
  return inv[kind];
}
