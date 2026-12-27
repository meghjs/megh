/**
 * `make:feature` and the `--feature` option of the other generators.
 *
 * A feature lives in src/features/<name>/: <name>.feature.ts makes it with
 * `Megh.createFeature()`, and its controllers, services, tasks... sit next to
 * it, without type folders: the .controller.ts / .service.ts suffix says what
 * each file is.
 */
import fs from "fs";
import path from "path";
import { CliError } from "../errors";
import { log } from "../utils/log";
import { resolveName, type ResolvedName } from "../utils/names";
import { requireProjectRoot, writeFileSafe } from "../utils/project";
import { isEsmProject } from "../utils/module-format";
import { trackWrite } from "../utils/changes";
import { renderStub } from "../utils/stubs";
import { renderSpec, specFileFor, writeSpec } from "./specs";

export type MakeFeatureOptions = {
  cwd?: string;
  force?: boolean;
  /** Don't write the feature's tests. */
  notest?: boolean;
  /** Don't add the feature to src/app.ts. */
  register?: boolean;
};

/** A feature's folder, file and variable name. */
export type FeatureRef = {
  /** kebab-case name, also the folder and the name passed to createFeature(). */
  name: string;
  dir: string;
  file: string;
  /** The variable the feature file exports, e.g. `billingFeature`. */
  varName: string;
};

/** The paths and names for feature `name` (which need not exist yet). */
export function featureRef(projectRoot: string, name: string): FeatureRef {
  const n = resolveName(name, "Feature");
  if (n.dirs.length) {
    throw new CliError(`Invalid feature name "${name}": features live directly in src/features/, so drop the folders.`);
  }
  const dir = path.join(projectRoot, "src", "features", n.fileBase);
  return {
    name: n.fileBase,
    dir,
    file: path.join(dir, `${n.fileBase}.feature.ts`),
    varName: `${n.varName}Feature`,
  };
}

/** An existing feature, or a CliError that says how to create it. */
export function requireFeature(projectRoot: string, name: string): FeatureRef {
  const ref = featureRef(projectRoot, name);
  if (!fs.existsSync(ref.file)) {
    throw new CliError(
      `Feature "${ref.name}" not found: ${rel(projectRoot, ref.file)} does not exist. ` +
        `Create it with \`megh make:feature ${ref.name}\`.`,
    );
  }
  return ref;
}

/**
 * Put a generated file in a feature: `make:controller invoice --feature billing`
 * writes src/features/billing/invoice.controller.ts.
 */
export function inFeature(projectRoot: string, n: ResolvedName, feature: string | undefined): ResolvedName {
  if (!feature) return n;
  const ref = requireFeature(projectRoot, feature);
  return { ...n, parent: ["features", ref.name], flat: true };
}

/**
 * src/features/<name>/: the feature file, a controller served at the
 * feature's prefix, and a test that starts the feature on its own. The
 * feature is added to src/app.ts unless `register: false`.
 */
export function makeFeature(name: string, opts: MakeFeatureOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const ref = featureRef(projectRoot, name);
  if (fs.existsSync(ref.file) && !opts.force) {
    throw new CliError(`${rel(projectRoot, ref.file)} already exists. Use -f or --force to overwrite it.`);
  }
  const n = resolveName(ref.name, "Controller");
  const controllerFile = path.join(ref.dir, `${ref.name}.controller.ts`);
  const vars = {
    name: ref.name,
    route: ref.name,
    fileBase: ref.name,
    varName: ref.varName,
    ControllerClass: n.className,
  };

  write(projectRoot, ref.file, renderStub("features/feature.stub", vars), opts.force, "Feature");
  if (fs.existsSync(controllerFile) && !opts.force) {
    log.info(`  Controller exists, keeping: ${rel(projectRoot, controllerFile)}`);
  } else {
    // Served at the feature's prefix: @Controller('/') under usePrefix('/billing').
    const controller = renderStub("controllers/basic-controller.stub", { ClassName: n.className, route: "" });
    write(projectRoot, controllerFile, controller, opts.force, "Controller");
  }
  if (!opts.notest) {
    writeSpec(specFileFor(ref.file), renderStub("features/feature.spec.stub", vars), opts.force, projectRoot);
    writeSpec(
      specFileFor(controllerFile),
      renderSpec("basic-controller", controllerFile, { ClassName: n.className, route: "" }),
      opts.force,
      projectRoot,
    );
  }
  if (opts.register !== false) registerFeatureInApp(projectRoot, ref);
  return ref.file;
}

// ── Registering ──────────────────────────────────────────────────────────────

/**
 * Add `className` (exported from `file`) to the feature's `method([...])`
 * list, e.g. `useControllers`, importing it in the feature file. A feature
 * file without that call gets one before `export default`.
 */
export function registerInFeature(
  projectRoot: string,
  ref: FeatureRef,
  method: "useControllers" | "useScheduler" | "useWorkers",
  className: string,
  file: string,
) {
  let source = readLf(ref.file);
  if (new RegExp(`\\b${className}\\b`).test(source)) return;
  const hint = () => log.info(`  Add it to ${rel(projectRoot, ref.file)}: ${ref.varName}.${method}([${className}])`);

  const list = new RegExp(`\\.${method}\\s*\\(\\s*\\[([^\\]]*)\\]`);
  const m = list.exec(source);
  if (m) {
    const items = m[1].replace(/,\s*$/, "").trimEnd();
    const updated = items.trim() ? `${items}, ${className}` : className;
    source = source.slice(0, m.index) + m[0].replace(`[${m[1]}]`, `[${updated}]`) + source.slice(m.index + m[0].length);
  } else {
    const variable = exportedName(source);
    const at = source.search(/^export default /m);
    if (!variable || at === -1) return hint();
    source = `${source.slice(0, at)}${variable}.${method}([${className}]);\n\n${source.slice(at)}`;
  }
  source = addImport(source, `import { ${className} } from ${quoted(source, importPath(ref.file, file, isEsmProject(projectRoot)))};`);
  update(projectRoot, ref.file, source);
}

