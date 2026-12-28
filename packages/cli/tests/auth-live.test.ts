// Runs the tests `scaffold:auth` generates, against the app it generates:
// refresh and reuse, logout, password reset and email verification.
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApplication } from "../src/commands/new";
import { migrate } from "../src/commands/migrate";
import { scaffoldAuth } from "../src/generators/auth";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const VITEST_BIN = path.join(REPO_ROOT, "node_modules", "vitest", "vitest.mjs");

// Inside the workspace, so packages resolve from the repo's node_modules.
let workDir: string;

beforeAll(() => {
  workDir = fs.mkdtempSync(path.join(REPO_ROOT, ".tmp-auth-live-"));
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(workDir, { recursive: true, force: true });
});

it("the generated auth tests pass", async () => {
  const root = await createApplication("auth-live", {
    cwd: workDir,
    yes: true,
    skipInstall: true,
    skipGit: true,
    features: ["orm"],
    database: "sqlite",
  });
  await scaffoldAuth({ cwd: root, strategy: "both", passwordReset: true, verifyEmail: true, skipInstall: true });
  await migrate({ cwd: root });

  // The test run is a process of its own: it must not inherit this one's Vitest.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("VITEST")));
  const { code, output } = await new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn(process.execPath, [VITEST_BIN, "run", "--config", "vitest.e2e.config.mts"], { cwd: root, env });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code, output }));
  });
  expect(code, output).toBe(0);
  expect(output).toMatch(/14 passed/);
}, 120_000);
