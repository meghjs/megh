/**
 * `megh worker:run [workers...]`: run queue workers in a process of their
 * own, without the HTTP server. Loads the app (src/app.ts by default) and
 * calls `app.runWorkers()`, which runs the app's startup up to its `onInit`
 * hooks (database, config) and starts the workers.
 */
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { SwcCompiler } from "../compiler";
import { CliError } from "../errors";
import { meghDir, projectLayout } from "../utils/entry";
import { loadModuleWorkerSnippet, projectModuleFormat } from "../utils/module-format";
import { log } from "../utils/log";
import { requireProjectRoot } from "../utils/project";

export type WorkerRunOptions = {
  cwd?: string;
  /** Run the output of `megh build` instead of compiling src/. */
  build?: boolean;
  /** The module that exports the app, relative to src/ (default `app`). */
  app?: string;
};

/** Files whose classes can be named on the command line. */
const WORKER_FILES = [".worker.ts", ".queue.ts"];

function filesIn(dir: string, suffixes: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && suffixes.some((s) => e.name.endsWith(s)))
    .map((e) => path.join((e as any).parentPath ?? (e as any).path, e.name))
    .sort();
}

/**
 * Runs in the child process. Loads the worker and queue files first, so a
 * name can find a class the app doesn't register, then the app, and starts
 * the workers. The process stays up until SIGTERM or SIGINT.
 */
const buildRunner = (isEsm: boolean) => `
${loadModuleWorkerSnippet(isEsm)}
(async () => {
const [appFile, filesJson, namesJson] = process.argv.slice(-3);
const fail = (message) => { console.error("[megh worker:run] " + message); process.exit(1); };
const classes = [];
for (const file of JSON.parse(filesJson)) {
  let mod;
  try { mod = await __meghLoadModule(file); } catch (e) { fail("Could not load " + file + ": " + (e && e.message || e)); }
  for (const [name, value] of Object.entries(mod)) {
    if (typeof value !== "function") continue;
    const worker = value[Symbol.for("megh:worker:config")];
    const queue = value[Symbol.for("megh:queue:config")];
    if (worker || queue) classes.push({ cls: value, names: [name, value.name, (worker || {}).queue, (queue || {}).name] });
  }
}
let mod;
try { mod = await __meghLoadModule(appFile); } catch (e) { fail("Could not load the app: " + (e && e.stack || e)); }
const app = mod && (mod.default || mod.app);
if (!app || typeof app.runWorkers !== "function") {
  fail("The app module must export the app (export default app), from Megh.createApplication(). " +
    "Is @meghjs/core up to date?");
}
const selection = JSON.parse(namesJson).map((wanted) => {
  const found = classes.filter((c) => c.names.includes(wanted)).map((c) => c.cls);
  return found.length ? found : [wanted];
}).flat();
// Keep the process up even when no connection does (e.g. the memory transport).
const keepAlive = setInterval(() => {}, 1 << 30);
app.runWorkers(selection.length ? [...new Set(selection)] : undefined).catch((e) => {
  clearInterval(keepAlive);
  fail(e && e.message || String(e));
});
})().catch((e) => { console.error("[megh worker:run] " + (e && e.stack || e)); process.exit(1); });
`;

export async function workerRun(workers: string[], opts: WorkerRunOptions = {}): Promise<number> {
  const root = requireProjectRoot(opts.cwd ?? process.cwd());
  const layout = projectLayout(root, !!opts.build);
  const format = projectModuleFormat(root);
  const appName = (opts.app ?? "app").replace(/\.[cm]?[jt]s$/, "");
  const env: NodeJS.ProcessEnv = { ...process.env };

  let appFile: string;
  let workerFiles: string[];
  if (opts.build) {
    appFile = path.join(layout.outDir, `${appName}.js`);
    if (!fs.existsSync(appFile)) {
      throw new CliError(`${path.relative(root, appFile)} not found. Run \`megh build\` first, or pass --app.`);
    }
    workerFiles = filesIn(layout.outDir, [".worker.js", ".queue.js"]);
    env.NODE_ENV ??= "production";
  } else {
    const source = path.join(layout.srcDir, `${appName}.ts`);
    if (!fs.existsSync(source)) {
      throw new CliError(`${path.relative(root, source)} not found. Pass --app with the module that exports the app.`);
    }
    const outDir = path.join(meghDir(root), "worker");
    fs.rmSync(outDir, { recursive: true, force: true });
    const compiler = new SwcCompiler(layout.srcDir, outDir, layout.compilerOptions, format);
    const failures = compiler.compileAll();
    if (failures.size) {
      const list = [...failures].map(([f, e]) => `${path.relative(root, f)}: ${e.split("\n")[0]}`).join("\n  ");
      throw new CliError(`Compilation failed:\n  ${list}`);
    }
    appFile = compiler.outFileFor(source);
    workerFiles = filesIn(layout.srcDir, WORKER_FILES).map((f) => compiler.outFileFor(f));
    // Auto-scans (useFeatures({ auto: true }), ...) read the compiled folder, as under megh serve.
    env.MEGH_BUILD_DIR = outDir;
    env.NODE_ENV ??= "development";
  }

  log.info(
    `Running ${workers.length ? workers.join(", ") : "the app's workers"} from ${path.relative(root, appFile)} ` +
      `(NODE_ENV=${env.NODE_ENV}). Ctrl+C stops.`,
  );
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--enable-source-maps", "-e", buildRunner(format === "esm"), appFile, JSON.stringify(workerFiles), JSON.stringify(workers)],
      { cwd: root, env, stdio: "inherit" },
    );
    const forward = (signal: NodeJS.Signals) => () => child.kill(signal);
    const onInt = forward("SIGINT");
    const onTerm = forward("SIGTERM");
    process.on("SIGINT", onInt);
    process.on("SIGTERM", onTerm);
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      process.off("SIGINT", onInt);
      process.off("SIGTERM", onTerm);
      resolve(code ?? (signal === "SIGINT" || signal === "SIGTERM" ? 0 : 1));
    });
  });
}
