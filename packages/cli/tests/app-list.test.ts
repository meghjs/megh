/**
 * event:list, listener:list, queue:list, worker:list, task:list,
 * feature:list and agent:list. The project is made inside the repo so its
 * files load the workspace's built @meghjs/core and @meghjs/ai.
 */
import fs from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { appList, formatList, formatMs, inspectApp, listenerEventFromSource, type AppInventory } from "../src/commands/app-list";

let root: string;
let inv: AppInventory;

const write = (file: string, content: string) => {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
};

beforeAll(() => {
  root = fs.mkdtempSync(path.join(__dirname, ".app-list-"));
  write("package.json", JSON.stringify({ name: "list-app" }));
  write(
    "src/events/user-created.event.ts",
    `import { MeghEvent } from "@meghjs/core";
export class UserCreatedEvent extends MeghEvent<{ id: number }> {}
`,
  );
  write(
    "src/events/order-placed.event.ts",
    `import { DistributedEvent, MeghEvent } from "@meghjs/core";
@DistributedEvent("shop.order.placed")
export class OrderPlacedEvent extends MeghEvent<{ id: number }> {}
`,
  );
  write(
    "src/listeners/send-welcome.listener.ts",
    `import { AppService, MeghEventListener } from "@meghjs/core";
import { UserCreatedEvent } from "../events/user-created.event";
@AppService
export class SendWelcomeListener extends MeghEventListener<UserCreatedEvent> {
  async handler() {}
}
`,
  );
  write(
    "src/listeners/reserve-stock.listener.ts",
    `import { Listener } from "@meghjs/core";
import { OrderPlacedEvent } from "../events/order-placed.event";
@Listener(OrderPlacedEvent, { group: "inventory" })
export class ReserveStockListener {
  async handler() {}
}
@Listener(OrderPlacedEvent, { broadcast: true })
export class RefreshStockCacheListener {
  async handler() {}
}
`,
  );
  write(
    "src/queues/email.queue.ts",
    `import { JobHandler, MeghQueue, Queue } from "@meghjs/core";
@Queue({ name: "email", transport: "memory", worker: { concurrency: 3 } })
export class EmailQueue extends MeghQueue {
  @JobHandler("welcome") async welcome() {}
  @JobHandler("reset") async reset() {}
}
@Queue({ name: "report", worker: false })
export class ReportProducer extends MeghQueue {}
`,
  );
  write(
    "src/workers/payment.worker.ts",
    `import { MeghWorker, MeghWorkerBase } from "@meghjs/core";
@MeghWorker({ queue: "payments", concurrency: 5 })
export class PaymentWorker extends MeghWorkerBase {
  async process() {}
}
`,
  );
  write(
    "src/tasks/cleanup.task.ts",
    `import { Cron, Interval, ScheduledTask, Timeout } from "@meghjs/core";
@ScheduledTask()
export class CleanupTask {
  @Cron("0 3 * * *", { timezone: "Asia/Dhaka" }) nightly() {}
  @Interval(90000, { name: "poll", perInstance: true }) poll() {}
  @Timeout(5000, { disabled: true }) warmUp() {}
}
`,
  );
  write(
    "src/features/billing/billing.controller.ts",
    `import { Controller, Get } from "@meghjs/core";
@Controller("/")
export class BillingController {
  @Get("/") index() { return {}; }
}
`,
  );
  write(
    "src/features/billing/billing.feature.ts",
    `import { Megh } from "@meghjs/core";
import { BillingController } from "./billing.controller";
import { CleanupTask } from "../../tasks/cleanup.task";
const billingFeature = Megh.createFeature("billing");
billingFeature.usePrefix("/billing").useVersion("2").useControllers([BillingController]).useScheduler([CleanupTask]);
export default billingFeature;
`,
  );
  write(
    "src/agents/support-triage.agent.ts",
    `import { Agent, MeghAgent } from "@meghjs/ai";
@Agent({ model: { provider: "anthropic", id: "claude-sonnet-5-5" }, queue: "ai" })
export class SupportTriageAgent extends MeghAgent<string> {}
`,
  );
  // Never loaded: app.ts would start the app.
  write("src/app.ts", `throw new Error("app.ts must not run");\n`);
  inv = inspectApp(root);
}, 60_000);

