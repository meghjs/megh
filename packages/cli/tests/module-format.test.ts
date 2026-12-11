import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { createApplication } from "../src/commands/new";
import { runCli } from "../src/program";
import { runChecks } from "../src/commands/doctor";
import { runtimeRoutes } from "../src/commands/route-list";
import { inspectApp } from "../src/commands/app-list";
import { dbSeed, migrate } from "../src/commands/migrate";
import { SwcCompiler } from "../src/compiler";
import { makeController, makeEvent, makeListener, makeModel, makeResource, makeService } from "../src/generators/make";
import { makeFeature } from "../src/generators/feature";
import { scaffoldAuth } from "../src/generators/auth";
import { workerRun } from "../src/commands/worker-run";
import {
  formatGeneratedTs,
  isEsmProject,
  normalizeModuleFormat,
  projectModuleFormat,
  withJsExtensions,
} from "../src/utils/module-format";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const TSC_BIN = path.join(REPO_ROOT, "node_modules", "typescript", "bin", "tsc");

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-esm-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("MEGH_SKIP_GIT", "1");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const read = (...p: string[]) => fs.readFileSync(path.join(tmp, ...p), "utf8");
const write = (rel: string, content: string) => {
  const full = path.join(tmp, ...rel.split("/"));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  return full;
};

describe("module-format utilities", () => {
  it("normalizes esm, commonjs and cjs aliases", () => {
    expect(normalizeModuleFormat("esm")).toBe("esm");
    expect(normalizeModuleFormat("ESM")).toBe("esm");
    expect(normalizeModuleFormat("commonjs")).toBe("commonjs");
    expect(normalizeModuleFormat("cjs")).toBe("commonjs");
    expect(normalizeModuleFormat("CJS")).toBe("commonjs");
    expect(normalizeModuleFormat("amd")).toBeNull();
  });

  it("appends .js to extensionless relative imports without touching packages or existing extensions", () => {
    const input = [
      "import { Megh } from '@meghjs/core';",
      "import app from './app';",
      "import { HomeController } from './controllers/home.controller';",
      "import type {\n  CreateUserDto,\n  UpdateUserDto,\n} from '../dtos/user.dto';",
      "import './setup';",
      "export * from './models/user.model';",
      "import already from './already.js';",
      "import data from './data.json';",
      "const lazy = () => import('./lazy/mod');",
      "// import { AuthController } from './controllers/auth.controller';",
    ].join("\n");

    const out = withJsExtensions(input);
    expect(out).toContain("import { Megh } from '@meghjs/core';");
    expect(out).toContain("import app from './app.js';");
    expect(out).toContain("import { HomeController } from './controllers/home.controller.js';");
    expect(out).toContain("} from '../dtos/user.dto.js';");
    expect(out).toContain("import './setup.js';");
    expect(out).toContain("export * from './models/user.model.js';");
    expect(out).toContain("import already from './already.js';");
    expect(out).toContain("import data from './data.json';");
    expect(out).toContain("const lazy = () => import('./lazy/mod.js');");
    expect(out).toContain("// import { AuthController } from './controllers/auth.controller.js';");
  });

  it("leaves frontend/ and .d.ts files untouched in ESM projects", () => {
    write("package.json", JSON.stringify({ name: "x", type: "module" }));
    const fe = path.join(tmp, "frontend", "app.ts");
    const dts = path.join(tmp, "megh-env.d.ts");
    expect(formatGeneratedTs(fe, "import './css/app.css';\nimport App from './App';", tmp)).toBe(
      "import './css/app.css';\nimport App from './App';",
    );
    expect(formatGeneratedTs(dts, "import './foo';", tmp)).toBe("import './foo';");
  });
});

