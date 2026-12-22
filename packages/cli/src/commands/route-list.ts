import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { SwcCompiler } from "../compiler";
import { CliError } from "../errors";
import { stripComments } from "../generators/migration-schema";
import { meghDir, projectLayout } from "../utils/entry";
import { loadModuleWorkerSnippet, projectModuleFormat } from "../utils/module-format";
import { c, log } from "../utils/log";
import { requireProjectRoot } from "../utils/project";
import { appRouting, featureOf, joinRoute, mountRoute, scanFeatures, type Mount } from "./route-mounts";

export { joinRoute };

/**
 * How a route is protected:
 * - `authorized` (or `authorized:<name>`): `@Authorized` on the route or its controller.
 * - `public`: `@Public()`, which skips a `useAuthorization` default.
 * - `default`: neither; protected only when the app sets `useAuthorization(handler, { default })`.
 */
export type RouteAuth = "public" | "default" | `authorized${string}`;
/** An `@Tool()` on the route (from @meghjs/ai): the name the model sees. */
export type RouteTool = { name: string; description?: string; confirm: boolean };
export type Route = {
  method: string;
  path: string;
  controller: string;
  handler: string;
  file: string;
  auth: RouteAuth;
  tool?: RouteTool;
  /** API version, once the app calls `useVersioning()`. */
  version?: string;
  /** Another route has the same method, path and version. */
  duplicate?: true;
};
/** A controller's route before its feature and src/app.ts place it. */
export type ControllerRoute = Omit<Route, "version" | "duplicate"> & { versions?: string[] };

/** Same default as @meghjs/ai: `OrderController.findOne` → `order_find_one`. */
export function defaultToolName(controller: string, handler: string): string {
  const snake = (s: string) =>
    s
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/([A-Z])([A-Z][a-z])/g, "$1_$2")
      .toLowerCase();
  const base = controller.replace(/Controller$/, "") || controller;
  return `${snake(base)}_${snake(handler)}`.slice(0, 64);
}
export type RouteListOptions = { cwd?: string; json?: boolean; static?: boolean };

function filesNamed(srcDir: string, suffix: string): string[] {
  if (!fs.existsSync(srcDir)) return [];
  return fs
    .readdirSync(srcDir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(suffix))
    .map((e) => path.join((e as any).parentPath ?? (e as any).path, e.name))
    .sort();
}

/** Place each controller route under its feature, the global prefix and its versions. */
function placeRoutes(srcDir: string, found: { route: ControllerRoute; mount?: Mount }[]): Route[] {
  const app = appRouting(srcDir);
  const routes = found.flatMap(({ route: { versions, ...route }, mount }) =>
    mountRoute({ path: route.path, versions }, mount, app).map((at): Route => ({ ...route, ...at })),
  );
  const seen = new Map<string, Route>();
  for (const route of routes) {
    const key = `${route.method} ${route.path} ${route.version ?? ""}`;
    const first = seen.get(key);
    if (first) first.duplicate = route.duplicate = true;
    else seen.set(key, route);
  }
  return routes;
}

// ── Runtime: compile, require, read Megh's route metadata ───────────────

const MARKER = "__MEGH_ROUTES__";

/**
 * Runs in a child process (so the app's import side effects cannot affect the
 * CLI). Loads each compiled controller (CommonJS or ESM) and reads the metadata
 * written by `@Controller` (symbol "icontroller:options") and `@Get`/`@Post`/...
 * ("route:method", "route:path"). The *.feature.ts files are loaded first, to
 * know which feature each controller belongs to.
 */
