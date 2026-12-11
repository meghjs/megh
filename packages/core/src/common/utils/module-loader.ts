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
  const esm = isEsmFile(resolved);
  const tsRuntime = isTypeScriptRuntime();
  const isTsFile = /\.[cm]?tsx?$/i.test(resolved);

  // For compiled ESM files, go straight to native `import()` so top-level await
  // works and the module shares the ESM module graph with the rest of the app.
  if (esm && (!tsRuntime || !isTsFile)) {
    return await dynamicImport(pathToFileURL(resolved).href);
  }

  try {
    return require(resolved) as Record<string, unknown>;
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code;
    const isEsmRequireError =
      code === "ERR_REQUIRE_ESM" || code === "ERR_REQUIRE_ASYNC_MODULE";
    if (!isEsmRequireError && !esm && !tsRuntime) throw err;
    try {
      return await dynamicImport(pathToFileURL(resolved).href);
    } catch (importErr) {
      if (isEsmRequireError) throw importErr;
      throw err;
    }
  }
}