describe("megh new module choice", () => {
  it("defaults to CommonJS without type: module and keeps relative imports extensionless", async () => {
    const root = await createApplication("cjs-default", { cwd: tmp, yes: true, skipInstall: true });
    const pkg = JSON.parse(read("cjs-default", "package.json"));
    expect(pkg.type).toBeUndefined();
    expect(isEsmProject(root)).toBe(false);
    expect(projectModuleFormat(root)).toBe("commonjs");

    expect(read("cjs-default", "src", "serve.ts")).toContain("import app from './app';");
    expect(read("cjs-default", "src", "app.ts")).toContain("from './controllers/home.controller';");
    expect(read("cjs-default", "src", "controllers", "home.controller.ts")).toContain(
      "from '../services/home.service';",
    );
    expect(read("cjs-default", "AGENTS.md")).not.toContain('ESM project (`"type": "module"`)');

    expect(await runCli(["new", "cjs-alias", "-y", "--skip-install", "--module", "cjs"], { cwd: tmp })).toBe(0);
    expect(JSON.parse(read("cjs-alias", "package.json")).type).toBeUndefined();
  });

  it("scaffolds ESM with --module esm, type: module and .js relative imports", async () => {
    const root = await createApplication("esm-app", { cwd: tmp, yes: true, skipInstall: true, module: "esm" });
    const pkg = JSON.parse(read("esm-app", "package.json"));
    expect(pkg.type).toBe("module");
    expect(isEsmProject(root)).toBe(true);
    expect(projectModuleFormat(root)).toBe("esm");

    expect(read("esm-app", "src", "serve.ts")).toContain("import app from './app.js';");
    expect(read("esm-app", "src", "app.ts")).toContain("from './controllers/home.controller.js'");
    expect(read("esm-app", "src", "app.ts")).toContain("from './config/openapi.config.js'");
    expect(read("esm-app", "src", "controllers", "home.controller.ts")).toContain(
      "from '../services/home.service.js'",
    );
    expect(read("esm-app", "src", "controllers", "home.controller.spec.ts")).toContain(
      "from './home.controller.js'",
    );
    expect(read("esm-app", "AGENTS.md")).toContain('ESM project (`"type": "module"`)');

    expect(await runCli(["new", "esm-cli", "-y", "--skip-install", "--module", "esm"], { cwd: tmp })).toBe(0);
    expect(JSON.parse(read("esm-cli", "package.json")).type).toBe("module");
  });

  it("rejects unknown --module values", async () => {
    await expect(
      createApplication("bad-mod", { cwd: tmp, yes: true, skipInstall: true, module: "umd" }),
    ).rejects.toThrow(/Unknown module system "umd"/);
  });

  it("keeps frontend/ Vite imports untouched in an ESM Inertia project while adding .js in src/", async () => {
    await createApplication("web-esm", { cwd: tmp, yes: true, skipInstall: true, inertia: "vue", module: "esm" });
    expect(JSON.parse(read("web-esm", "package.json")).type).toBe("module");
    expect(read("web-esm", "src", "controllers", "home.controller.ts")).toContain("from '../services/home.service.js'");
    expect(read("web-esm", "frontend", "app.ts")).toContain("import './css/app.css';");
  });
});

describe("generators in ESM projects", () => {
  it("adds .js extensions across make:*, make:feature, make:resource and scaffold:auth", async () => {
    const root = await createApplication("gen-esm", {
      cwd: tmp,
      yes: true,
      skipInstall: true,
      module: "esm",
      features: ["openapi", "orm"],
    });

    // Migration + resource
    write(
      "gen-esm/src/database/migrations/20260101000000_create_posts_table.ts",
      `import { defineMigration } from "@meghjs/core";
export default defineMigration({
  async up(schema) {
    await schema.create("posts", (t) => {
      t.id();
      t.string("title");
    });
  },
  async down(schema) {
    await schema.drop("posts");
  },
});\n`,
    );
    makeResource("post", { cwd: root });
    expect(read("gen-esm", "src", "controllers", "post.controller.ts")).toContain("from '../services/post.service.js'");
    expect(read("gen-esm", "src", "controllers", "post.controller.ts")).toContain("from '../dtos/post.dto.js'");
    expect(read("gen-esm", "src", "controllers", "post.controller.spec.ts")).toContain("from './post.controller.js'");
    expect(read("gen-esm", "src", "services", "post.service.ts")).toContain("from '../models/post.model.js'");
    expect(read("gen-esm", "src", "services", "post.service.spec.ts")).toContain("from './post.service.js'");

    // Event + listener
    makeEvent("OrderPlaced", { cwd: root });
    makeListener("SendReceipt", { cwd: root, event: "OrderPlaced" });
    expect(read("gen-esm", "src", "listeners", "send-receipt.listener.ts")).toContain(
      "from '../events/order-placed.event.js'",
    );

    // Feature + controller registered in feature & app.ts
    makeFeature("billing", { cwd: root });
    makeController("invoice", { cwd: root, feature: "billing" });
    expect(read("gen-esm", "src", "features", "billing", "billing.feature.ts")).toContain(
      "from './billing.controller.js'",
    );
    expect(read("gen-esm", "src", "features", "billing", "billing.feature.ts")).toContain(
      "from './invoice.controller.js'",
    );
    expect(read("gen-esm", "src", "app.ts")).toContain("from './features/billing/billing.feature.js'");

    // Auth scaffolding (and idempotent re-run)
    await scaffoldAuth({ cwd: root, strategy: "jwt", roles: "multiple", permissions: true, interactive: false });
    expect(read("gen-esm", "src", "auth", "authentication.ts")).toContain('from "./jwt.js"');
    expect(read("gen-esm", "src", "auth", "authorization.ts")).toContain('from "./rbac.js"');
    expect(read("gen-esm", "src", "models", "user.model.ts")).toContain('from "./role.model.js"');
    expect(read("gen-esm", "src", "models", "role.model.ts")).toContain('from "./permission.model.js"');
    expect(read("gen-esm", "src", "app.ts")).toContain("from './auth/authentication.js'");
    expect(read("gen-esm", "src", "app.ts")).toContain("from './controllers/auth.controller.js'");
    // Running scaffold:auth again with the same options recognizes the ESM files as up to date.
    await expect(
      scaffoldAuth({ cwd: root, strategy: "jwt", roles: "multiple", permissions: true, interactive: false }),
    ).resolves.toBeDefined();

    // CommonJS project stays extensionless
    const cjsRoot = await createApplication("gen-cjs", { cwd: tmp, yes: true, skipInstall: true, module: "commonjs" });
    makeModel("item", { cwd: cjsRoot });
    makeService("item", { cwd: cjsRoot });
    makeFeature("orders", { cwd: cjsRoot });
    expect(read("gen-cjs", "src", "features", "orders", "orders.feature.ts")).toContain(
      "from './orders.controller';",
    );
    expect(read("gen-cjs", "src", "app.ts")).toContain("from './features/orders/orders.feature';");
  });
});

