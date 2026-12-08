import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Migrations, Model, type Migration } from "@meghjs/core";
import app from "../src/app";
import seeder from "../src/database/seeders/database.seeder";
import { Activity } from "../src/models/activity.model";
import { Order } from "../src/models/order.model";
import { Product } from "../src/models/product.model";

// The real migration files, bundled by Vite, keyed by name.
const migrationModules = import.meta.glob<{ default: Migration }>("../src/database/migrations/*.ts", { eager: true });
const migrations = Object.fromEntries(
  Object.entries(migrationModules).map(([file, mod]) => [file.split("/").pop()!.replace(/\.ts$/, ""), mod.default]),
);

/** Wait for the listeners and workers, which run after the request returns. */
async function until<T>(check: () => Promise<T | undefined | false>, timeout = 5000): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 25));
  }
}

const post = (url: string, form: Record<string, string>) =>
  app.inject({
    method: "POST",
    url,
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html" },
    payload: new URLSearchParams(form).toString(),
  });

const handlers = async () => (await Activity.all()).map((a) => `${a.kind}:${a.handler}`);

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await app.run(0); // DATABASE_URL=sqlite::memory:, memory transports (vitest.e2e.config.mts)
  await new Migrations(Model.db(), { migrations }).latest();
  await seeder.run({} as any);
});

afterAll(async () => {
  await app.close();
});

describe("the dashboard", () => {
  it("renders the catalog, and says which process served it", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Nimbus notebook");
    expect(res.body).toMatch(/Served by<\/span><span class="line-2 mono">test</);
    expect(res.body).toMatch(/cached \d\d:\d\d:\d\d/);
  });

  it("serves the changing part alone at /live", async () => {
    const res = await app.inject({ method: "GET", url: "/live" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('id="activity"');
    expect(res.body).not.toContain("<html");
  });
});

describe("placing an order", () => {
  it("reserves the stock, drops the cached catalog and confirms the order", async () => {
    const before = (await Product.findOrFail(1)).stock;
    const res = await post("/orders", { product_id: "1", quantity: "2" });
    expect(res.statusCode).toBe(302);
    const id = Number(new URL(res.headers.location as string, "http://x").searchParams.get("placed"));

    const order = await until(async () => {
      const o = await Order.find(id);
      return o?.status === "confirmed" && o;
    });
    expect(order).toMatchObject({ quantity: 2, total_cents: 2500, placed_on: "test" });
    expect((await Product.findOrFail(1)).stock).toBe(before - 2);

    await until(async () => (await handlers()).includes("worker:EmailWorker"));
    expect(await handlers()).toEqual(
      expect.arrayContaining([
        "listener:ReserveStockListener",
        "broadcast:ClearCatalogCacheListener",
        "worker:EmailWorker",
      ]),
    );
    const cleared = await Activity.where("handler", "ClearCatalogCacheListener").first();
    expect(cleared?.message).toContain("dropped the cached catalog");
  });

  it("rejects an order the stock can't cover", async () => {
    const res = await post("/orders", { product_id: "4", quantity: "6" }); // 5 in stock
    const id = Number(new URL(res.headers.location as string, "http://x").searchParams.get("placed"));
    const order = await until(async () => {
      const o = await Order.find(id);
      return o?.status === "rejected" && o;
    });
    expect(order.status).toBe("rejected");
    expect((await Product.findOrFail(4)).stock).toBe(5);
  });

  it("sends a bad quantity back with an error", async () => {
    const res = await post("/orders", { product_id: "1", quantity: "50" });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain("error=");
    const page = await app.inject({ method: "GET", url: res.headers.location as string });
    expect(page.body).toContain("Quantity must be between 1 and 10.");
  });
});

describe("reports", () => {
  it("queues a report, which the queue's handler writes to the feed", async () => {
    const res = await post("/reports", { kind: "sales" });
    expect(res.headers.location).toBe("/?report=sales");
    const entry = await until(() => Activity.where("handler", "ReportQueue#sales").first());
    expect(entry.message).toMatch(/1 confirmed orders, \$25\.00/);
  });
});
