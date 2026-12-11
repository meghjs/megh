import fs from "fs";
import path from "path";
import { SystemUseError } from "../common/exceptions/system-exception";
import { assertPlugin, type MeghPlugin } from "./plugin";

/**
 * Find the plugins among the app's installed dependencies.
 *
 * A package is a plugin when its package.json has
 * `"megh": { "plugin": "./dist/plugin.js" }`. The entry's default export
 * (or `plugin` export, or the module itself) must be an `MeghPlugin`.
 * Dependencies listed in the app's package.json but not installed, such as
 * dev dependencies in a production install, are skipped.
 */
export function discoverPlugins(root: string = process.cwd()): MeghPlugin[] {
  const appPkg = readJson(path.join(root, "package.json"));
  if (!appPkg) return [];

  const names = Object.keys({
    ...appPkg.dependencies,
    ...appPkg.devDependencies,
  }).sort();
  const plugins: MeghPlugin[] = [];
  for (const name of names) {
    const dir = findPackageDir(name, root);
    if (!dir) continue;
    const entry = readJson(path.join(dir, "package.json"))?.megh?.plugin;
    if (typeof entry !== "string") continue;

    const mod = loadPluginEntry(path.join(dir, entry), `${name} (${entry})`);
    const plugin = mod?.default ?? mod?.plugin ?? mod;
    assertPlugin(plugin, `${name} (${entry})`);
    plugins.push(plugin);
  }
  return plugins;
}

/**
 * Plugins register while the app is constructed, so their entries load with
 * `require()`. That covers CommonJS and, on Node 22.12+, ESM without
 * top-level await.
 */
function loadPluginEntry(file: string, source: string): any {
  try {
    return require(file);
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code;
    if (code !== "ERR_REQUIRE_ASYNC_MODULE" && code !== "ERR_REQUIRE_ESM") {
      throw err;
    }
    const why =
      code === "ERR_REQUIRE_ASYNC_MODULE"
        ? "uses top-level await"
        : "is an ES module, which this Node version can't load synchronously (use Node 22.12 or later)";
    throw new SystemUseError(
      `${source} ${why}. Plugin entries load while the app is created, so they must load synchronously. ` +
        "Remove the top-level await from the entry, or import the plugin yourself and pass it in: " +
        "Megh.createApplication({ plugins: [(await import('<package>')).default] }).",
    );
  }
}

/** Look for `node_modules/<name>` from `from` up to the filesystem root, as Node does. */
function findPackageDir(name: string, from: string): string | null {
  let dir = from;
  for (;;) {
    const candidate = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(candidate, "package.json"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