describe("doctor module checks", () => {
  it("reports ESM and CommonJS as ok and catches conflicting tsconfig module settings", () => {
    write("esm/package.json", JSON.stringify({ name: "a", type: "module" }));
    write(
      "esm/tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
        },
      }),
    );
    const okEsm = runChecks(path.join(tmp, "esm")).find((c) => c.name === "Module system");
    expect(okEsm).toEqual({ name: "Module system", status: "ok", detail: 'ESM ("type": "module")' });

    write(
      "esm/tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          module: "commonjs",
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
        },
      }),
    );
    const badEsm = runChecks(path.join(tmp, "esm")).find((c) => c.name === "Module system");
    expect(badEsm?.status).toBe("fail");
    expect(badEsm?.detail).toContain('"type": "module"');

    write("cjs/package.json", JSON.stringify({ name: "b" }));
    write(
      "cjs/tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          module: "esnext",
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
        },
      }),
    );
    const warnCjs = runChecks(path.join(tmp, "cjs")).find((c) => c.name === "Module system");
    expect(warnCjs?.status).toBe("warn");
  });

  it("warns when an ESM project doesn't resolve imports the way Node does", () => {
    write("esm2/package.json", JSON.stringify({ name: "c", type: "module" }));
    const check = (compilerOptions: Record<string, unknown>) => {
      write(
        "esm2/tsconfig.json",
        JSON.stringify({
          compilerOptions: { experimentalDecorators: true, emitDecoratorMetadata: true, ...compilerOptions },
        }),
      );
      return runChecks(path.join(tmp, "esm2")).find((c) => c.name === "Module system");
    };

    // "bundler" typechecks `./x` without `.js`, which Node then can't find.
    const bundler = check({ module: "esnext", moduleResolution: "bundler" });
    expect(bundler?.status).toBe("warn");
    expect(bundler?.detail).toContain('"moduleResolution": "bundler"');
    expect(bundler?.detail).toContain('"nodenext"');

    const missing = check({});
    expect(missing?.status).toBe("warn");
    expect(missing?.detail).toContain('"module"');

    // node16/nodenext imply their own resolution.
    expect(check({ module: "nodenext" })?.status).toBe("ok");
    expect(check({ module: "Node16", moduleResolution: "Node16" })?.status).toBe("ok");
  });
});

