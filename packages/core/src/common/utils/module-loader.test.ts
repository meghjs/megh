import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isEsmFile, loadUserModule } from "./module-loader";
import { scanModules } from "../../core/discovery";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-modload-"));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const write = (rel: string, content: string) => {
  const full = path.join(tmp, ...rel.split("/"));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  return full;
};

describe("isEsmFile", () => {
  it("detects explicit .mjs/.mts and .cjs/.cts regardless of package.json", () => {
    write("cjs/package.json", JSON.stringify({ name: "cjs-pkg" }));
    write(
      "esm/package.json",
      JSON.stringify({ name: "esm-pkg", type: "module" }),
    );

    expect(isEsmFile(write("cjs/a.mjs", ""))).toBe(true);
    expect(isEsmFile(write("cjs/a.mts", ""))).toBe(true);
    expect(isEsmFile(write("esm/a.cjs", ""))).toBe(false);
    expect(isEsmFile(write("esm/a.cts", ""))).toBe(false);
  });

  it("walks up to the nearest package.json for .js files", () => {
    write(
      "esm/package.json",
      JSON.stringify({ name: "esm-pkg", type: "module" }),
    );
    write(
      "esm/nested/sub/package.json",
      JSON.stringify({ name: "cjs-sub", type: "commonjs" }),
    );
    write("cjs/package.json", JSON.stringify({ name: "cjs-pkg" }));

    expect(isEsmFile(write("esm/deep/file.js", ""))).toBe(true);
    expect(isEsmFile(write("esm/nested/sub/file.js", ""))).toBe(false);
    expect(isEsmFile(write("cjs/deep/file.js", ""))).toBe(false);
  });
});

describe("loadUserModule", () => {
  it("loads CommonJS .js and .cjs modules", async () => {
    write("cjs/package.json", JSON.stringify({ name: "cjs-app" }));
    const a = write("cjs/a.js", "exports.value = 'cjs-js';\n");
    const b = write("cjs/b.cjs", "module.exports = { value: 'cjs-cjs' };\n");

    expect((await loadUserModule(a)).value).toBe("cjs-js");
    expect((await loadUserModule(b)).value).toBe("cjs-cjs");
  });

  it("loads ESM .js and .mjs modules, including top-level await and relative imports", async () => {
    write(
      "esm/package.json",
      JSON.stringify({ name: "esm-app", type: "module" }),
    );
    write("esm/dep.js", "export const greeting = 'hello-esm';\n");
    const mod = write(
      "esm/entry.js",
      "import { greeting } from './dep.js';\nconst suffix = await Promise.resolve('async');\nexport const value = `${greeting}:${suffix}`;\n",
    );
    const mjs = write(
      "esm/other.mjs",
      "const n = await Promise.resolve(42);\nexport default n;\n",
    );

    expect((await loadUserModule(mod)).value).toBe("hello-esm:async");
    expect((await loadUserModule(mjs)).default).toBe(42);
  });
});

describe("loadUserModule failures and TypeScript runtimes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete (globalThis as any).__meghBoomRuns;
  });

  it("rethrows a CommonJS module's own error under a TypeScript runtime without running it twice", async () => {
    vi.stubEnv("TS_NODE_PROJECT", "tsconfig.json");
    write("cjs/package.json", JSON.stringify({ name: "cjs-app" }));
    const boom = write(
      "cjs/boom.js",
      "globalThis.__meghBoomRuns = (globalThis.__meghBoomRuns ?? 0) + 1;\nthrow new Error('db config missing');\n",
    );

    await expect(loadUserModule(boom)).rejects.toThrow("db config missing");
    expect((globalThis as any).__meghBoomRuns).toBe(1);
  });

  const tsxCli =
    process.env.MEGH_TEST_TSX ??
    (() => {
      try {
        return require.resolve("tsx/cli");
      } catch {
        return undefined;
      }
    })();

  it.skipIf(!tsxCli)(
    "loads an ESM .ts module under the tsx CLI without a second copy of its imports",
    () => {
      write(
        "tsx-app/package.json",
        JSON.stringify({ name: "tsx-app", type: "module" }),
      );
      write(
        "tsx-app/src/svc.ts",
        "export const svcId: number = Math.random();\n(globalThis as any).svcLoads = ((globalThis as any).svcLoads ?? 0) + 1;\n",
      );
      write(
        "tsx-app/src/controller.ts",
        "import { svcId } from './svc.js';\nexport const seenSvcId: number = svcId;\n",
      );
      const loader = pathToFileURL(
        path.join(__dirname, "module-loader.ts"),
      ).href;
      const controller = path.join(tmp, "tsx-app", "src", "controller.ts");
      const serve = write(
        "tsx-app/src/serve.ts",
        "import { svcId } from './svc.js';\n" +
          `import { loadUserModule } from ${JSON.stringify(loader)};\n` +
          `const mod: any = await loadUserModule(${JSON.stringify(controller)});\n` +
          "console.log(JSON.stringify({ same: mod.seenSvcId === svcId, loads: (globalThis as any).svcLoads }));\n",
      );

      const run = spawnSync(process.execPath, [tsxCli!, serve], {
        cwd: path.join(tmp, "tsx-app"),
        encoding: "utf8",
      });
      expect(run.stderr).toBe("");
      expect(JSON.parse(run.stdout.trim().split("\n").pop()!)).toEqual({
        same: true,
        loads: 1,
      });
    },
  );
});

describe("scanModules and ESM package exports", () => {
  it("auto-discovers ESM modules (including top-level await and .mjs)", async () => {
    write(
      "esm/package.json",
      JSON.stringify({ name: "esm-app", type: "module" }),
    );
    write(
      "esm/controllers/home.controller.js",
      "const ready = await Promise.resolve(true);\nexport class HomeController { static ready = ready; }\n",
    );
    write(
      "esm/controllers/ping.controller.mjs",
      "export class PingController {}\n",
    );

    const found: string[] = [];
    await scanModules(path.join(tmp, "esm", "controllers"), "controllers", {
      visit: (exports) => {
        for (const item of exports) {
          if (typeof item === "function") found.push(item.name);
        }
      },
    });
    expect(found).toEqual(["HomeController", "PingController"]);
  });

  it("exposes every CommonJS export of built @meghjs/core to native Node ESM", () => {
    const distEntry = path.resolve(__dirname, "../../../dist/index.js");
    if (!fs.existsSync(distEntry)) return;
    const res = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { createRequire } from 'module';
         import { pathToFileURL } from 'url';
         const file = process.argv[1];
         const req = createRequire(import.meta.url);
         const cjs = req(file);
         const esm = await import(pathToFileURL(file).href);
         const missing = Object.keys(cjs).filter((k) => k !== '__esModule' && !(k in esm));
         console.log(JSON.stringify({ count: Object.keys(cjs).length, missing }));`,
        distEntry,
      ],
      { encoding: "utf8" },
    );
    expect(res.status, res.stdout + res.stderr).toBe(0);
    const out = JSON.parse(res.stdout.trim());
    expect(out.count).toBeGreaterThan(100);
    expect(out.missing).toEqual([]);
  });
});
