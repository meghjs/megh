import fs from "fs";
import path from "path";
import { adaptOrmImports } from "./orm-imports";
import { withQuotes } from "./quotes";

export const MODULE_FORMATS = ["commonjs", "esm"] as const;
export type ModuleFormat = (typeof MODULE_FORMATS)[number];
export const DEFAULT_MODULE_FORMAT: ModuleFormat = "commonjs";

const NODE_TS_MODULES = new Set(["node16", "node18", "node20", "nodenext"]);
const ESM_ONLY_TS_MODULES = new Set(["es6", "es2015", "es2020", "es2022", "es2024", "esnext", "preserve"]);

/**
 * Normalize a CLI `--module` value (`esm`, `commonjs`, `cjs`). Returns `null`
 * when unrecognized.
 */
export function normalizeModuleFormat(value: string): ModuleFormat | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "esm" || normalized === "module") return "esm";
  if (normalized === "commonjs" || normalized === "cjs") return "commonjs";
  return null;
}

/**
 * Read the project's runtime module format from its `package.json`:
 * `"esm"` when `"type": "module"`, otherwise `"commonjs"`.
 */
export function projectModuleFormat(root: string): ModuleFormat {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return pkg?.type === "module" ? "esm" : "commonjs";
  } catch {
    return "commonjs";
  }
}

export function isEsmProject(root: string): boolean {
  return projectModuleFormat(root) === "esm";
}

/**
 * Detect conflicting `package.json` `"type"` and `tsconfig.json` `"module"`
 * settings for `megh doctor`.
 */
export function moduleConfigMismatch(
  root: string,
  compilerOptions?: Record<string, any>,
): { status: "fail" | "warn"; detail: string } | null {
  const format = projectModuleFormat(root);
  const rawModule = typeof compilerOptions?.module === "string" ? compilerOptions.module : undefined;
  const mod = rawModule?.toLowerCase();
  if (format === "esm" && !mod) {
    return {
      status: "warn",
      detail:
        'package.json sets "type": "module", but tsconfig.json sets no "module" ' +
        '(set "module": "nodenext" and "moduleResolution": "nodenext")',
    };
  }
  if (!mod) return null;
  if (format === "esm" && mod === "commonjs") {
    return {
      status: "fail",
      detail:
        'package.json sets "type": "module", but tsconfig.json sets "module": "commonjs" ' +
        '(set "module": "nodenext" and "moduleResolution": "nodenext")',
    };
  }
  if (format === "esm") {
    // node16/nodenext make TypeScript require `.js` on relative imports, as
    // Node's ESM loader does. Other settings ("bundler") typecheck `./x`,
    // which then fails at runtime with ERR_MODULE_NOT_FOUND.
    const rawResolution =
      typeof compilerOptions?.moduleResolution === "string" ? compilerOptions.moduleResolution : undefined;
    const resolution = rawResolution?.toLowerCase() ?? (NODE_TS_MODULES.has(mod) ? mod : undefined);
    if (!resolution || !NODE_TS_MODULES.has(resolution)) {
      const current = rawResolution ? `"moduleResolution": "${rawResolution}"` : `"module": "${rawModule}"`;
      return {
        status: "warn",
        detail:
          `package.json sets "type": "module", but tsconfig.json uses ${current}, which lets relative imports ` +
          'skip the ".js" extension that Node needs (set "module": "nodenext" and "moduleResolution": "nodenext")',
      };
    }
  }
  if (format === "commonjs" && ESM_ONLY_TS_MODULES.has(mod)) {
    return {
      status: "warn",
      detail:
        `tsconfig.json sets "module": "${rawModule}", but package.json has no "type": "module" ` +
        '(add "type": "module" to package.json, or set "module": "nodenext" for CommonJS)',
    };
  }
  return null;
}

const HAS_KNOWN_EXTENSION =
  /\.(?:[cm]?js|[cm]?ts|[jt]sx|json|css|scss|sass|less|vue|svelte|svg|png|jpe?g|webp|gif|wasm|node)$/i;

function appendJs(specifier: string): string {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return specifier;
  if (specifier.endsWith("/") || HAS_KNOWN_EXTENSION.test(specifier)) return specifier;
  return `${specifier}.js`;
}

/**
 * Append `.js` to extensionless relative import/export specifiers in TypeScript
 * source so it compiles and runs under `"type": "module"` + `"module": "nodenext"`.
 */
export function withJsExtensions(source: string): string {
  let out = source.replace(
    /(^[ \t]*(?:\/\/[ \t]*)?(?:import|export)\b[^;'"]*?\bfrom[ \t]*)(["'])(\.\.?\/[^"'\r\n]+)\2/gm,
    (_, prefix: string, quote: string, spec: string) => `${prefix}${quote}${appendJs(spec)}${quote}`,
  );
  out = out.replace(
    /(^[ \t]*(?:\/\/[ \t]*)?import[ \t]+)(["'])(\.\.?\/[^"'\r\n]+)\2/gm,
    (_, prefix: string, quote: string, spec: string) => `${prefix}${quote}${appendJs(spec)}${quote}`,
  );
  out = out.replace(
    /(\bimport[ \t]*\([ \t]*)(["'])(\.\.?\/[^"'\r\n]+)\2/g,
    (_, prefix: string, quote: string, spec: string) => `${prefix}${quote}${appendJs(spec)}${quote}`,
  );
  return out;
}

/**
 * Format generated TypeScript content: single quotes (unless `keepQuotes`, for
 * a file the project already had), and the project's module format. In ESM projects, backend `.ts` files get `.js` extensions on relative imports.
 * Frontend files (bundled by Vite) and `.d.ts` files are left untouched.
 */
export function formatGeneratedTs(file: string, content: string, projectRoot?: string, esm?: boolean, keepQuotes = false): string {
  if (!/\.ts$/i.test(file) || /\.d\.ts$/i.test(file)) return content;
  content = adaptOrmImports(content, projectRoot);
  if (!keepQuotes) content = withQuotes(content, "'");
  const isEsm = esm ?? (projectRoot ? isEsmProject(projectRoot) : false);
  if (!isEsm) return content;
  if (projectRoot) {
    const rel = path.relative(projectRoot, path.resolve(file)).split(path.sep).join("/");
    if (rel.startsWith("frontend/") || /^vite\.config\./.test(rel)) return content;
  }
  return withJsExtensions(content);
}

/**
 * Helper snippet injected into CLI child-process Node `-e` workers so they can
 * load both CommonJS and ESM compiled files (including ESM with top-level await).
 */
export function loadModuleWorkerSnippet(isEsm: boolean): string {
  return `
const { pathToFileURL: __meghPathToFileURL } = require("url");
const __meghIsEsm = ${JSON.stringify(isEsm)};
const __meghLoadModule = async (file) => {
  if (file.endsWith(".mjs") || __meghIsEsm) {
    return await import(__meghPathToFileURL(file).href);
  }
  try {
    return require(file);
  } catch (err) {
    if (err && (err.code === "ERR_REQUIRE_ESM" || err.code === "ERR_REQUIRE_ASYNC_MODULE")) {
      return await import(__meghPathToFileURL(file).href);
    }
    throw err;
  }
};
`;
}