describe("ESM runtime end-to-end (tsc, SWC, route:list, event:list, migrate, db:seed)", () => {
  // Put the project inside the workspace so Node resolves @meghjs/core from repo node_modules.
  let workDir: string;

  beforeEach(() => {
    workDir = fs.mkdtempSync(path.join(REPO_ROOT, ".tmp-esm-e2e-"));
  });

  afterEach(() => {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it("compiles with tsc and SWC, runs in Node, and works with route:list, app:list, migrate and db:seed", async () => {
    const root = await createApplication("esm-live", {
      cwd: workDir,
      yes: true,
      skipInstall: true,
      module: "esm",
      features: ["orm"],
    });

    // Add a controller that also uses top-level await, plus an event & migration & seeder.
    fs.writeFileSync(
      path.join(root, "src", "controllers", "ping.controller.ts"),
      `import { Controller, Get } from '@meghjs/core';
const label = await Promise.resolve('pong-esm');
@Controller('/ping')
export class PingController {
  @Get('/')
  ping() {
    return { ok: true, label };
  }
}
`,
    );
    makeEvent("UserSignedUp", { cwd: root });
    makeListener("WelcomeEmail", { cwd: root, event: "UserSignedUp" });
    fs.writeFileSync(
      path.join(root, "src", "database", "migrations", "20260101000000_create_notes_table.ts"),
      `import { defineMigration } from '@meghjs/core';
await Promise.resolve();
export default defineMigration({
  async up(schema) {
    await schema.create('notes', (t) => {
      t.id();
      t.string('body');
    });
  },
  async down(schema) {
    await schema.drop('notes');
  },
});
`,
    );
    fs.writeFileSync(
      path.join(root, "src", "database", "seeders", "notes.seeder.ts"),
      `import { defineSeeder } from '@meghjs/core';
await Promise.resolve();
export default defineSeeder({
  async run({ db }) {
    await db.insertInto('notes').values({ body: 'hello from esm' }).execute();
  },
});
`,
    );

    // 1. Real TypeScript compilation (`tsc -p tsconfig.build.json`)
    const tsc = spawnSync(process.execPath, [TSC_BIN, "-p", path.join(root, "tsconfig.build.json")], {
      cwd: root,
      encoding: "utf8",
    });
    expect(tsc.status, tsc.stdout + tsc.stderr).toBe(0);
    const compiledApp = fs.readFileSync(path.join(root, "dist", "app.js"), "utf8");
    expect(compiledApp).toContain("import { Megh } from '@meghjs/core'");
    expect(compiledApp).toContain("export default app;");

    // 2. SWC compilation in ESM mode (what `megh serve` uses)
    const swcOut = path.join(root, ".megh", "build");
    const compiler = new SwcCompiler(path.join(root, "src"), swcOut, {}, "esm");
    expect(compiler.compileAll().size).toBe(0);
    const swcApp = fs.readFileSync(path.join(swcOut, "app.js"), "utf8");
    expect(swcApp).toContain("export default app");
    expect(swcApp).not.toContain("exports.default");

    // 3. Actually execute the SWC-compiled ESM app in Node and hit GET / (and auto-discovered /ping)
    const run = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import app from './.megh/build/app.js';
         import { MeghTest } from '@meghjs/core';
         app.useControllers({ auto: true });
         const t = MeghTest.from(app);
         const home = await t.get('/');
         const ping = await t.get('/ping');
         console.log('HOME:' + home.statusCode + ':' + home.body);
         console.log('PING:' + ping.statusCode + ':' + ping.body);
         await t.close();`,
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, MEGH_BUILD_DIR: swcOut },
      },
    );
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain("HOME:200:");
    expect(run.stdout).toContain("Hello");
    expect(run.stdout).toContain("PING:200:");
    expect(run.stdout).toContain("pong-esm");

    // 4. `megh route:list` loads ESM controllers (including top-level await!)
    const routes = runtimeRoutes(root);
    expect(routes.map((r) => `${r.method} ${r.path}`)).toContain("GET /");
    expect(routes.map((r) => `${r.method} ${r.path}`)).toContain("GET /ping");

    // 5. `megh event:list` / `inspectApp` loads ESM events & listeners
    const inv = inspectApp(root);
    expect(inv.events.map((e) => e.name)).toContain("UserSignedUpEvent");
    expect(inv.listeners.map((l) => l.name)).toContain("WelcomeEmailListener");

    // 6. `megh migrate` & `megh db:seed` (both SWC and --compiled) on SQLite
    expect(migrate({ cwd: root })).toEqual(["20260101000000_create_notes_table"]);
    expect(dbSeed({ cwd: root, seeder: "notes" })).toEqual(["notes"]);
    // Also verify `--compiled` mode runs against dist/ ESM files
    expect(migrate({ cwd: root, compiled: true })).toEqual([]);

    // 7. `megh worker:run` loads ESM app and ESM worker (including top-level await)
    const workerLog = path.join(root, "worker-events.log");
    fs.mkdirSync(path.join(root, "src", "workers"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "src", "workers", "ping.worker.ts"),
      `import fs from 'fs';
import { MeghWorker, MeghWorkerBase } from '@meghjs/core';
await Promise.resolve();
@MeghWorker({ queue: 'ping-esm', transport: 'memory' })
export class PingWorker extends MeghWorkerBase {
  async process() {}
  start() {
    fs.appendFileSync(${JSON.stringify(workerLog)}, 'started:PingWorker\\n');
    setTimeout(async () => {
      const { default: app } = await import('../app.js');
      await app.close();
      process.exit(0);
    }, 50);
    return super.start();
  }
}
`,
    );
    expect(await workerRun(["ping-esm"], { cwd: root })).toBe(0);
    expect(fs.readFileSync(workerLog, "utf8").trim()).toBe("started:PingWorker");
  }, 120_000);
});
