import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { runCli } from "../src/program";
import { makeFeature } from "../src/generators/feature";
import { makeController, makeService, makeTask, makeWorker } from "../src/generators/make";

let tmp: string;
let info: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-cli-feature-"));
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "x" }));
  info = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const read = (...p: string[]) => fs.readFileSync(path.join(tmp, ...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(tmp, ...p));
const logged = () => info.mock.calls.flat().join("\n");
const writeApp = (source: string) => {
  fs.mkdirSync(path.join(tmp, "src"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "src", "app.ts"), source);
};
const feature = () => read("src", "features", "billing", "billing.feature.ts");

const APP = `import { Megh } from '@meghjs/core';
import { HomeController } from './controllers/home.controller';

const app = Megh.createApplication();

app.useControllers([HomeController]);

export default app;
`;

describe("make:feature", () => {
  it("writes the feature, its controller and tests", () => {
    makeFeature("Billing", { cwd: tmp, register: false });
    expect(feature()).toBe(`import { Megh } from '@meghjs/core';
import { BillingController } from './billing.controller';

const billingFeature = Megh.createFeature('billing');

billingFeature
  .usePrefix('/billing')
  .useControllers([BillingController]);

export default billingFeature;
`);
    const controller = read("src", "features", "billing", "billing.controller.ts");
    expect(controller).toContain("@Controller('/')");
    expect(controller).toContain("export class BillingController {");

    const spec = read("src", "features", "billing", "billing.feature.spec.ts");
    expect(spec).toContain("import billingFeature from './billing.feature';");
    expect(spec).toContain("MeghTest.createTestApplication({ features: [billingFeature] })");
    expect(spec).toContain("await http.get('/billing')");
    expect(exists("src", "features", "billing", "billing.controller.spec.ts")).toBe(true);
  });

  it("strips a Feature suffix and kebab-cases the name", () => {
    makeFeature("UserProfileFeature", { cwd: tmp, register: false });
    const source = read("src", "features", "user-profile", "user-profile.feature.ts");
    expect(source).toContain("const userProfileFeature = Megh.createFeature('user-profile');");
    expect(source).toContain(".usePrefix('/user-profile')");
  });

  it("rejects nested names and an existing feature", () => {
    expect(() => makeFeature("admin/billing", { cwd: tmp })).toThrow(/directly in src\/features/);
    makeFeature("billing", { cwd: tmp, register: false });
    expect(() => makeFeature("billing", { cwd: tmp })).toThrow(/already exists/);
  });

  it("skips tests with notest", () => {
    makeFeature("billing", { cwd: tmp, notest: true, register: false });
    expect(exists("src", "features", "billing", "billing.feature.spec.ts")).toBe(false);
  });
});

describe("make:feature registers the feature in src/app.ts", () => {
  it("adds app.useFeatures() before useControllers, with an import", () => {
    writeApp(APP);
    makeFeature("billing", { cwd: tmp });
    const app = read("src", "app.ts");
    expect(app).toContain(
      "import { HomeController } from './controllers/home.controller';\n" +
        "import billingFeature from './features/billing/billing.feature';\n",
    );
    expect(app).toContain("app.useFeatures([billingFeature]);\n\napp.useControllers([HomeController]);");
  });

  it("appends to an existing useFeatures list", () => {
    writeApp(APP.replace("app.useControllers", "app.useFeatures([usersFeature]);\napp.useControllers"));
    makeFeature("billing", { cwd: tmp });
    expect(read("src", "app.ts")).toContain("app.useFeatures([usersFeature, billingFeature]);");
  });

  it("leaves an app that scans for features alone", () => {
    const source = APP.replace("app.useControllers", "app.useFeatures({ auto: true });\napp.useControllers");
    writeApp(source);
    makeFeature("billing", { cwd: tmp });
    expect(read("src", "app.ts")).toBe(source);
    expect(logged()).toContain("useFeatures({ auto: true })");
  });

  it("keeps the app's quote style", () => {
    writeApp(APP.replace(/'/g, '"'));
    makeFeature("billing", { cwd: tmp });
    expect(read("src", "app.ts")).toContain('import billingFeature from "./features/billing/billing.feature";');
  });

  it("keeps CRLF line endings", () => {
    writeApp(APP.replace(/\n/g, "\r\n"));
    makeFeature("billing", { cwd: tmp });
    const app = read("src", "app.ts");
    expect(app).toContain(
      "import { HomeController } from './controllers/home.controller';\r\n" +
        "import billingFeature from './features/billing/billing.feature';\r\n",
    );
    expect(app.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("doesn't touch the app with register: false", () => {
    writeApp(APP);
    makeFeature("billing", { cwd: tmp, register: false });
    expect(read("src", "app.ts")).toBe(APP);
  });
});

describe("--feature on other generators", () => {
  beforeEach(() => {
    makeFeature("billing", { cwd: tmp, register: false });
  });

  it("puts a controller in the feature, with a route relative to its prefix", () => {
    makeController("invoice", { cwd: tmp, feature: "billing" });
    const controller = read("src", "features", "billing", "invoices.controller.ts");
    expect(controller).toContain("@Controller('/invoices')");
    expect(feature()).toContain("import { InvoicesController } from './invoices.controller';");
    expect(feature()).toContain(".useControllers([BillingController, InvoicesController]);");
  });

  it("adds tasks and workers to the feature", () => {
    makeTask("SendReminders", { cwd: tmp, feature: "billing" });
    makeWorker("Payment", { cwd: tmp, feature: "billing" });
    expect(exists("src", "features", "billing", "send-reminders.task.ts")).toBe(true);
    expect(feature()).toContain("billingFeature.useScheduler([SendRemindersTask]);");
    expect(feature()).toContain("billingFeature.useWorkers([PaymentWorker]);");
    expect(feature()).toContain("import { SendRemindersTask } from './send-reminders.task';");
    expect(feature()).toMatch(/useWorkers\(\[PaymentWorker\]\);\n\nexport default billingFeature;/);
  });

  it("puts a service in the feature without registering it", () => {
    const before = feature();
    makeService("invoice", { cwd: tmp, feature: "billing" });
    expect(exists("src", "features", "billing", "invoice.service.ts")).toBe(true);
    expect(feature()).toBe(before);
  });

  it("keeps nested names and --root inside the feature", () => {
    makeService("admin/invoice", { cwd: tmp, feature: "billing" });
    makeService("ledger", { cwd: tmp, feature: "billing", root: "domain" });
    expect(exists("src", "features", "billing", "admin", "invoice.service.ts")).toBe(true);
    expect(exists("src", "features", "billing", "domain", "ledger.service.ts")).toBe(true);
  });

  it("leaves type folders for files outside a feature", () => {
    makeService("invoice", { cwd: tmp });
    expect(exists("src", "services", "invoice.service.ts")).toBe(true);
  });

  it("fails for a feature that doesn't exist", () => {
    expect(() => makeController("invoice", { cwd: tmp, feature: "shipping" })).toThrow(
      /Feature "shipping" not found.*megh make:feature shipping/,
    );
  });

  it("doesn't register a controller twice", () => {
    makeController("invoice", { cwd: tmp, feature: "billing" });
    makeController("invoice", { cwd: tmp, feature: "billing", force: true });
    expect(feature().match(/InvoicesController/g)).toHaveLength(2); // import + list
  });
});

describe("megh make:feature", () => {
  it("runs from the command line, with --feature on make:controller", async () => {
    writeApp(APP);
    expect(await runCli(["make:feature", "billing", "-y"], { cwd: tmp })).toBe(0);
    expect(await runCli(["make:controller", "invoice", "--feature", "billing", "-y"], { cwd: tmp })).toBe(0);
    expect(read("src", "app.ts")).toContain("app.useFeatures([billingFeature]);");
    expect(feature()).toContain("InvoicesController");
  });
});
