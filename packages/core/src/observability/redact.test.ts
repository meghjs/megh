import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import { MeghApplication } from "../core/application";
import { LoggerService, type LoggerConfig } from "./logger";
import { internalLogger } from "./internal-logger";
import { createRedactor } from "./redact";

const R = "[Redacted]";

function capture(config: LoggerConfig = {}) {
  const lines: string[] = [];
  LoggerService.configure({
    pretty: false,
    level: "trace",
    ...config,
    destination: { write: (line: string) => void lines.push(line) },
  });
  return {
    log: new LoggerService(),
    text: () => lines.join(""),
    last: () => JSON.parse(lines[lines.length - 1]),
  };
}

const apps: MeghApplication[] = [];
afterEach(async () => {
  (LoggerService as any).root = undefined;
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

describe("log redaction", () => {
  it.each([
    "authorization",
    "Proxy-Authorization",
    "cookie",
    "set-cookie",
    "password",
    "newPassword",
    "password_confirmation",
    "passwordHash",
    "access_token",
    "refreshToken",
    "clientSecret",
    "X-Api-Key",
    "private_key",
  ])("redacts %s", (key) => {
    const { log, last } = capture();
    log.info("m", { [key]: "hunter2", id: 7 });
    expect(last()).toMatchObject({ [key]: R, id: 7, msg: "m" });
  });

  it("leaves names that only look alike, and values that aren't secrets", () => {
    const { log, last } = capture();
    const fields = {
      maxTokens: 100,
      tokens: 12,
      passwordless: "yes",
      secretary: "Ana",
      hasPassword: true,
      token: null,
      password: "",
    };
    log.info("m", fields);
    expect(last()).toMatchObject(fields);
  });

  it("redacts at any depth, without changing the object", () => {
    const { log, last } = capture();
    const body = { users: [{ name: "Ana", credentials: { password: "x" } }] };
    log.info("m", body);
    expect(last().users).toEqual([
      { name: "Ana", credentials: { password: R } },
    ]);
    expect(body.users[0].credentials.password).toBe("x");
  });

  it("redacts class instances and what toJSON() returns", () => {
    class LoginDto {
      email = "a@b.c";
      password = "hunter2";
    }
    class Model {
      toJSON() {
        return { id: 1, api_key: "hunter2" };
      }
    }
    const { log, last } = capture();
    log.info("m", { dto: new LoginDto(), model: new Model() });
    expect(last()).toMatchObject({
      dto: { email: "a@b.c", password: R },
      model: { id: 1, api_key: R },
    });
  });

  it("redacts what an HTTP client hangs on its errors, keeping the stack", () => {
    const { log, last } = capture();
    const error = Object.assign(new Error("Request failed"), {
      config: { headers: { Authorization: "Bearer hunter2" }, url: "/x" },
    });
    log.error("m", error);
    expect(last().err).toMatchObject({
      type: "Error",
      message: "Request failed",
      stack: expect.stringContaining("redact.test"),
      config: { headers: { Authorization: R }, url: "/x" },
    });
  });

  it("redacts child fields, on nested children and Megh's own logs", () => {
    const { log, text, last } = capture();
    LoggerService.child({ apiKey: "hunter2", module: "a" }).info("one");
    expect(last()).toMatchObject({ apiKey: R, module: "a" });
    log.getLogger().child({ n: 1 }).child({ token: "hunter2" }).info("two");
    expect(last()).toMatchObject({ n: 1, token: R });
    internalLogger("x").info({ secret: "hunter2" }, "three");
    expect(last()).toMatchObject({ module: "x", secret: R });
    expect(text()).not.toContain("hunter2");
  });

  it("survives cycles and throwing getters without leaking", () => {
    const { log, text, last } = capture();
    const user: Record<string, unknown> = { password: "hunter2" };
    user.self = user;
    log.info("cycle", { user });
    expect(last().user).toEqual({ password: R, self: "[Circular]" });
    log.info("getter", {
      account: {
        password: "hunter2",
        get bad() {
          throw new Error("no");
        },
      },
    });
    expect(last().msg).toBe("getter");
    expect(text()).not.toContain("hunter2");
  });

  it("doesn't let a logged __proto__ key change the copy", () => {
    const value = JSON.parse("{\"__proto__\":{\"x\":1},\"password\":\"p\"}");
    const copy = createRedactor()(value) as object;
    expect((copy as any).x).toBeUndefined();
    expect(({} as any).x).toBeUndefined();
  });

  it("returns the same object when there's nothing to redact", () => {
    const value = { a: [1, { b: 2 }], when: new Date(), raw: Buffer.from("x") };
    expect(createRedactor()(value)).toBe(value);
  });

  it("adds names with redact: [...], and turns off with false", () => {
    const more = capture({ redact: ["national-id"] });
    more.log.info("m", { nationalId: "hunter2", password: "hunter2" });
    expect(more.last()).toMatchObject({ nationalId: R, password: R });

    const off = capture({ redact: false });
    off.log.info("m", { password: "hunter2" });
    LoggerService.child({ token: "hunter2" }).info("m");
    expect(off.text().match(/hunter2/g)).toHaveLength(2);
  });
});

describe("Fastify request logs", () => {
  async function request(server: Record<string, unknown>) {
    const app = MeghApplication.getInternalApp({ server } as any);
    apps.push(app);
    app.useErrorLogger(false);
    app.mapGet("/reset", () => ({ ok: true }));
    await app.startForTest();
    await app.inject({
      url: "/reset?token=hunter2&code=hunter2",
      headers: { authorization: "Bearer hunter2", cookie: "s=hunter2" },
    });
  }

  it("log the path only through Megh's logger", async () => {
    const { text } = capture();
    await request({ loggerInstance: LoggerService.getPino() });
    expect(text()).toContain("\"url\":\"/reset\"");
    expect(text()).toContain("\"statusCode\":200");
    expect(text()).not.toContain("hunter2");
  });

  it("log the path only through Fastify's own logger", async () => {
    let text = "";
    const stream = { write: (line: string) => void (text += line) };
    await request({ logger: { stream } });
    expect(text).toContain("\"url\":\"/reset\"");
    expect(text).toContain("\"statusCode\":200");
    expect(text).not.toContain("hunter2");
  });

  it("keep a serializer the app wrote", async () => {
    let text = "";
    const stream = { write: (line: string) => void (text += line) };
    await request({
      logger: { stream, serializers: { req: () => ({ mine: true }) } },
    });
    expect(text).toContain("\"mine\":true");
  });
});
