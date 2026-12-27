import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pino from "pino";
import { mailConfigFromEnv, MeghQueue, setQueueTransport } from "../index";
import { LoggerService } from "../observability/logger";
import { resetDeprecationWarnings } from "./deprecated";
import { renamedEnv, resetEnvConflicts } from "./renamed-env";

let lines: string[];
const messages = () => lines.map((l) => JSON.parse(l).msg as string);

beforeEach(() => {
  lines = [];
  resetDeprecationWarnings();
  resetEnvConflicts();
  vi.spyOn(LoggerService, "child").mockImplementation((bindings) =>
    pino({}, { write: (l: string) => void lines.push(l) }).child(bindings),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setQueueTransport(undefined);
});

const read = (env: Record<string, string>) =>
  renamedEnv("REDIS_URL", "MEGH_REDIS_URL", (key) => env[key]);

describe("renamedEnv", () => {
  it("reads the new name without a warning", () => {
    expect(read({ REDIS_URL: "a" })).toEqual({ value: "a", name: "REDIS_URL" });
    expect(read({}).value).toBeUndefined();
    expect(messages()).toEqual([]);
  });

  it("reads the old name and warns once", () => {
    expect(read({ MEGH_REDIS_URL: "a" }).value).toBe("a");
    read({ MEGH_REDIS_URL: "a" });
    expect(messages()).toEqual([
      expect.stringMatching(/MEGH_REDIS_URL is deprecated.*Use REDIS_URL/),
    ]);
  });

  it("prefers the old name, and says so without printing the values", () => {
    const env = {
      REDIS_URL: "redis://:new-secret@x",
      MEGH_REDIS_URL: "redis://:old-secret@y",
    };
    expect(read(env).value).toBe(env.MEGH_REDIS_URL);
    read(env);
    expect(messages().filter((m) => m.includes("both set"))).toHaveLength(1);
    expect(lines.join()).not.toMatch(/secret/);
  });

  it("treats an empty variable as not set, and equal values as no conflict", () => {
    expect(read({ REDIS_URL: "a", MEGH_REDIS_URL: "" }).value).toBe("a");
    expect(messages()).toEqual([]);
    read({ REDIS_URL: "a", MEGH_REDIS_URL: "a" });
    expect(messages().some((m) => m.includes("both set"))).toBe(false);
  });
});

describe("mail", () => {
  it("reads the MEGH_MAIL_* names, with one warning for all of them", () => {
    const env: Record<string, string> = {
      MEGH_MAIL_MAILER: "smtp",
      MEGH_MAIL_HOST: "smtp.x.io",
      MEGH_MAIL_PORT: "2525",
      MEGH_MAIL_SENDGRID_API_KEY: "sg",
    };
    const config = mailConfigFromEnv((key) => env[key]);
    expect(config.default).toBe("smtp");
    expect(config.mailers!.smtp).toMatchObject({
      host: "smtp.x.io",
      port: 2525,
    });
    expect(config.mailers!.sendgrid).toMatchObject({ apiKey: "sg" });
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toContain("MEGH_MAIL_MAILER is MAIL_TRANSPORT");
  });

  it("names the variable that is wrong, as the app spelled it", () => {
    const bad = (key: string) => () =>
      mailConfigFromEnv((k) => (k === key ? "abc" : undefined));
    expect(bad("MEGH_MAIL_PORT")).toThrow(/ MEGH_MAIL_PORT must be a number/);
    expect(bad("MAIL_PORT")).toThrow(/ MAIL_PORT must be a number/);
  });
});

describe("queues", () => {
  class Jobs extends MeghQueue {}
  const connect = () => new Jobs("jobs", { transport: "redis" });

  it("apply production's TLS rule to both names", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const name of ["REDIS_URL", "MEGH_REDIS_URL"]) {
      vi.stubEnv(name, "redis://cache.internal:6379");
      expect(connect).toThrow(/Refusing a non-TLS/);
      vi.stubEnv(name, "");
    }
  });

  it("connect to the old name's server when both are set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("REDIS_URL", "rediss://cache.internal:6379");
    vi.stubEnv("MEGH_REDIS_URL", "redis://queues.internal:6379");
    expect(connect).toThrow(/Refusing a non-TLS/);
  });
});
