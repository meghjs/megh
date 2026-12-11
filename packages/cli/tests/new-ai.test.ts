import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { createApplication } from "../src/commands/new";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-new-ai-"));
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubEnv("MEGH_SKIP_GIT", "1");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const read = (...p: string[]) => fs.readFileSync(path.join(tmp, ...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(tmp, ...p));
const pkgOf = (name: string) => JSON.parse(read(name, "package.json"));
const make = (name: string, opts: Record<string, unknown>) =>
  createApplication(name, { cwd: tmp, yes: true, skipInstall: true, ...opts });

describe("new --features ai", () => {
  it("installs @meghjs/ai with the Anthropic SDK by default, and makes the home route a tool", async () => {
    await make("bot", { features: ["ai"] });
    const pkg = pkgOf("bot");
    expect(pkg.dependencies["@meghjs/ai"]).toMatch(/^\^\d/);
    expect(pkg.dependencies["@anthropic-ai/sdk"]).toBeDefined();
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeUndefined();
    expect(read("bot", ".env")).toMatch(/^ANTHROPIC_API_KEY=$/m);

    const home = read("bot", "src", "controllers", "home.controller.ts");
    expect(home).toContain("import { Tool } from '@meghjs/ai';");
    expect(home).toMatch(/@Get\(\)\n\s+@Tool\(\{ description: '[^']+', tags: \['public'\] \}\)\n\s+sayHello/);
    expect(read("bot", "src", "app.ts")).not.toContain("useMcp");
    expect(read("bot", "AGENTS.md")).toContain("`@Tool()` routes are callable by LLMs");
  });

  it("--ai-provider picks the SDK and its key, and turns ai on", async () => {
    await make("oai", { aiProvider: "openai" });
    expect(pkgOf("oai").dependencies.openai).toBeDefined();
    expect(pkgOf("oai").dependencies["@meghjs/ai"]).toBeDefined();
    expect(read("oai", ".env")).toMatch(/^OPENAI_API_KEY=$/m);

    await make("bare", { features: ["ai"], aiProvider: "none" });
    expect(pkgOf("bare").dependencies["@anthropic-ai/sdk"]).toBeUndefined();
    expect(read("bare", ".env")).not.toContain("API_KEY");
  });

  it("rejects an unknown provider, and --ai-provider with --minimal", async () => {
    await expect(make("bad", { aiProvider: "gemini" })).rejects.toThrow(/Unknown AI provider "gemini"/);
    await expect(make("bad2", { aiProvider: "openai", minimal: true })).rejects.toThrow(/--minimal/);
    expect(exists("bad")).toBe(false);
  });

  it("leaves MVC and Inertia home routes alone", async () => {
    await make("site", { features: ["ai"], mvc: true });
    expect(read("site", "src", "controllers", "home.controller.ts")).not.toContain("@Tool");
  });
});

describe("new --features mcp", () => {
  it("serves public tools at /mcp, with the MCP SDK, and turns ai on", async () => {
    await make("srv", { features: ["mcp"] });
    const pkg = pkgOf("srv");
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeDefined();
    expect(pkg.dependencies["@meghjs/ai"]).toBeDefined();
    const app = read("srv", "src", "app.ts");
    expect(app).toContain("import '@meghjs/ai';");
    expect(app).toContain("app.useMcp({ tools: { tags: ['public'] } });");
    expect(app.indexOf("useMcp")).toBeLessThan(app.indexOf("useControllers"));
  });

  it("keeps the import working in an ESM project", async () => {
    await make("esm-srv", { features: ["mcp"], module: "esm" });
    expect(read("esm-srv", "src", "app.ts")).toContain("import '@meghjs/ai';");
  });
});

describe("new --features assistant", () => {
  it("writes the Megh MCP server config for Claude Code and VS Code, with @meghjs/mcp as a dev dependency", async () => {
    await make("dev", { features: ["assistant"] });
    expect(pkgOf("dev").devDependencies["@meghjs/mcp"]).toMatch(/^\^\d/);
    expect(pkgOf("dev").dependencies["@meghjs/ai"]).toBeUndefined();
    expect(JSON.parse(read("dev", ".mcp.json"))).toEqual({
      mcpServers: { megh: { type: "stdio", command: "npx", args: ["megh-mcp"] } },
    });
    expect(JSON.parse(read("dev", ".vscode", "mcp.json"))).toEqual({
      servers: { megh: { type: "stdio", command: "npx", args: ["megh-mcp", "${workspaceFolder}"] } },
    });
  });

  it("is off by default", async () => {
    await make("plain", {});
    expect(exists("plain", ".mcp.json")).toBe(false);
    expect(pkgOf("plain").devDependencies["@meghjs/mcp"]).toBeUndefined();
  });
});
