import "reflect-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoggerService, MeghApplication, MeghTest } from "@meghjs/core";
import { ormPlugin } from "../src/plugin";
import { Model } from "../src/model";
import { hasMany } from "../src/relations";
import { callSite } from "../src/repeated-queries";
import type { DatabaseOptions } from "../src/config";

class Post extends Model {
  static readonly table = "posts";
  id: number;
  title: string;
  comments = hasMany(() => Comment);
}

class Comment extends Model {
  static readonly table = "comments";
  id: number;
  post_id: number;
}

const apps: MeghApplication[] = [];

/** An app with 12 posts, and routes that load their comments. */
async function start(env: string, options: DatabaseOptions = {}) {
  vi.stubEnv("NODE_ENV", env);
  const warnings: string[] = [];
  const child = LoggerService.child.bind(LoggerService);
  vi.spyOn(LoggerService, "child").mockImplementation((bindings) => {
    const logger = child(bindings);
    logger.warn = ((message: string) => void warnings.push(message)) as never;
    return logger;
  });
  const app = MeghApplication.getInternalApp({
    autoloadPlugins: false,
    plugins: [ormPlugin],
  });
  apps.push(app);
  app.useMeghORM({ url: "sqlite::memory:", ...options });
  app.mapGet("/loop", async () => {
    const posts = await Post.all();
    for (const post of posts) await Comment.where("post_id", post.id).get();
    return posts.length;
  });
  app.mapGet("/eager", () => Post.with("comments").get());
  app.mapGet("/chunk", async () => {
    await Post.query().chunk(1, () => undefined);
    return "ok";
  });
  const schema = Model.db().schema;
  await schema
    .createTable("posts")
    .addColumn("id", "integer", (c) => c.primaryKey())
    .addColumn("title", "text")
    .execute();
  await schema
    .createTable("comments")
    .addColumn("id", "integer", (c) => c.primaryKey())
    .addColumn("post_id", "integer")
    .execute();
  for (let i = 0; i < 12; i++) await Post.create({ title: `P${i}` });
  const http = MeghTest.from(app);
  await http.ready();
  const repeated = () => warnings.filter((w) => w.includes("The same query"));
  return { http, repeated };
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("repeated query warning", () => {
  it("warns once about a query in a loop, naming the line", async () => {
    const { http, repeated } = await start("development");
    expect((await http.get("/loop")).statusCode).toBe(200);
    await http.get("/loop");
    expect(repeated()).toHaveLength(1);
    expect(repeated()[0]).toMatch(/ran 10 times/);
    expect(repeated()[0]).toMatch(/from "comments"/);
    expect(repeated()[0]).toMatch(/repeated-queries\.test\.ts/);
  });

  it("is quiet for eager loading and chunk()", async () => {
    const { http, repeated } = await start("development");
    expect((await http.get("/eager")).json()).toHaveLength(12);
    await http.get("/chunk");
    expect(repeated()).toEqual([]);
  });

  it("counts per request, up to the limit given", async () => {
    const { http, repeated } = await start("development", {
      warnRepeatedQueries: 13,
    });
    await http.get("/loop");
    await http.get("/loop");
    expect(repeated()).toEqual([]);
  });

  it("can be turned off, and is off in production", async () => {
    const off = await start("development", { warnRepeatedQueries: false });
    await off.http.get("/loop");
    expect(off.repeated()).toEqual([]);
    vi.restoreAllMocks();
    const prod = await start("production");
    await prod.http.get("/loop");
    expect(prod.repeated()).toEqual([]);
  });
});

describe("callSite", () => {
  it("skips packages and Node", () => {
    const stack = [
      "Error",
      "    at log (/app/node_modules/@meghjs/orm/dist/repeated-queries.js:1:1)",
      "    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
      "    at async PostService.list (/app/src/services/post.service.ts:12:5)",
    ].join("\n");
    expect(callSite(stack)).toBe(
      "PostService.list (/app/src/services/post.service.ts:12:5)",
    );
    expect(callSite("Error")).toBeUndefined();
  });
});