/**
 * Add a controller to the `app.useControllers([...])` list in src/app.ts.
 * Nothing changes when the app scans for controllers; when the list can't be
 * found, the line to add is printed.
 */
export function registerControllerInApp(projectRoot: string, className: string, file: string) {
  const appFile = path.join(projectRoot, "src", "app.ts");
  const hint = () => log.info(`  Register it in your app: app.useControllers([..., ${className}])`);
  if (!fs.existsSync(appFile)) return hint();
  let source = readLf(appFile);
  if (/\.useControllers\s*\(\s*\{[^}]*auto\s*:\s*true/.test(source)) {
    log.info("  src/app.ts finds it with useControllers({ auto: true }).");
    return;
  }
  const from = importPath(appFile, file, isEsmProject(projectRoot));
  const list = /\.useControllers\s*\(\s*\[([^\]]*)\]/.exec(source);
  const named = new RegExp(`\\b${className}\\b`);
  const imported = source.includes(`"${from}"`) || source.includes(`'${from}'`);
  if (imported && list && named.test(list[1])) return;
  // No list to add to, or the name already means something else there
  // (UserController and admin/UserController).
  if (!list || named.test(source)) return hint();

  const items = list[1].replace(/,\s*$/, "").trimEnd();
  const updated = items.trim() ? `${items}, ${className}` : className;
  source =
    source.slice(0, list.index) + list[0].replace(`[${list[1]}]`, () => `[${updated}]`) + source.slice(list.index + list[0].length);
  source = addImport(source, `import { ${className} } from ${quoted(source, from)};`);
  update(projectRoot, appFile, source);
}

/**
 * Add the feature to src/app.ts: to an `app.useFeatures([...])` list, or a
 * new call before `app.useControllers(`, the first `app.map…` route or
 * `export default app`. Nothing changes when the app already scans for
 * features with `useFeatures({ auto: true })`.
 */
export function registerFeatureInApp(projectRoot: string, ref: FeatureRef) {
  const appFile = path.join(projectRoot, "src", "app.ts");
  const call = `app.useFeatures([${ref.varName}])`;
  if (!fs.existsSync(appFile)) {
    log.info(`  Add it to your app: ${call}`);
    return;
  }
  let source = readLf(appFile);
  if (/\.useFeatures\s*\(\s*\{[^}]*auto\s*:\s*true/.test(source)) {
    log.info("  src/app.ts finds it with useFeatures({ auto: true }).");
    return;
  }
  if (new RegExp(`\\b${ref.varName}\\b`).test(source)) return;

  const list = /\.useFeatures\s*\(\s*\[([^\]]*)\]/.exec(source);
  if (list) {
    const items = list[1].replace(/,\s*$/, "").trimEnd();
    const updated = items.trim() ? `${items}, ${ref.varName}` : ref.varName;
    source =
      source.slice(0, list.index) + list[0].replace(`[${list[1]}]`, `[${updated}]`) + source.slice(list.index + list[0].length);
  } else {
    const anchor = /^(app\.useControllers\(|app\.map[A-Z]\w*\(|export default app)/m.exec(source);
    if (!anchor) {
      log.info(`  Could not place it in src/app.ts. Add it yourself: ${call}`);
      return;
    }
    source = `${source.slice(0, anchor.index)}${call};\n\n${source.slice(anchor.index)}`;
  }
  source = addImport(source, `import ${ref.varName} from ${quoted(source, importPath(appFile, ref.file, isEsmProject(projectRoot)))};`);
  update(projectRoot, appFile, source);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The variable `export default x;` exports. */
function exportedName(source: string): string | undefined {
  return /^export default (\w+)\s*;?\s*$/m.exec(source)?.[1];
}

/** Insert `line` after the last import (or at the top). */
function addImport(source: string, line: string): string {
  if (source.includes(line)) return source;
  const imports = [...source.matchAll(/^import [^\n]*;[ \t]*\n/gm)];
  const at = imports.length ? imports[imports.length - 1].index! + imports[imports.length - 1][0].length : 0;
  return source.slice(0, at) + line + "\n" + source.slice(at);
}

/** `spec` quoted the way the file's imports are: single quotes unless it uses double. */
function quoted(source: string, spec: string): string {
  const q = /from\s+"/.test(source) && !/from\s+'/.test(source) ? '"' : "'";
  return `${q}${spec}${q}`;
}

function importPath(fromFile: string, toFile: string, esm = false): string {
  let p = path.relative(path.dirname(fromFile), toFile).replace(/\.ts$/, "").split(path.sep).join("/");
  if (!p.startsWith(".")) p = "./" + p;
  return esm ? `${p}.js` : p;
}

function rel(projectRoot: string, file: string) {
  return path.relative(projectRoot, file).split(path.sep).join("/");
}

function write(projectRoot: string, file: string, content: string, force: boolean | undefined, label: string) {
  writeFileSafe(file, content, force);
  log.success(`${label} created: ${rel(projectRoot, file)}`);
}

/** A file's text with LF line endings; `update` puts CRLF back if it had them. */
function readLf(file: string): string {
  return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

function update(projectRoot: string, file: string, source: string) {
  const crlf = fs.readFileSync(file, "utf8").includes("\r\n");
  trackWrite(file);
  fs.writeFileSync(file, crlf ? source.replace(/\n/g, "\r\n") : source, "utf8");
  log.success(`Updated: ${rel(projectRoot, file)}`);
}
