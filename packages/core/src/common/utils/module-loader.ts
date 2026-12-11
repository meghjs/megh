import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { isTypeScriptRuntime } from "./path-utils";

// Real dynamic import: TypeScript compiles `import()` to `require()` in
// CommonJS output, which cannot load `.mjs` URLs or ESM with top-level await.
const nativeImport = new Function("url", "return import(url)") as (
  url: string,
) => Promise<Record<string, unknown>>;

async function dynamicImport(url: string): Promise<Record<string, unknown>> {
  try {
    return await nativeImport(url);
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code;
    // Vitest runs modules in a vm context where `new Function("return import(...)")`
    // lacks a host callback, while Vite's transformed `import()` works natively.
    if (
      code === "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING" ||
      code === "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG"
    ) {
      return (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
    }
    throw err;
  }
}

/**
 * True when Node treats `file` as an ES module: `.mjs`/`.mts` always,
 * `.cjs`/`.cts` never, and otherwise when the nearest `package.json` sets
 * `"type": "module"`.
 */
export function isEsmFile(file: string): boolean {
  const lower = file.toLowerCase();
  if (lower.endsWith(".mjs") || lower.endsWith(".mts")) return true;
  if (lower.endsWith(".cjs") || lower.endsWith(".cts")) return false;
  let dir = path.dirname(path.resolve(file));
  for (;;) {
    const pkgFile = path.join(dir, "package.json");
    if (fs.existsSync(pkgFile)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
        return pkg?.type === "module";
      } catch {
        return false;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

/**
 * Load a user module (controller, task, feature, migration, seeder) whether it
 * is CommonJS or ESM (including top-level `await`), or `.ts` under a loader.
 */
export async function loadUserModule(
  file: string,
): Promise<Record<string, unknown>> {
  const resolved = path.resolve(file);
  const url = pathToFileURL(resolved).href;

  // ESM: native `import()` first, so the module joins the app's ESM graph and
  // top-level await works. Under tsx, `require()` would compile a second,
  // CommonJS copy of the file and of everything it imports.
  if (isEsmFile(resolved)) {
    try {
      return await dynamicImport(url);
    } catch (err: unknown) {
      // A require-only TypeScript runtime (ts-node's CommonJS hook) can't
      // `import()` a `.ts` file; its `require()` can.
      if (
        errorCode(err) === "ERR_UNKNOWN_FILE_EXTENSION" &&
        isTypeScriptRuntime() &&
        /\.[cm]?tsx?$/i.test(resolved)
      ) {
        return require(resolved) as Record<string, unknown>;
      }
      throw err;
    }
  }

  try {
    return require(resolved) as Record<string, unknown>;
  } catch (err: unknown) {
    // Fall back only when `require()` couldn't load the file at all, before
    // any of it ran. An error the module threw itself is rethrown, rather
    // than running the module a second time.
    const code = errorCode(err);
    const cannotRequire =
      (code !== undefined && REQUIRE_ESM_ERRORS.has(code)) ||
      (code !== undefined &&
        TS_LOADER_ERRORS.has(code) &&
        isTypeScriptRuntime() &&
        /\.[cm]?tsx?$/i.test(resolved));
    if (!cannotRequire) throw err;
    return await dynamicImport(url);
  }
}

/** `require()` found an ES module it can't load synchronously. */
const REQUIRE_ESM_ERRORS = new Set([
  "ERR_REQUIRE_ESM",
  "ERR_REQUIRE_ASYNC_MODULE",
]);

/**
 * Node's own TypeScript support (or no `.ts` hook) couldn't load a `.ts`
 * file that the active runtime's `import()` can, e.g. decorators or path
 * imports Node's type stripping rejects. All happen before the module runs:
 * the module-not-found and URL-scheme errors come from resolving its static
 * imports (`ERR_UNSUPPORTED_ESM_URL_SCHEME` is how Windows reports what
 * Linux reports as `ERR_MODULE_NOT_FOUND`).
 */
const TS_LOADER_ERRORS = new Set([
  "ERR_UNKNOWN_FILE_EXTENSION",
  "ERR_MODULE_NOT_FOUND",
  "ERR_UNSUPPORTED_ESM_URL_SCHEME",
  "ERR_INVALID_TYPESCRIPT_SYNTAX",
  "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX",
  "ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING",
]);

function errorCode(err: unknown): string | undefined {
  return (err as { code?: string } | null)?.code;
}