afterAll(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

describe("inspectApp", () => {
  it("lists events with their listeners and wire type", () => {
    expect(inv.events).toEqual([
      {
        name: "OrderPlacedEvent",
        distributed: "shop.order.placed",
        listeners: ["ReserveStockListener", "RefreshStockCacheListener"],
        file: "src/events/order-placed.event.ts",
      },
      { name: "UserCreatedEvent", listeners: ["SendWelcomeListener"], file: "src/events/user-created.event.ts" },
    ]);
  });

  it("lists @Listener classes and EventRegistry listeners", () => {
    expect(inv.listeners).toEqual([
      {
        name: "ReserveStockListener",
        event: "OrderPlacedEvent",
        via: "@Listener",
        group: "inventory",
        file: "src/listeners/reserve-stock.listener.ts",
      },
      {
        name: "RefreshStockCacheListener",
        event: "OrderPlacedEvent",
        via: "@Listener",
        group: "RefreshStockCacheListener",
        broadcast: true,
        file: "src/listeners/reserve-stock.listener.ts",
      },
      {
        name: "SendWelcomeListener",
        event: "UserCreatedEvent",
        via: "EventRegistry",
        file: "src/listeners/send-welcome.listener.ts",
      },
    ]);
  });

  it("lists queues with their jobs, and producer-only queues", () => {
    expect(inv.queues).toEqual([
      {
        name: "email",
        class: "EmailQueue",
        jobs: ["welcome", "reset"],
        worker: true,
        concurrency: 3,
        transport: "memory",
        file: "src/queues/email.queue.ts",
      },
      { name: "report", class: "ReportProducer", jobs: [], worker: false, file: "src/queues/email.queue.ts" },
    ]);
  });

  it("lists workers", () => {
    expect(inv.workers).toEqual([
      { name: "PaymentWorker", queue: "payments", concurrency: 5, file: "src/workers/payment.worker.ts" },
    ]);
  });

  it("lists each scheduled method with its schedule and options", () => {
    expect(inv.tasks.map((t) => [t.name, t.type, t.schedule, t.timezone, t.disabled, t.perInstance])).toEqual([
      ["CleanupTask#nightly", "cron", "0 3 * * *", "Asia/Dhaka", false, false],
      ["poll", "interval", 90000, undefined, false, true],
      ["CleanupTask#warmUp", "timeout", 5000, undefined, true, false],
    ]);
  });

  it("lists features with what they group", () => {
    expect(inv.features).toEqual([
      {
        name: "billing",
        prefix: "/billing",
        version: "2",
        controllers: ["BillingController"],
        tasks: ["CleanupTask"],
        workers: [],
        file: "src/features/billing/billing.feature.ts",
      },
    ]);
  });

  it("lists agents with their default name, model and queue", () => {
    expect(inv.agents).toEqual([
      {
        name: "support-triage",
        class: "SupportTriageAgent",
        model: "anthropic/claude-sonnet-5-5",
        queue: "ai",
        file: "src/agents/support-triage.agent.ts",
      },
    ]);
  });
});

describe("output", () => {
  it("prints a table per kind", () => {
    const tasks = formatList("tasks", inv);
    expect(tasks).toContain("cron 0 3 * * *");
    expect(tasks).toContain("every 1m30s");
    expect(tasks).toContain("once after 5s");
    expect(tasks).toMatch(/CleanupTask#warmUp\s+once after 5s\s+-\s+disabled/);
    expect(formatList("queues", inv)).toMatch(/email\s+EmailQueue\s+welcome, reset\s+yes \(3\)\s+memory/);
    expect(formatList("queues", inv)).toMatch(/report\s+ReportProducer\s+-\s+no\s+default/);
  });

  it("marks broadcast listeners", () => {
    expect(formatList("listeners", inv)).toMatch(/RefreshStockCacheListener\s+OrderPlacedEvent\s+@Listener\s+RefreshStockCacheListener \(broadcast\)/);
  });

  it("says where it looked when there is nothing", () => {
    const empty = { ...inv, workers: [] };
    expect(formatList("workers", empty)).toBe("No workers found (src/**/*.worker.ts).");
  });

  it("prints JSON with --json", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const workers = appList("workers", { cwd: root, json: true });
      expect(JSON.parse(log.mock.calls[0][0])).toEqual(workers);
    } finally {
      log.mockRestore();
    }
  }, 60_000);
});

describe("helpers", () => {
  it("reads a listener's event from its type argument", () => {
    expect(
      listenerEventFromSource("export class A extends MeghEventListener<OrderPlaced> {}", "A"),
    ).toBe("OrderPlaced");
    expect(listenerEventFromSource("export class A {}", "A")).toBeUndefined();
  });

  it("formats durations", () => {
    expect(formatMs(500)).toBe("500ms");
    expect(formatMs(1500)).toBe("1500ms");
    expect(formatMs(30_000)).toBe("30s");
    expect(formatMs(3_600_000)).toBe("1h");
    expect(formatMs(90_061_000)).toBe("1d1h1m1s");
  });
});
