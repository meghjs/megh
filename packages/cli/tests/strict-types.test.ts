// New apps are strict and type-check their tests (#270): everything the
// generators write has to pass `tsc --noEmit` there.
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApplication, type NewOptions } from "../src/commands/new";
import { scaffoldAuth } from "../src/generators/auth";
import { makeFeature } from "../src/generators/feature";
import { makeEvent, makeListener, makeMigration, makeModel, makeResource, makeService } from "../src/generators/make";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const TSC_BIN = path.join(REPO_ROOT, "node_modules", "typescript", "bin", "tsc");

// Inside the workspace, so @meghjs/* resolve from the repo's node_modules.
let workDir: string;

beforeAll(() => {
  workDir = fs.mkdtempSync(path.join(REPO_ROOT, ".tmp-strict-"));
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(workDir, { recursive: true, force: true });
});

const create = (name: string, options: NewOptions) =>
  createApplication(name, { cwd: workDir, yes: true, skipInstall: true, skipGit: true, ...options });

function typecheck(root: string, config = "tsconfig.json"): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [TSC_BIN, "--noEmit", "-p", path.join(root, config)], { cwd: root });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code, output }));
  });
}

describe("strict type-checking in new apps", () => {
  it("passes for each app type", async () => {
    const roots = [
      await create("api", { features: ["openapi", "cors", "orm", "ai", "mcp"], database: "sqlite" }),
      await create("mvc", { mvc: true }),
      await create("minimal", { minimal: true }),
    ];
    const results = await Promise.all(roots.map((root) => typecheck(root)));
    for (const { code, output } of results) expect(code, output).toBe(0);
  });

  it("passes for generated code, and checks test/ but doesn't build it", async () => {
    const root = await create("generated", { features: ["openapi", "orm"], database: "sqlite" });
    makeMigration("create_posts_table", { cwd: root });
    makeModel("post", { cwd: root });
    makeResource("post", { cwd: root });
    makeService("billing", { cwd: root });
    makeEvent("SignedUp", { cwd: root });
    makeListener("Welcome", { cwd: root, event: "SignedUp" });
    makeFeature("shop", { cwd: root });
    await scaffoldAuth({ cwd: root, strategy: "both", roles: "multiple", permissions: true, passwordReset: true, verifyEmail: true } as never);
    // A real app has @types/jsonwebtoken; `npm run smoke` checks with it.
    fs.writeFileSync(path.join(root, "src", "jwt.d.ts"), "declare module 'jsonwebtoken' {\n  export type SignOptions = { expiresIn?: any };\n  export const sign: any;\n  export const verify: any;\n}\n");
    const good = await typecheck(root);
    expect(good.output).toBe("");

    fs.mkdirSync(path.join(root, "test"), { recursive: true });
    fs.writeFileSync(path.join(root, "test", "app.e2e-spec.ts"), "export const n: number = 'text';\n");
    const [app, build] = await Promise.all([typecheck(root), typecheck(root, "tsconfig.build.json")]);
    expect(app.output).toMatch(/app\.e2e-spec\.ts.*TS2322/);
    expect(build.output).toBe("");
  });
});
