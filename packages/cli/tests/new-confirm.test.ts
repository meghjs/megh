import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

// Answers for `megh new`'s questions, by question name, used in order.
const queue: Array<Record<string, unknown>> = [];
const asked: Array<{ name: string; default?: unknown; choices?: unknown }> = [];
vi.mock("inquirer", () => ({
  default: {
    prompt: vi.fn(async (questions: Array<{ name: string; default?: unknown; choices?: unknown }>) => {
      const q = questions[0];
      asked.push(q);
      const next = queue.shift();
      if (!next || !(q.name in next)) throw new Error(`Unexpected question "${q.name}"`);
      return next;
    }),
  },
}));

import { createApplication, newProjectSummary, type Answers } from "../src/commands/new";

let tmp: string;
let logged: string[];
const tty = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-new-confirm-"));
  logged = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logged.push(a.join(" ")));
  for (const m of ["warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubEnv("MEGH_SKIP_GIT", "1");
  vi.stubEnv("NO_COLOR", "1");
  queue.length = 0;
  asked.length = 0;
});

afterEach(() => {
  process.stdin.isTTY = tty.stdin;
  process.stdout.isTTY = tty.stdout;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function terminal() {
  process.stdin.isTTY = true;
  process.stdout.isTTY = true;
}

describe("megh new confirmation", () => {
  it("shows the choices: app type, module system, package manager and each feature", () => {
    const answers: Answers = {
      appType: "inertia",
      inertia: "react",
      pm: "pnpm",
      module: "esm",
      features: ["openapi", "orm"],
      database: "postgres",
    };
    const summary = newProjectSummary({
      appName: "shop",
      location: "shop",
      answers,
      skipInstall: false,
      skipGit: false,
      overwriting: false,
    });
    expect(summary).toMatch(/Name\s+shop/);
    expect(summary).toMatch(/App type\s+MVC \+ Inertia \+ React\n/);
    expect(summary).toMatch(/Module system\s+ESM/);
    expect(summary).toMatch(/Package manager\s+pnpm/);
    expect(summary).toMatch(/OpenAPI docs\s+yes/);
    expect(summary).toMatch(/CORS\s+no/);
    expect(summary).toMatch(/MeghORM\s+yes \(PostgreSQL\)/);
    expect(summary).toMatch(/AI\s+no/);
    expect(summary).toMatch(/MCP server\s+no/);
    expect(summary).toMatch(/Coding assistant\s+no/);
    expect(summary).toMatch(/Then\s+git init, pnpm install/);
    // Only choices: no package or file lists.
    expect(summary).not.toContain("@fastify");
    expect(summary).not.toContain("package.json");
  });

  it("says when install and git are skipped and when files may be overwritten", () => {
    const summary = newProjectSummary({
      appName: "tiny",
      location: ".",
      answers: { appType: "minimal", pm: "npm", module: "commonjs", features: [] },
      skipInstall: true,
      skipGit: true,
      overwriting: true,
    });
    expect(summary).toMatch(/App type\s+Minimal/);
    expect(summary).toMatch(/Module system\s+CommonJS/);
    expect(summary).toMatch(/MeghORM\s+no/);
    expect(summary).toContain("existing files may be overwritten");
    expect(summary).toMatch(/Then\s+skip install/);
    expect(summary).not.toContain("git init");
  });

  it("shows the summary in a terminal, then creates the project", async () => {
    terminal();
    queue.push({ pm: "npm" }, { module: "commonjs" }, { features: ["cors"] }, { action: "create" });
    const root = await createApplication("app", { cwd: tmp, skipInstall: true, mvc: true });
    const summary = logged.find((l) => l.includes("Ready to create your project"))!;
    expect(summary).toMatch(/App type\s+MVC \+ views\n/);
    expect(summary).toMatch(/CORS\s+yes/);
    expect(fs.existsSync(path.join(root, "views", "layouts", "app.megh.html"))).toBe(true);
  });

  it("shows the AI provider, the MCP server and the coding assistant", () => {
    const summary = newProjectSummary({
      appName: "bot",
      location: "bot",
      answers: {
        appType: "api",
        pm: "npm",
        module: "commonjs",
        features: ["ai", "mcp", "assistant"],
        aiProvider: "openai",
      },
      skipInstall: false,
      skipGit: false,
      overwriting: false,
    });
    expect(summary).toMatch(/App type\s+Web API\n/);
    expect(summary).toMatch(/AI\s+yes \(OpenAI\)/);
    expect(summary).toMatch(/MCP server\s+yes \(\/mcp\)/);
    expect(summary).toMatch(/Coding assistant\s+yes \(\.mcp\.json\)/);
  });

  it("asks for the LLM provider when ai is picked, and turns ai on for mcp", async () => {
    terminal();
    queue.push({ appType: "api" }, { pm: "npm" }, { module: "commonjs" }, { features: ["mcp"] });
    queue.push({ aiProvider: "none" }, { action: "create" });
    const root = await createApplication("tools", { cwd: tmp, skipInstall: true });
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.dependencies["@meghjs/ai"]).toBeDefined();
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeDefined();
    expect(pkg.dependencies["@anthropic-ai/sdk"]).toBeUndefined();
    expect(pkg.dependencies.openai).toBeUndefined();
    const summary = logged.find((l) => l.includes("Ready to create your project"))!;
    expect(summary).toMatch(/AI\s+yes \(tools only, no LLM SDK\)/);
  });

  it("cancels without writing anything", async () => {
    terminal();
    queue.push({ appType: "api" }, { pm: "npm" }, { module: "commonjs" }, { features: ["openapi"] }, { action: "cancel" });
    await expect(createApplication("nope", { cwd: tmp, skipInstall: true })).rejects.toThrow(/Cancelled/);
    expect(fs.existsSync(path.join(tmp, "nope"))).toBe(false);
  });

  it("goes back to the questions, with the earlier answers as defaults", async () => {
    terminal();
    queue.push({ appType: "inertia:svelte" }, { pm: "yarn" }, { module: "esm" }, { features: ["cors"] });
    queue.push({ action: "back" });
    queue.push({ appType: "mvc" }, { pm: "pnpm" }, { module: "commonjs" }, { features: ["openapi", "orm"] });
    queue.push({ database: "mysql" }, { action: "create" });
    const root = await createApplication("again", { cwd: tmp, skipInstall: true });

    const second = asked.slice(5);
    expect(second.map((q) => q.name)).toEqual(["appType", "pm", "module", "features", "database", "action"]);
    expect(second[0].default).toBe("inertia:svelte");
    expect(second[1].default).toBe("yarn");
    expect(second[2].default).toBe("esm");
    const checked = (second[3].choices as Array<{ value: string; checked: boolean }>)
      .filter((c) => c.checked)
      .map((c) => c.value);
    expect(checked).toEqual(["cors"]);

    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.type).toBeUndefined();
    expect(pkg.dependencies.mysql2).toBeDefined();
    expect(fs.existsSync(path.join(root, "pnpm-workspace.yaml"))).toBe(true);
    // The second app type won: MVC views, no Inertia frontend.
    expect(fs.existsSync(path.join(root, "views", "layouts", "app.megh.html"))).toBe(true);
    expect(fs.existsSync(path.join(root, "frontend"))).toBe(false);
  });

  it("offers each app type, with Inertia per framework", async () => {
    terminal();
    queue.push({ appType: "inertia:react" }, { pm: "npm" }, { module: "commonjs" }, { features: [] });
    queue.push({ action: "create" });
    const root = await createApplication("web", { cwd: tmp, skipInstall: true });
    const names = (asked[0].choices as Array<{ name: string; value: string }>).map((c) => c.name.split(" (")[0]);
    expect(names).toEqual([
      "Web API",
      "MVC + views",
      "MVC + Inertia + Vue",
      "MVC + Inertia + React",
      "MVC + Inertia + Svelte",
      "Minimal",
    ]);
    const summary = logged.find((l) => l.includes("Ready to create your project"))!;
    expect(summary).toMatch(/App type\s+MVC \+ Inertia \+ React\n/);
    expect(fs.existsSync(path.join(root, "frontend", "pages", "Home.tsx"))).toBe(true);
  });

  it("skips the feature questions for a minimal app", async () => {
    terminal();
    queue.push({ appType: "minimal" }, { pm: "npm" }, { module: "commonjs" }, { action: "create" });
    const root = await createApplication("tiny", { cwd: tmp, skipInstall: true });
    expect(asked.map((q) => q.name)).toEqual(["appType", "pm", "module", "action"]);
    expect(fs.existsSync(path.join(root, "src", "controllers"))).toBe(false);
  });

  it("turns on security headers in every kind of app", async () => {
    const kinds = { api: {}, mini: { minimal: true }, web: { mvc: true }, spa: { inertia: "vue" } } as const;
    for (const [name, opts] of Object.entries(kinds)) {
      const root = await createApplication(name, { cwd: tmp, skipInstall: true, yes: true, ...opts });
      const app = fs.readFileSync(path.join(root, "src", "app.ts"), "utf8");
      expect(app.match(/^app\.useSecurityHeaders\(\);$/gm), name).toHaveLength(1);
    }
  });

  it("asks again even for choices given as flags", async () => {
    terminal();
    queue.push({ action: "back" }, { appType: "api" }, { pm: "npm" }, { module: "commonjs" }, { features: [] });
    queue.push({ action: "create" });
    await createApplication("flags", {
      cwd: tmp,
      skipInstall: true,
      inertia: "react",
      pm: "yarn",
      module: "esm",
      features: ["cors"],
    });
    expect(asked[0].name).toBe("action"); // every choice came from flags
    expect(asked[1].default).toBe("inertia:react");
    expect(asked[2].default).toBe("yarn");
    expect(asked[3].default).toBe("esm");
  });

  it("does not ask with --yes", async () => {
    terminal();
    await createApplication("quick", { cwd: tmp, skipInstall: true, yes: true });
    expect(asked).toEqual([]);
    expect(logged.some((l) => l.includes("Ready to create"))).toBe(false);
  });
});