const buildWorker = (isEsm: boolean) => `
${loadModuleWorkerSnippet(isEsm)}
(async () => {
const files = JSON.parse(process.argv[process.argv.length - 1]);
const out = [];
const errors = [];
const features = [];
let core;
try { core = require(require.resolve("@meghjs/core", { paths: [process.cwd()] })); } catch {}
const inFolder = (file, dir) =>
  require("path").resolve(file).startsWith(require("path").resolve(dir) + require("path").sep);
for (const [src, compiled] of files.features) {
  let mod;
  try { mod = await __meghLoadModule(compiled); } catch (e) { errors.push(src + ": " + (e && e.message || e)); continue; }
  for (const value of Object.values(mod)) {
    if (core && core.isFeature && core.isFeature(value) && !features.includes(value)) features.push(value);
  }
}
const mountOf = (cls, src) => {
  const f = features.find((x) => x.controllers.includes(cls))
    || features.find((x) => (x.controllerScans || []).some((dir) => inFolder(src, dir)));
  return f ? { prefix: f.prefix || "", version: f.version } : undefined;
};
for (const [src, compiled] of files.controllers) {
  let mod;
  try { mod = await __meghLoadModule(compiled); } catch (e) { errors.push(src + ": " + (e && e.message || e)); continue; }
  if (typeof Reflect.getOwnMetadataKeys !== "function") {
    errors.push("reflect-metadata is not loaded; is @meghjs/core installed?");
    break;
  }
  for (const value of Object.values(mod)) {
    if (typeof value !== "function") continue;
    const key = Reflect.getOwnMetadataKeys(value).find(
      (k) => typeof k === "symbol" && k.description === "icontroller:options");
    if (!key) continue;
    const meta = Reflect.getOwnMetadata(key, value) || {};
    const proto = value.prototype;
    const authOf = (target, name) => {
      const keys = name === undefined ? Reflect.getMetadataKeys(target) : Reflect.getMetadataKeys(target, name);
      const find = (desc) => (keys || []).find((k) => typeof k === "symbol" && k.description === desc);
      const a = find("iauthorization:options") || find("idatasource:authorization");
      const p = find("megh:public");
      return {
        authorized: a ? (name === undefined ? Reflect.getMetadata(a, target) : Reflect.getMetadata(a, target, name)) : undefined,
        isPublic: !!p,
      };
    };
    const cls = authOf(value);
    const fmtAuth = (a) => "authorized" + (a.options && a.options.name ? ":" + a.options.name : "");
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === "constructor") continue;
      const method = Reflect.getMetadata("route:method", proto, name);
      if (!method) continue;
      const own = authOf(value, name);
      const auth =
        own.authorized && own.authorized.authorize ? fmtAuth(own.authorized)
        : own.isPublic ? "public"
        : cls.authorized && cls.authorized.authorize ? fmtAuth(cls.authorized)
        : cls.isPublic ? "public"
        : "default";
      // @Tool() from @meghjs/ai, keyed by Symbol.for("megh:tool").
      const toolKey = (Reflect.getMetadataKeys(proto, name) || []).find(
        (k) => typeof k === "symbol" && k.description === "megh:tool");
      const t = toolKey ? Reflect.getMetadata(toolKey, proto, name) : undefined;
      const tool = t ? { name: t.name, description: t.description, confirm: t.confirm === true } : undefined;
      const versionKey = Symbol.for("megh:version");
      const versions = Reflect.getMetadata(versionKey, proto, name)
        || Reflect.getMetadata(versionKey, value) || (meta.options && meta.options.version);
      out.push({ mount: mountOf(value, src), versions: versions === undefined ? undefined : [].concat(versions),
        controllerPath: meta.path || "/", method, path: Reflect.getMetadata("route:path", proto, name) || "/",
        controller: value.name, handler: name, file: src, auth, tool });
    }
  }
}
console.log(${JSON.stringify(MARKER)} + JSON.stringify({ routes: out, errors }));
process.exit(0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
`;

export function runtimeRoutes(root: string): Route[] {
  const layout = projectLayout(root);
  const format = projectModuleFormat(root);
  const cacheDir = path.join(meghDir(root), "route-list");
  fs.rmSync(cacheDir, { recursive: true, force: true });
  const compiler = new SwcCompiler(layout.srcDir, cacheDir, layout.compilerOptions, format);
  const failures = compiler.compileAll();
  if (failures.size) {
    const list = [...failures].map(([f, e]) => `${path.relative(root, f)}: ${e.split("\n")[0]}`).join("\n  ");
    throw new CliError(`Compilation failed:\n  ${list}`);
  }
  const compiled = (suffix: string) =>
    filesNamed(layout.srcDir, suffix).map((f) => [path.relative(root, f), compiler.outFileFor(f)]);
  const files = { controllers: compiled(".controller.ts"), features: compiled(".feature.ts") };
  if (!files.controllers.length) return [];

  const result = spawnSync(process.execPath, ["-e", buildWorker(format === "esm"), JSON.stringify(files)], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: process.env.NODE_ENV ?? "development" },
    maxBuffer: 64 * 1024 * 1024,
  });
  const line = (result.stdout ?? "").split(/\r?\n/).find((l) => l.startsWith(MARKER));
  if (!line) {
    throw new CliError(`Could not load controllers:\n${result.stderr || result.stdout || result.error?.message}`);
  }
  const { routes, errors } = JSON.parse(line.slice(MARKER.length));
  if (errors.length) {
    throw new CliError(`Could not load controllers:\n  ${errors.join("\n  ")}\nTry --static to scan the source instead.`);
  }
  const found = routes.map((r: any) => ({ mount: r.mount, route: {
    method: String(r.method).toUpperCase(),
    path: joinRoute(r.controllerPath, r.path),
    controller: r.controller,
    handler: r.handler,
    file: r.file.split(path.sep).join("/"),
    auth: r.auth ?? "default",
    ...(r.versions && { versions: r.versions }),
    ...(r.tool && {
      tool: {
        name: r.tool.name ?? defaultToolName(r.controller, r.handler),
        ...(r.tool.description !== undefined && { description: r.tool.description }),
        confirm: r.tool.confirm,
      },
    }),
  } }));
  return placeRoutes(layout.srcDir, found);
}

