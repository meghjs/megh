import { spawn, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { CliError } from "../errors";
import { c, log } from "../utils/log";
import { kebabCase, titleCase } from "../utils/names";
import { renderEntrySeeder } from "../generators/make";
import { cliVersion, coreRange, renderStub } from "../utils/stubs";
import { ENV_TYPES_FILE, envTypesFile, pluginPackages } from "../utils/env-types";
import { CLAUDE_MD, renderAgentsMd } from "../generators/agents";
import { FRAMEWORKS, parseFramework, type InertiaFramework } from "../generators/inertia";
import { addInertia, addViews } from "../generators/add";
import {
  DEFAULT_MODULE_FORMAT,
  MODULE_FORMATS,
  formatGeneratedTs,
  normalizeModuleFormat,
  type ModuleFormat,
} from "../utils/module-format";

export { MODULE_FORMATS, type ModuleFormat };

export const PACKAGE_MANAGERS = ["npm", "yarn", "pnpm"] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export const FEATURES = ["openapi", "cors", "orm", "ai", "mcp", "assistant"] as const;
export type Feature = (typeof FEATURES)[number];
const DEFAULT_FEATURES: Feature[] = ["openapi"];

/** Databases MeghORM (the `orm` feature) can connect to. */
export const DATABASES = ["postgres", "mysql", "sqlite", "mssql"] as const;
export type DatabaseKind = (typeof DATABASES)[number];
/** SQLite needs no server, so a project made with `--yes` runs straight away. */
const DEFAULT_DATABASE: DatabaseKind = "sqlite";

/** LLM SDKs the `ai` feature can install for agents; `none` installs only @meghjs/ai. */
export const AI_PROVIDERS = ["anthropic", "openai", "none"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
const DEFAULT_AI_PROVIDER: AiProvider = "anthropic";

/** Per provider: the SDK package, and the key it reads from `.env`. */
const AI_PROVIDER_SETUP: Record<Exclude<AiProvider, "none">, { sdk: string; key: string; label: string }> = {
  anthropic: { sdk: "@anthropic-ai/sdk", key: "ANTHROPIC_API_KEY", label: "Anthropic (Claude)" },
  openai: { sdk: "openai", key: "OPENAI_API_KEY", label: "OpenAI" },
};

/** Per database: the driver packages, and the `DATABASE_URL` written to `.env`. */
const DATABASE_SETUP: Record<DatabaseKind, { drivers: string[]; url: string }> = {
  postgres: { drivers: ["pg"], url: "postgres://postgres:postgres@localhost:5432/{name}" },
  mysql: { drivers: ["mysql2"], url: "mysql://root:root@localhost:3306/{name}" },
  sqlite: { drivers: ["better-sqlite3"], url: "sqlite:./database.sqlite" },
  mssql: {
    drivers: ["tedious", "tarn"],
    url: "mssql://sa:YourStrong!Passw0rd@localhost:1433/{name}?trustServerCertificate=true",
  },
};

export type NewOptions = {
  cwd?: string;
  minimal?: boolean;
  /** MVC app: server-rendered views in views/ (app.useViews()) and HTML form support. */
  mvc?: boolean;
  /**
   * Inertia.js app: Megh controllers with Vue, React or Svelte pages in
   * views/pages, built by Vite. `true` means Vue.
   */
  inertia?: string | boolean;
  force?: boolean;
  /** Skip prompts and use defaults for anything not given. */
  yes?: boolean;
  pm?: string;
  /** Module system for the generated app: `commonjs` (default, alias `cjs`) or `esm`. */
  module?: string;
  features?: string[];
  /** Database for the `orm` feature: postgres, mysql, sqlite or mssql. Implies `orm`. */
  database?: string;
  /** LLM SDK for the `ai` feature: anthropic, openai or none. Implies `ai`. */
  aiProvider?: string;
  /** Skip `<pm> install`. Also enabled by the `MEGH_SKIP_INSTALL=1` environment variable. */
  skipInstall?: boolean;
  /** Skip `git init`. Also enabled by the `MEGH_SKIP_GIT=1` environment variable. */
  skipGit?: boolean;
};

/** Third-party versions for generated projects. */
const DEP_VERSIONS: Record<string, string> = {
  "reflect-metadata": "^0.2.2",
  "@fastify/cors": "^11.0.0",
  "@fastify/swagger": "^9.7.0",
  "@fastify/swagger-ui": "^6.1.2",
  pg: "^8.11.0",
  mysql2: "^3.11.0",
  "better-sqlite3": "^12.0.0",
  tedious: "^19.0.0",
  tarn: "^3.0.2",
  typescript: "^5.7.2",
  "@types/node": "^22.20.5",
  // Not 4.x: npm 10 (Node 22's default) can't install 4.1+ (it crashes on the
  // optional peers, #206), and 4.0 has known vulnerabilities (#251).
  vitest: "^5.1.2",
  "@vitest/coverage-v8": "^5.1.2",
  "unplugin-swc": "^2.0.0",
  "@swc/core": "^1.16.20",
  "@faker-js/faker": "^10.6.0",
  "@anthropic-ai/sdk": "^1.20.0",
  openai: "^7.72.0",
  "@modelcontextprotocol/sdk": "^1.32.2",
};

function isDirEmpty(dir: string) {
  return fs.readdirSync(dir).length === 0;
}

/** Features `megh new` used to offer, and how to add each one now. */
const RETIRED_FEATURES: Record<string, string> = {
  mail: "add app.useMail() to src/app.ts and run `megh make:mail Welcome`",
  scalar: "set provider: 'scalar' in src/config/openapi.config.ts and install @scalar/fastify-api-reference",
  typeorm: "use MeghORM (--features orm), or install @meghjs/data and call app.useTypeORM()",
  knex: "use MeghORM (--features orm), or install @meghjs/data and call app.useKnex()",
};

function validateFeatures(features: string[]): Feature[] {
  const retired = features.filter((f) => f in RETIRED_FEATURES);
  if (retired.length) {
    throw new CliError(
      `megh new no longer sets up ${retired.join(", ")}. Leave it out of --features and:\n` +
        retired.map((f) => `  ${f}: ${RETIRED_FEATURES[f]}`).join("\n"),
    );
  }
  const unknown = features.filter((f) => !(FEATURES as readonly string[]).includes(f));
  if (unknown.length) {
    throw new CliError(`Unknown feature(s): ${unknown.join(", ")}. Choose from: ${FEATURES.join(", ")}.`);
  }
  return withImplied(features as Feature[]);
}

/** `mcp` serves @Tool routes, which come from @meghjs/ai: it turns `ai` on. */
function withImplied(features: Feature[]): Feature[] {
  return features.includes("mcp") && !features.includes("ai") ? [...features, "ai"] : features;
}

/** What kind of app `megh new` makes: `--mvc`, `--inertia`, `--minimal`, or an API without any. */
export const APP_TYPES = ["api", "mvc", "inertia", "minimal"] as const;
export type AppType = (typeof APP_TYPES)[number];

const APP_TYPE_LABELS: Record<AppType, string> = {
  api: "Web API",
  mvc: "MVC + views",
  inertia: "MVC + Inertia",
  minimal: "Minimal",
};

const FRAMEWORK_LABELS: Record<InertiaFramework, string> = { vue: "Vue", react: "React", svelte: "Svelte" };

/** "MVC + Inertia + React", or the type's own label. */
function appTypeLabel(appType: AppType, inertia?: InertiaFramework): string {
  return appType === "inertia" ? `${APP_TYPE_LABELS.inertia} + ${FRAMEWORK_LABELS[inertia ?? "vue"]}` : APP_TYPE_LABELS[appType];
}

/** The app type question: one choice per type, and one per Inertia framework. */
const APP_TYPE_CHOICES: Array<{ name: string; value: string }> = [
  { name: `${APP_TYPE_LABELS.api} (JSON routes: controllers, services and tests)`, value: "api" },
  { name: `${APP_TYPE_LABELS.mvc} (server-rendered .megh.html pages)`, value: "mvc" },
  ...(["vue", "react", "svelte"] as const).map((f) => ({
    name: `${appTypeLabel("inertia", f)} (${FRAMEWORK_LABELS[f]} pages, built by Vite)`,
    value: `inertia:${f}`,
  })),
  { name: `${APP_TYPE_LABELS.minimal} (a single route, no controllers or tests)`, value: "minimal" },
];

/** The app type the flags ask for, if any. */
function appTypeFromFlags(opts: NewOptions): AppType | undefined {
  if (opts.minimal) return "minimal";
  if (opts.mvc) return "mvc";
  if (opts.inertia) return "inertia";
  return undefined;
}

export type Answers = {
  appType: AppType;
  /** Set when appType is `inertia`. */
  inertia?: InertiaFramework;
  pm: PackageManager;
  module: ModuleFormat;
  features: Feature[];
  database?: DatabaseKind;
  /** Set when `ai` is on. */
  aiProvider?: AiProvider;
};

const FEATURE_LABELS: Record<Feature, string> = {
  openapi: "OpenAPI / Swagger docs",
  cors: "CORS support",
  orm: "MeghORM: models, migrations and a query builder",
  ai: "AI: @Tool() routes for LLMs, and agents (@meghjs/ai)",
  mcp: "MCP server: serve your @Tool() routes to AI clients at /mcp (turns on AI)",
  assistant: "AI coding assistant: Megh MCP server config for Claude Code, VS Code and Cursor",
};

const DATABASE_LABELS: Record<DatabaseKind, string> = {
  postgres: "PostgreSQL",
  mysql: "MySQL / MariaDB",
  sqlite: "SQLite",
  mssql: "SQL Server",
};

function parseModuleFormat(value: string): ModuleFormat {
  const parsed = normalizeModuleFormat(value);
  if (!parsed) {
    throw new CliError(`Unknown module system "${value}". Choose from: ${MODULE_FORMATS.join(", ")} (or cjs).`);
  }
  return parsed;
}

/** Ask questions (and show the confirmation) only in a terminal, and not with --yes. */
function isInteractive(opts: NewOptions) {
  return !opts.yes && process.stdin.isTTY === true && process.stdout.isTTY === true;
}

/**
 * Work out the answers from the options, asking for what they leave out. With
 * `previous` (the user chose "Go back" at the confirmation) every question is
 * asked again, with the previous answers as defaults.
 */
async function prompt(opts: NewOptions, previous?: Answers): Promise<Answers> {
  if (opts.pm && !(PACKAGE_MANAGERS as readonly string[]).includes(opts.pm)) {
    throw new CliError(`Unknown package manager "${opts.pm}". Choose from: ${PACKAGE_MANAGERS.join(", ")}.`);
  }
  if (opts.module !== undefined) parseModuleFormat(opts.module);
  if (opts.database && !(DATABASES as readonly string[]).includes(opts.database)) {
    throw new CliError(`Unknown database "${opts.database}". Choose from: ${DATABASES.join(", ")}.`);
  }
  if (opts.mvc && opts.minimal) {
    throw new CliError("--mvc adds controllers and views, which need a full project. Leave out --minimal.");
  }
  if (opts.inertia && opts.minimal) {
    throw new CliError("--inertia adds controllers and pages, which need a full project. Leave out --minimal.");
  }
  if (opts.inertia && opts.mvc) {
    throw new CliError("Choose --mvc (server-rendered views) or --inertia (Vue/React/Svelte pages), not both.");
  }
  parseFramework(opts.inertia);
  if (opts.database && opts.minimal) {
    throw new CliError("--database sets up MeghORM, which needs a full project. Leave out --minimal.");
  }
  if (opts.aiProvider && !(AI_PROVIDERS as readonly string[]).includes(opts.aiProvider)) {
    throw new CliError(`Unknown AI provider "${opts.aiProvider}". Choose from: ${AI_PROVIDERS.join(", ")}.`);
  }
  if (opts.aiProvider && opts.minimal) {
    throw new CliError("--ai-provider sets up @meghjs/ai, which needs a full project. Leave out --minimal.");
  }
  const interactive = isInteractive(opts);
  const fromFlags = !previous;
  let appType = fromFlags ? appTypeFromFlags(opts) : undefined;
  let inertia = fromFlags ? parseFramework(opts.inertia) : undefined;
  let pm = fromFlags ? (opts.pm as PackageManager | undefined) : undefined;
  let module = fromFlags && opts.module !== undefined ? parseModuleFormat(opts.module) : undefined;
  let features = fromFlags && opts.features ? validateFeatures(opts.features) : undefined;
  let database = fromFlags ? (opts.database as DatabaseKind | undefined) : undefined;
  let aiProvider = fromFlags ? (opts.aiProvider as AiProvider | undefined) : undefined;
  const wasChosen = (f: Feature, otherwise: boolean) => (previous ? previous.features.includes(f) : otherwise);
  // --database implies the ORM, and --ai-provider the ai feature.
  if (database && features && !features.includes("orm")) features = [...features, "orm"];
  if (aiProvider && features && !features.includes("ai")) features = [...features, "ai"];
  // A minimal app has no features.
  if (appType === "minimal") features = [];

  if (interactive && (!appType || !pm || !module || !features)) {
    const { default: inquirer } = await import("inquirer");
    if (!appType) {
      const before = previous ? (previous.appType === "inertia" ? `inertia:${previous.inertia}` : previous.appType) : "api";
      const { appType: picked } = await inquirer.prompt([
        { type: "list", name: "appType", message: "App type:", choices: APP_TYPE_CHOICES, default: before },
      ]);
      const [type, framework] = String(picked).split(":");
      appType = type as AppType;
      inertia = framework as InertiaFramework | undefined;
      if (appType === "minimal") features = [];
    }
    if (!pm) {
      ({ pm } = await inquirer.prompt([
        {
          type: "list",
          name: "pm",
          message: "Package manager:",
          choices: [...PACKAGE_MANAGERS],
          default: previous?.pm ?? "npm",
        },
      ]));
    }
    if (!module) {
      ({ module } = await inquirer.prompt([
        {
          type: "list",
          name: "module",
          message: "Module system:",
          choices: [
            { name: "CommonJS", value: "commonjs" },
            { name: 'ESM ("type": "module")', value: "esm" },
          ],
          default: previous?.module ?? DEFAULT_MODULE_FORMAT,
        },
      ]));
    }
    if (!features) {
      ({ features } = await inquirer.prompt([
        {
          type: "checkbox",
          name: "features",
          message: "Select features to include:",
          choices: [
            { name: FEATURE_LABELS.openapi, value: "openapi", checked: wasChosen("openapi", true) },
            { name: FEATURE_LABELS.cors, value: "cors", checked: wasChosen("cors", false) },
            { name: FEATURE_LABELS.orm, value: "orm", checked: wasChosen("orm", !!database) },
            { name: FEATURE_LABELS.ai, value: "ai", checked: wasChosen("ai", !!aiProvider) },
            { name: FEATURE_LABELS.mcp, value: "mcp", checked: wasChosen("mcp", false) },
            { name: FEATURE_LABELS.assistant, value: "assistant", checked: wasChosen("assistant", false) },
          ],
        },
      ]));
      features = withImplied(features!);
    }
    if (features!.includes("orm") && !database) {
      ({ database } = await inquirer.prompt([
        {
          type: "list",
          name: "database",
          message: "Database:",
          choices: [
            { name: DATABASE_LABELS.postgres, value: "postgres" },
            { name: DATABASE_LABELS.mysql, value: "mysql" },
            { name: `${DATABASE_LABELS.sqlite} (a file, no server)`, value: "sqlite" },
            { name: DATABASE_LABELS.mssql, value: "mssql" },
          ],
          default: previous?.database ?? DEFAULT_DATABASE,
        },
      ]));
    }
    if (features!.includes("ai") && !aiProvider) {
      ({ aiProvider } = await inquirer.prompt([
        {
          type: "list",
          name: "aiProvider",
          message: "LLM provider for agents:",
          choices: [
            { name: AI_PROVIDER_SETUP.anthropic.label, value: "anthropic" },
            { name: AI_PROVIDER_SETUP.openai.label, value: "openai" },
            { name: "None for now (tools only; add an SDK later)", value: "none" },
          ],
          default: previous?.aiProvider ?? DEFAULT_AI_PROVIDER,
        },
      ]));
    }
  }
  let chosen = features ?? (database ? [...DEFAULT_FEATURES, "orm" as const] : DEFAULT_FEATURES);
  if (!features && aiProvider) chosen = [...chosen, "ai"];
  const type = appType ?? "api";
  if (type === "minimal") chosen = [];
  return {
    appType: type,
    inertia: type === "inertia" ? (inertia ?? "vue") : undefined,
    pm: pm ?? "npm",
    module: module ?? DEFAULT_MODULE_FORMAT,
    features: chosen,
    database: chosen.includes("orm") ? (database ?? DEFAULT_DATABASE) : undefined,
    aiProvider: chosen.includes("ai") ? (aiProvider ?? DEFAULT_AI_PROVIDER) : undefined,
  };
}

export function packageJson(
  name: string,
  features: Feature[],
  minimal: boolean,
  database: DatabaseKind = DEFAULT_DATABASE,
  module: ModuleFormat = DEFAULT_MODULE_FORMAT,
  aiProvider: AiProvider = DEFAULT_AI_PROVIDER,
): string {
  const v = cliVersion();
  const deps: Record<string, string> = {
    "@meghjs/core": coreRange(),
  };
  const pick = (...names: string[]) => names.forEach((n) => (deps[n] = DEP_VERSIONS[n]));
  // DTO decorators (IsString, Type, …) come from @meghjs/core.
  pick("reflect-metadata");
  if (features.includes("cors")) pick("@fastify/cors");
  // Megh ORM is its own package since 0.10, released with core.
  if (features.includes("orm")) {
    deps["@meghjs/orm"] = coreRange();
    pick(...DATABASE_SETUP[database].drivers);
  }
  // useOpenApi() builds the spec with @fastify/swagger and serves it with Swagger UI.
  if (features.includes("openapi")) pick("@fastify/swagger", "@fastify/swagger-ui");
  // @meghjs/ai is released with the CLI; it loads as a plugin once installed.
  if (features.includes("ai")) {
    deps["@meghjs/ai"] = `^${v}`;
    if (aiProvider !== "none") pick(AI_PROVIDER_SETUP[aiProvider].sdk);
  }
  // app.useMcp() serves the tools with the MCP SDK.
  if (features.includes("mcp")) pick("@modelcontextprotocol/sdk");

  const devDeps: Record<string, string> = { "@meghjs/cli": `^${v}` };
  const pickDev = (...names: string[]) => names.forEach((n) => (devDeps[n] = DEP_VERSIONS[n]));
  pickDev("@types/node", "typescript");
  if (!minimal) pickDev("@swc/core", "@vitest/coverage-v8", "unplugin-swc", "vitest");
  // Model factories (megh make:factory) fill rows with Faker values.
  if (features.includes("orm")) pickDev("@faker-js/faker");
  // The Megh MCP server for coding assistants (.mcp.json), at the CLI's version.
  if (features.includes("assistant")) devDeps["@meghjs/mcp"] = `^${v}`;

  const scripts: Record<string, string> = {
    "start:dev": "megh serve",
    build: "megh build",
    // Not `megh start`: the CLI isn't there after `npm ci --omit=dev`.
    start: "node --enable-source-maps dist/serve.js",
    // The app and its tests; `build` leaves the tests out.
    typecheck: "tsc --noEmit",
  };
  if (!minimal) {
    Object.assign(scripts, {
      test: "vitest run",
      "test:watch": "vitest",
      "test:cov": "vitest run --coverage",
      "test:e2e": "vitest run --config vitest.e2e.config.mts",
    });
  }

  const pkg: Record<string, any> = {
    name: kebabCase(name) || "megh-app",
    version: "0.0.1",
    private: true,
    ...(module === "esm" ? { type: "module" } : {}),
    description: `${titleCase(name)} API built with Megh`,
    main: "dist/serve.js",
    scripts,
    keywords: ["megh", "nodejs", "typescript"],
    engines: { node: ">=22.12" },
    dependencies: sortKeys(deps),
    devDependencies: sortKeys(devDeps),
  };
  return JSON.stringify(pkg, null, 2) + "\n";
}

/**
 * pnpm 10+ skips dependency build scripts unless they are approved, and pnpm 12
 * fails the install over them. @swc/core (used by `megh serve`) and
 * better-sqlite3 (which downloads its native binary) need theirs. pnpm 11+
 * reads `allowBuilds`; pnpm 10 reads `onlyBuiltDependencies`.
 */
export function pnpmWorkspace(features: Feature[], database: DatabaseKind = DEFAULT_DATABASE): string {
  const builds = ["@swc/core"];
  if (features.includes("orm") && database === "sqlite") builds.push("better-sqlite3");
  const quote = (n: string) => (n.startsWith("@") ? `"${n}"` : n);
  return (
    "# Dependencies allowed to run build scripts (pnpm skips them otherwise).\n" +
    "allowBuilds:\n" +
    builds.map((n) => `  ${quote(n)}: true\n`).join("") +
    "# Same list for pnpm 10.\n" +
    "onlyBuiltDependencies:\n" +
    builds.map((n) => `  - ${quote(n)}\n`).join("")
  );
}

function sortKeys(obj: Record<string, string>) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

/** src/app.ts for an API project. `--mvc` and `--inertia` add to it with `megh add`. */
function appSource(features: Feature[]) {
  const imports: string[] = [];
  const setup: string[] = [];
  if (features.includes("openapi")) {
    imports.push(`import { OpenApiConfig } from './config/openapi.config';`);
  }
  if (features.includes("cors")) setup.push(`app.useCors({ origin: '*' });`);
  if (features.includes("openapi")) setup.push(`if (app.isDevelopment()) {\n  app.useOpenApi(OpenApiConfig);\n}`);
  if (features.includes("orm")) {
    setup.push(`// Connects from DATABASE_URL in .env; megh migrate uses the same setting.\napp.useMeghORM();`);
  }
  if (features.includes("mcp")) {
    // @meghjs/ai loads itself as a plugin; the import gives app.useMcp() its types.
    imports.push(`import '@meghjs/ai';`);
    setup.push(
      `// An MCP server at /mcp for AI clients (Claude, ChatGPT, Cursor, ...). It serves\n` +
        `// @Tool({ tags: ['public'] }) routes; each call runs as the signed-in caller.\n` +
        `app.useMcp({ tools: { tags: ['public'] } });`,
    );
  }
  return renderStub("project/app.stub", {
    Imports: imports.map((i) => i + "\n").join(""),
    Setup: setup.map((s) => "\n" + s + "\n").join(""),
  });
}

export function installCommand(pm: PackageManager) {
  return `${pm} install`;
}

export function devCommand(pm: PackageManager) {
  return pm === "npm" ? "npm run start:dev" : `${pm} start:dev`;
}

function runInstall(pm: string, cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Windows needs a shell to run npm.cmd/yarn.cmd/pnpm.cmd. Passing one command
    // string (not an args array) keeps Node 24 from warning with DEP0190.
    const child =
      process.platform === "win32"
        ? spawn(`${pm} install`, { cwd, stdio: "inherit", shell: true })
        : spawn(pm, ["install"], { cwd, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${pm} install exited with code ${code}`))));
  });
}

type GitResult = "initialized" | "no-git" | "inside-repo" | "failed";

/**
 * Run `git init` in a new project. Skipped when git is not installed, or when
 * the folder is already inside a repository (e.g. `megh new .` in a repo).
 */
export function initGit(cwd: string): GitResult {
  const git = (...args: string[]) => spawnSync("git", args, { cwd, stdio: "ignore" });
  const version = git("--version");
  if (version.error || version.status !== 0) return "no-git";
  if (git("rev-parse", "--is-inside-work-tree").status === 0) return "inside-repo";
  return git("init").status === 0 ? "initialized" : "failed";
}

export async function createApplication(name: string, opts: NewOptions = {}): Promise<string> {
  if (!name || !name.trim()) throw new CliError("Please provide a project name, e.g. `megh new my-api`.");
  const cwd = opts.cwd ?? process.cwd();
  const root = path.resolve(cwd, name);
  const appName = path.basename(root);

  if (fs.existsSync(root)) {
    if (!fs.statSync(root).isDirectory()) throw new CliError(`${root} exists and is not a directory.`);
    if (!isDirEmpty(root) && !opts.force) {
      throw new CliError(`Directory ${root} is not empty. Use -f or --force to scaffold into it anyway.`);
    }
  }

  const skipInstall = !!opts.skipInstall || process.env.MEGH_SKIP_INSTALL === "1";
  const skipGit = !!opts.skipGit || process.env.MEGH_SKIP_GIT === "1";
  const overwriting = fs.existsSync(root) && !isDirEmpty(root);

  let answers = await prompt(opts);

  // Show the choices, and let the user go back or cancel before anything is written.
  if (isInteractive(opts)) {
    const { default: inquirer } = await import("inquirer");
    for (;;) {
      const summary = newProjectSummary({
        appName,
        location: path.relative(cwd, root) || ".",
        answers,
        skipInstall,
        skipGit,
        overwriting,
      });
      console.log("\n" + summary + "\n");
      const { action } = await inquirer.prompt([
        {
          type: "list",
          name: "action",
          message: "Create this project?",
          choices: [
            { name: "Yes, create it", value: "create" },
            { name: "Go back and change my choices", value: "back" },
            { name: "Cancel", value: "cancel" },
          ],
          default: "create",
        },
      ]);
      if (action === "create") break;
      if (action === "cancel") throw new CliError("Cancelled. Nothing was created.");
      console.log();
      answers = await prompt(opts, answers);
    }
  }

  const { pm, module, features, database } = answers;
  const kind = projectKind(answers);
  const { minimal, mvc, inertia } = kind;
  const orm = features.includes("orm") && database ? DATABASE_SETUP[database] : undefined;
  const esm = module === "esm";

  console.log();
  const tags = [
    minimal ? "minimal" : mvc ? "mvc" : inertia ? `inertia, ${inertia}` : "",
    esm ? "esm" : "commonjs",
  ].filter(Boolean);
  console.log(`  ${c.dim("Creating project:")} ${c.bold(appName)} ${c.dim(`(${tags.join(", ")})`)}`);

  const rel = (f: string) => path.relative(cwd, f) || ".";
  const files = planFiles(appName, kind, answers);

  log.section("Generating files");
  for (const [relFile, content] of files) {
    const file = path.join(root, relFile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, formatGeneratedTs(file, content, root, esm), "utf8");
    log.step(relFile, "");
  }
  if (!minimal) fs.mkdirSync(path.join(root, "public"), { recursive: true });
  // The same steps as `megh add views` / `megh add inertia` in an existing project.
  if (mvc) addViews({ cwd: root, quiet: true });
  if (inertia) addInertia({ cwd: root, quiet: true, framework: inertia });

  if (!skipGit) {
    const git = initGit(root);
    if (git === "initialized") log.success("Initialized a git repository");
    else if (git === "failed") log.warn("git init failed; run it yourself to put the project under git");
  }

  if (skipInstall) {
    log.section("Skipping dependency install");
  } else {
    log.section(`Installing dependencies (${pm}). This can take a minute.`);
    try {
      await runInstall(pm, root);
      log.success("Dependencies installed");
    } catch (err) {
      log.error(`Install failed: ${err instanceof Error ? err.message : err}`);
      log.info(`  Run it manually: cd ${rel(root)} && ${installCommand(pm)}`);
    }
  }

  console.log();
  log.success(c.green("Project created."));
  console.log(`\n  ${c.dim("Next steps:")}`);
  if (rel(root) !== ".") console.log(c.cyan(`    cd ${rel(root)}`));
  if (skipInstall) console.log(c.cyan(`    ${installCommand(pm)}`));
  if (orm) {
    if (database !== "sqlite") console.log(c.dim("    # set DATABASE_URL in .env"));
    console.log(c.cyan("    npx megh make:migration create_users_table"));
    console.log(c.cyan("    npx megh migrate --seed"));
  }
  console.log(c.cyan(`    ${devCommand(pm)}`));
  if (inertia) {
    console.log(`\n  ${c.dim("Home page:")} http://localhost:4000/  (megh serve also runs Vite, with hot module replacement)`);
    console.log(`  ${c.dim("Add a page:")} npx megh make:page Users/Show`);
  }
  if (mvc) {
    console.log(`\n  ${c.dim("Home page:")} http://localhost:4000/`);
    console.log(`  ${c.dim("Add a page:")} npx megh make:view pages.about`);
  }
  if (features.includes("openapi")) {
    console.log(`\n  ${c.dim("API docs:")} http://localhost:4000/docs`);
  }
  console.log();
  return root;
}

type ProjectKind = { minimal: boolean; mvc: boolean; inertia?: InertiaFramework };

function projectKind(answers: Answers): ProjectKind {
  return { minimal: answers.appType === "minimal", mvc: answers.appType === "mvc", inertia: answers.inertia };
}

/** The files `megh new` writes itself, as [path relative to the project, content]. */
function planFiles(appName: string, kind: ProjectKind, answers: Answers): Array<[string, string]> {
  const { minimal, mvc, inertia } = kind;
  const { pm, module, features, database, aiProvider } = answers;
  const orm = features.includes("orm") && database ? DATABASE_SETUP[database] : undefined;
  const ai = features.includes("ai");
  const esm = module === "esm";
  const files: Array<[string, string]> = [];
  const add = (file: string, content: string) => files.push([file, content]);

  if (minimal) {
    add("src/app.ts", renderStub("project/app-minimal.stub"));
  } else {
    add("src/services/home.service.ts", renderStub("project/home.service.stub"));
    // The layout, root view, frontend/ and app.ts setup come from `megh add` below.
    if (inertia) {
      add(
        "src/controllers/home.controller.ts",
        renderStub("inertia/home.controller.stub", { PageExt: FRAMEWORKS[inertia].ext }),
      );
      add("src/controllers/home.controller.spec.ts", renderStub("inertia/home.controller.spec.stub"));
    } else if (mvc) {
      add("src/controllers/home.controller.ts", renderStub("project/home.controller.mvc.stub"));
      add("src/controllers/home.controller.spec.ts", renderStub("project/home.controller.mvc.spec.stub"));
      add("views/pages/home.megh.html", renderStub("project/home.view.stub"));
    } else {
      const home = renderStub("project/home.controller.stub");
      add("src/controllers/home.controller.ts", ai ? withHomeTool(home) : home);
      add("src/controllers/home.controller.spec.ts", renderStub("project/home.controller.spec.stub"));
    }
    if (features.includes("openapi")) {
      add(
        "src/config/openapi.config.ts",
        renderStub("project/openapi.config.stub", {
          AppTitle: titleCase(appName) || appName,
          Provider: "",
        }),
      );
    }
    add("src/app.ts", appSource(features));
    add("vitest.config.mts", renderStub("project/vitest.config.stub"));
    add("vitest.e2e.config.mts", renderStub("project/vitest-e2e.config.stub"));
  }
  add("src/serve.ts", renderStub("project/serve.stub"));
  const pkg = packageJson(appName, features, minimal, database, module, aiProvider);
  add("package.json", pkg);
  if (pm === "pnpm") add("pnpm-workspace.yaml", pnpmWorkspace(features, database));
  add("tsconfig.json", renderStub("project/tsconfig.stub"));
  add(ENV_TYPES_FILE, envTypesFile(pluginPackages(JSON.parse(pkg))));
  add("tsconfig.build.json", renderStub("project/tsconfig.build.stub"));
  let gitignore = renderStub("project/gitignore.stub");
  let env = renderStub("project/env.stub");
  if (orm) {
    const url = orm.url.replace("{name}", kebabCase(appName).replace(/-/g, "_") || "app");
    env = env.replace(/\n*$/, "\n") + `\n# MeghORM: app.useMeghORM() and megh migrate connect with this.\nDATABASE_URL=${url}\n`;
    if (database === "sqlite") gitignore = gitignore.replace(/\n*$/, "\n") + "database.sqlite\n";
    add("src/database/migrations/.gitkeep", "");
    add("src/database/seeders/database.seeder.ts", renderEntrySeeder([]));
  }
  if (ai && aiProvider && aiProvider !== "none") {
    const { key, label } = AI_PROVIDER_SETUP[aiProvider];
    env = env.replace(/\n*$/, "\n") + `\n# ${label} API key for @Agent models (@meghjs/ai).\n${key}=\n`;
  }
  if (features.includes("assistant")) {
    add(".mcp.json", assistantMcpJson("mcpServers"));
    add(".vscode/mcp.json", assistantMcpJson("servers"));
  }
  add(".gitignore", gitignore);
  add(".env", env);
  add(
    "README.md",
    renderStub("project/readme.stub", {
      AppTitle: titleCase(appName) || appName,
      InstallCmd: installCommand(pm),
      DevCmd: devCommand(pm),
      TestRow: minimal ? "" : "| `test`      | Run unit tests |\n",
      Tree: minimal
        ? ""
        : "├── controllers/   # Route controllers\n├── services/      # Business logic\n├── config/        # App configuration\n",
      Views: inertia
        ? "views/\n└── app.megh.html  # HTML document for first visits (@vite, @inertia)\n" +
          `frontend/          # Browser code, built by Vite into public/build\n├── ${FRAMEWORKS[inertia].entry.padEnd(16)}# Inertia client entry\n├── css/\n└── pages/           # Page components (Results.Inertia('Home'))\n\n`
        : mvc
          ? "views/\n├── layouts/       # Page layouts (@extends)\n└── pages/         # Pages (Results.View('pages.home'))\n\n"
          : "",
    }),
  );

  // Instructions for coding agents; CLAUDE.md imports AGENTS.md for Claude Code.
  add(
    "AGENTS.md",
    renderAgentsMd({ name: kebabCase(appName) || "megh-app", pm, esm, minimal, mvc, inertia, orm: !!orm, ai }),
  );
  add("CLAUDE.md", CLAUDE_MD);

  return files;
}

/**
 * The API home route as an LLM tool (`ai` feature): an example `@Tool`, tagged
 * `public` so `app.useMcp({ tools: { tags: ['public'] } })` serves it.
 */
function withHomeTool(controller: string): string {
  return controller
    .replace("from '@meghjs/core';\n", "from '@meghjs/core';\nimport { Tool } from '@meghjs/ai';\n")
    .replace(
      "  @Get()\n",
      "  @Get()\n  @Tool({ description: 'Say hello. Returns a greeting, to check the API is up.', tags: ['public'] })\n",
    );
}

/**
 * The Megh MCP server (@meghjs/mcp) for coding assistants: `.mcp.json`
 * (Claude Code, Cursor) uses `mcpServers`, `.vscode/mcp.json` uses `servers`.
 */
function assistantMcpJson(key: "mcpServers" | "servers"): string {
  // VS Code may start servers outside the project, so it passes the folder.
  const args = key === "servers" ? ["megh-mcp", "${workspaceFolder}"] : ["megh-mcp"];
  const server = { type: "stdio", command: "npx", args };
  return JSON.stringify({ [key]: { megh: server } }, null, 2) + "\n";
}

export type SummaryInput = {
  appName: string;
  /** The project folder, relative to where `megh new` runs. */
  location: string;
  answers: Answers;
  skipInstall: boolean;
  skipGit: boolean;
  /** --force into a folder that already has files. */
  overwriting: boolean;
};

/** The confirmation `megh new` shows before it writes anything: the choices, not the packages. */
export function newProjectSummary(s: SummaryInput): string {
  const { answers } = s;
  const label = (name: string) => `  ${c.dim(name.padEnd(18))}`;
  const on = (yes: boolean) => (yes ? c.green("yes") : c.dim("no"));

  const type = appTypeLabel(answers.appType, answers.inertia);
  const has = (f: Feature) => answers.features.includes(f);
  const detail = (yes: boolean, text?: string) => (yes && text ? `${on(true)} ${c.dim(`(${text})`)}` : on(yes));
  const orm = detail(has("orm"), answers.database && DATABASE_LABELS[answers.database]);
  const provider = answers.aiProvider;
  const ai = detail(has("ai"), provider && (provider === "none" ? "tools only, no LLM SDK" : AI_PROVIDER_SETUP[provider].label.replace(/ \(.*\)$/, "")));
  const then = [...(s.skipGit ? [] : ["git init"]), s.skipInstall ? "skip install" : installCommand(answers.pm)];

  return [
    c.bold(c.cyan("  Ready to create your project")),
    `  ${"─".repeat(40)}`,
    `${label("Name")}${c.bold(s.appName)}`,
    `${label("Folder")}${s.location}${s.overwriting ? c.yellow("  (not empty: existing files may be overwritten)") : ""}`,
    `${label("App type")}${type}`,
    `${label("Module system")}${answers.module === "esm" ? "ESM" : "CommonJS"}`,
    `${label("Package manager")}${answers.pm}`,
    "",
    `${label("OpenAPI docs")}${on(has("openapi"))}`,
    `${label("CORS")}${on(has("cors"))}`,
    `${label("MeghORM")}${orm}`,
    `${label("AI")}${ai}`,
    `${label("MCP server")}${detail(has("mcp"), "/mcp")}`,
    `${label("Coding assistant")}${detail(has("assistant"), ".mcp.json")}`,
    "",
    `${label("Then")}${then.join(", ")}`,
  ].join("\n");
}
