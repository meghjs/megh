import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { doctor, runChecks } from "../src/commands/doctor";
import { createApplication } from "../src/commands/new";
import { envTypesDrift, envTypesFile, syncEnvTypes } from "../src/utils/env-types";

let tmp: string;
const file = () => path.join(tmp, "megh-env.d.ts");
const read = (root = tmp) => fs.readFileSync(path.join(root, "megh-env.d.ts"), "utf8");
const pkg = (dependencies: Record<string, string>, devDependencies = {}) =>
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "x", dependencies, devDependencies }));

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-env-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("megh-env.d.ts (#265)", () => {
  it("lists the plugins of a new app", async () => {
    const root = await createApplication("shop", {
      cwd: tmp,
      yes: true,
      skipInstall: true,
      skipGit: true,
      features: ["orm", "ai"],
    });
    expect(read(root).match(/types="[^"]+"/g)).toEqual(['types="@meghjs/ai"', 'types="@meghjs/orm"']);
    expect(envTypesDrift(root)).toBeNull();
  });

  it("is rewritten from package.json", () => {
    pkg({ "@meghjs/core": "1", "@meghjs/orm": "1" }, { "@meghjs/cli": "1", "@meghjs/mcp": "1" });
    fs.writeFileSync(file(), envTypesFile(["@meghjs/data"]));
    expect(syncEnvTypes(tmp)).toBe(true);
    expect(read()).toBe(envTypesFile(["@meghjs/orm"]));
    expect(syncEnvTypes(tmp)).toBe(false);
  });

  it("takes in an installed @meghjs package that declares a plugin", () => {
    pkg({ "@meghjs/later": "1" });
    const dir = path.join(tmp, "node_modules", "@meghjs", "later");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "@meghjs/later", megh: { plugin: "./p.js" } }));
    fs.writeFileSync(file(), envTypesFile([]));
    syncEnvTypes(tmp);
    expect(read()).toContain('types="@meghjs/later"');
  });

  it("leaves a hand-written file alone, and a project that has none", () => {
    pkg({ "@meghjs/orm": "1" });
    expect(syncEnvTypes(tmp)).toBe(false);
    expect(fs.existsSync(file())).toBe(false);
    fs.writeFileSync(file(), '/// <reference types="vite/client" />\n');
    expect(syncEnvTypes(tmp)).toBe(false);
    expect(read()).toBe('/// <reference types="vite/client" />\n');
    expect(vi.mocked(console.warn).mock.calls.join()).toContain('Add: /// <reference types="@meghjs/orm" />');
  });

  it("is checked and repaired by megh doctor", async () => {
    pkg({ "@meghjs/oauth": "1" });
    fs.writeFileSync(file(), envTypesFile([]));
    const check = () => runChecks(tmp).find((c) => c.name === "megh-env.d.ts");
    expect(check()).toMatchObject({ status: "warn", detail: "doesn't load the types of @meghjs/oauth" });
    vi.stubEnv("MEGH_NO_UPDATE_CHECK", "1");
    await doctor(tmp);
    vi.unstubAllEnvs();
    expect(check()).toBeUndefined();
    expect(read()).toContain('types="@meghjs/oauth"');
  });
});