// ── Static: scan decorators in the source ─────────────────────────────────

const STRING = /^\s*(['"`])((?:(?!\1).)*)\1/;

function decoratorPath(args: string | undefined): string {
  if (!args) return "/";
  const literal = args.match(STRING);
  if (literal) return literal[2] || "/";
  const objPath = args.match(/path\s*:\s*(['"`])((?:(?!\1).)*)\1/);
  return objPath ? objPath[2] : "/";
}

/** The `@Decorator(...)` lines directly above the end of `text`. */
function trailingDecorators(text: string): string {
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line === "" && kept.length === 0) continue;
    if (!line.startsWith("@")) break;
    kept.unshift(line);
  }
  return kept.join("\n");
}

/** Index of the `)` matching the `(` at `open`, skipping strings, or -1. */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === "\\") i++;
    } else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }
  return -1;
}

/** The method declared after `from`, past its other decorators and comments. `end` is after its `(`. */
function handlerAfter(text: string, from: number): { name: string; end: number } | undefined {
  let at = from;
  for (;;) {
    const skip = text.slice(at).match(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?:public|private|protected|async|override)\s+)/);
    if (skip) {
      at += skip[0].length;
      continue;
    }
    const decorator = text.slice(at).match(/^@[\w$.]+\s*/);
    if (!decorator) break;
    at += decorator[0].length;
    if (text[at] === "(") {
      const end = closingParen(text, at);
      if (end === -1) return undefined;
      at = end + 1;
    }
  }
  const name = text.slice(at).match(/^([A-Za-z_$][\w$]*)\s*(?:<[^(]*>)?\s*\(/);
  return name ? { name: name[1], end: at + name[0].length } : undefined;
}

/** `authorized[:name]` or `public` from the decorators in `text`, if any. */
function scanAuth(text: string): RouteAuth | undefined {
  const authorized = text.match(/@Authorized\s*\(([^)]*)\)/);
  if (authorized) {
    const args = authorized[1].trim();
    const name = args.match(STRING)?.[2] ?? args.match(/name\s*:\s*(['"`])((?:(?!\1).)*)\1/)?.[2];
    return name ? `authorized:${name}` : "authorized";
  }
  return /@Public\s*\(/.test(text) ? "public" : undefined;
}

/** The versions in an `@Version("1")` or `@Version(["1", "2"])` in `text`. */
function scanVersions(text: string): string[] | undefined {
  const m = text.match(/@Version\s*\(([^)]*)\)/);
  const found = m ? [...m[1].matchAll(/(['"`])([^'"`]+)\1/g)].map((x) => x[2]) : [];
  return found.length ? found : undefined;
}

/** An `@Tool({...})` in `text`, with its string-literal name and description. */
function scanTool(text: string, controller: string, handler: string): RouteTool | undefined {
  const m = text.match(/@Tool\s*\(\s*\{([\s\S]*?)\}\s*\)/);
  if (!m) return undefined;
  const field = (key: string) => {
    const q = m[1].match(new RegExp(`\\b${key}\\s*:\\s*(['"\`])`));
    if (!q) return undefined;
    const start = q.index! + q[0].length;
    const end = m[1].indexOf(q[1], start);
    return end === -1 ? undefined : m[1].slice(start, end);
  };
  const description = field("description");
  return {
    name: field("name") ?? defaultToolName(controller, handler),
    ...(description !== undefined && { description }),
    confirm: /\bconfirm\s*:\s*true\b/.test(m[1]),
  };
}

/** Scan `@Controller` classes and their `@Get`/`@Post`/... methods without running any code. */
export function scanRoutes(text: string, file: string): ControllerRoute[] {
  // A comment may name a decorator, as the one on generated controllers does.
  const source = stripComments(text);
  const routes: ControllerRoute[] = [];
  const ctrlRe = /@Controller\b(?:\s*\(([^)]*)\))?[\s\S]*?\bclass\s+([A-Za-z_$][\w$]*)/g;
  const ctrls = [...source.matchAll(ctrlRe)];
  ctrls.forEach((m, i) => {
    const start = m.index! + m[0].length;
    const end = i + 1 < ctrls.length ? ctrls[i + 1].index! : source.length;
    const body = source.slice(start, end);
    const base = decoratorPath(m[1]);
    // The class's decorators: the lines above @Controller, and up to `class X`.
    const classDecorators = trailingDecorators(source.slice(0, m.index!)) + m[0];
    const classAuth = scanAuth(classDecorators);
    const option = m[1]?.match(/\bversion\s*:\s*(\[[^\]]*\]|(['"`])[^'"`]*\2)/);
    const classVersions = scanVersions(classDecorators) ?? (option ? scanVersions(`@Version(${option[1]})`) : undefined);
    let prevEnd = 0;
    for (const m2 of body.matchAll(/@(Get|Post|Put|Patch|Delete|Options|All)\s*(?=\()/g)) {
      const open = m2.index! + m2[0].length;
      const argsEnd = closingParen(body, open);
      const handler = argsEnd === -1 ? undefined : handlerAfter(body, argsEnd + 1);
      if (!handler) continue;
      const r = {
        index: m2.index!,
        method: m2[1],
        args: body.slice(open + 1, argsEnd),
        handler: handler.name,
        text: body.slice(m2.index!, handler.end),
      };
      // The method's decorators: the lines above @Get, and up to its name.
      const decorators = trailingDecorators(body.slice(0, r.index)) + r.text;
      const own = scanAuth(decorators);
      const versions = scanVersions(decorators) ?? classVersions;
      const auth: RouteAuth = own ?? classAuth ?? "default";
      // From the previous handler to this one: @Tool({...}) often spans lines.
      const tool = scanTool(body.slice(prevEnd, r.index + r.text.length), m[2], r.handler);
      prevEnd = r.index + r.text.length;
      routes.push({
        method: r.method.toUpperCase(),
        path: joinRoute(base, decoratorPath(r.args)),
        controller: m[2],
        handler: r.handler,
        file,
        auth,
        ...(versions && { versions }),
        ...(tool && { tool }),
      });
    }
  });
  return routes;
}

export function staticRoutes(root: string): Route[] {
  const layout = projectLayout(root);
  const features = filesNamed(layout.srcDir, ".feature.ts").flatMap((f) => scanFeatures(fs.readFileSync(f, "utf8"), f));
  const found = filesNamed(layout.srcDir, ".controller.ts").flatMap((f) =>
    scanRoutes(fs.readFileSync(f, "utf8"), path.relative(root, f).split(path.sep).join("/")).map((route) => ({
      route,
      mount: featureOf(features, route.controller, f, root),
    })),
  );
  return placeRoutes(layout.srcDir, found);
}

// ── Command ───────────────────────────────────────────────────────────────

export function formatRoutes(routes: Route[]): string {
  if (!routes.length) return "No routes found.";
  // The TOOL column only appears when the app has @Tool routes (@meghjs/ai).
  const tools = routes.some((r) => r.tool);
  // So does VERSION, when the app calls useVersioning().
  const versions = routes.some((r) => r.version);
  const rows = routes.map((r) => [
    r.method,
    r.path,
    ...(versions ? [r.version ?? ""] : []),
    r.auth,
    `${r.controller}.${r.handler}`,
    ...(tools ? [r.tool ? r.tool.name + (r.tool.confirm ? " (confirm)" : "") : ""] : []),
  ]);
  const head = ["METHOD", "PATH", ...(versions ? ["VERSION"] : []), "AUTH", "HANDLER", ...(tools ? ["TOOL"] : [])];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (row: string[]) => row.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
  return [c.bold(fmt(head)), ...rows.map(fmt)].join("\n");
}

/** Clashing routes, and settings in src/app.ts the listed paths leave out. */
export function routeWarnings(routes: Route[], srcDir: string): string[] {
  const clashes = new Map<string, string[]>();
  for (const r of routes.filter((x) => x.duplicate)) {
    const key = `${r.method} ${r.path}${r.version ? ` (version ${r.version})` : ""}`;
    clashes.set(key, [...(clashes.get(key) ?? []), `${r.controller}.${r.handler} (${r.file})`]);
  }
  return [
    ...[...clashes].map(([key, handlers]) => `${key} is declared ${handlers.length} times: ${handlers.join(", ")}`),
    ...appRouting(srcDir).unread.map(
      (call) => `${call} in src/app.ts isn't given literal values, so the paths above leave it out.`,
    ),
  ];
}

export function routeList(opts: RouteListOptions = {}): Route[] {
  const root = requireProjectRoot(opts.cwd ?? process.cwd());
  const routes = (opts.static ? staticRoutes(root) : runtimeRoutes(root)).sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
  );
  console.log(opts.json ? JSON.stringify(routes, null, 2) : formatRoutes(routes));
  if (!opts.json) for (const warning of routeWarnings(routes, projectLayout(root).srcDir)) log.warn(warning);
  return routes;
}
