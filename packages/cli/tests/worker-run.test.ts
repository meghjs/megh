/**
 * megh worker:run: loads the app, runs its onInit hooks and starts only the
 * workers asked for, without the HTTP server. The project is made inside the
 * repo so it loads the workspace's built @meghjs/core.
 */
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { workerRun } from "../src/commands/worker-run";
import { CliError } from "../src/errors";

let root: string;
const events = () => path.join(root, "events.log");
const seen = () => (fs.existsSync(events()) ? fs.readFileSync(events(), "utf8").trim().split("\n") : []);

const write = (file: string, content: string) => {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
};

// Each worker records that it started, then shuts the app down so the process exits.
const worker = (cls: string, queue: string) => `import fs from "fs";
import { MeghWorker, MeghWorkerBase } from "@meghjs/core";
@MeghWorker({ queue: "${queue}", transport: "memory" })
export class ${cls} extends MeghWorkerBase {
  async process() {}
  start() {
    fs.appendFileSync(process.env.EVENTS!, "start:${cls}\\n");
    setTimeout(async () => {
      const { default: app } = require("../app");
      await app.close();
      process.exit(0);
    }, 50);
    return super.start();
  }
}
`;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(__dirname, ".worker-run-"));
  write("package.json", JSON.stringify({ name: "worker-app" }));
  write("src/workers/email.worker.ts", worker("EmailWorker", "email"));
  write("src/workers/report.worker.ts", worker("ReportWorker", "reports"));
  write(
    "src/app.ts",
    `import fs from "fs";
import { Megh } from "@meghjs/core";
import { EmailWorker } from "./workers/email.worker";
const app = Megh.createApplication();
app.onInit(() => { fs.appendFileSync(process.env.EVENTS!, "init\\n"); });
app.onReady(() => { fs.appendFileSync(process.env.EVENTS!, "ready\\n"); });
app.onClose(() => { fs.appendFileSync(process.env.EVENTS!, "close\\n"); });
app.useWorker([EmailWorker]);
export default app;
`,
  );
  process.env.EVENTS = events();
});

beforeEach(() => fs.rmSync(events(), { force: true }));

afterAll(() => {
  delete process.env.EVENTS;
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

describe("megh worker:run", () => {
  it("runs the app's workers after its onInit hooks, without onReady", async () => {
    expect(await workerRun([], { cwd: root })).toBe(0);
    expect(seen()).toEqual(["init", "start:EmailWorker", "close"]);
  }, 60_000);

  it("runs only the worker named, by queue name, even one the app doesn't register", async () => {
    expect(await workerRun(["reports"], { cwd: root })).toBe(0);
    expect(seen()).toEqual(["init", "start:ReportWorker", "close"]);
  }, 60_000);

  it("fails for a name no worker has", async () => {
    expect(await workerRun(["Nope"], { cwd: root })).toBe(1);
    expect(seen()).toEqual([]);
  }, 60_000);

  it("needs the app module", async () => {
    await expect(workerRun([], { cwd: root, app: "missing" })).rejects.toThrow(CliError);
    await expect(workerRun([], { cwd: root, build: true })).rejects.toThrow(/megh build/);
  });
});
