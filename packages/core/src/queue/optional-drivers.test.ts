import { describe, expect, it, vi } from "vitest";

/**
 * The Redis, RabbitMQ and BullMQ drivers are optional peers, loaded the
 * first time a transport needs them. Without them installed, Megh still
 * loads, and using the transport says which package to install.
 */
const DRIVERS = ["@redis/client", "amqplib", "bullmq"];

vi.mock("../common/utils/optional-peer", async (importActual) => {
  const actual =
    await importActual<typeof import("../common/utils/optional-peer")>();
  return {
    ...actual,
    // Ask for a package that can't exist, so the real "not installed" path runs.
    requireOptional: (pkg: string, options?: any) =>
      DRIVERS.includes(pkg)
        ? actual.requireOptional(`megh-missing-${pkg}`, {
            install: [pkg],
            ...options,
          })
        : actual.requireOptional(pkg, options),
  };
});

import { createRedisClient } from "../messaging/redis-client";
import { RabbitMqTransport } from "../messaging/transports/rabbitmq";
import { createQueueBackend } from "./backends";

describe("optional messaging drivers", () => {
  it("names @redis/client when a Redis client is created without it", () => {
    expect(() => createRedisClient({})).toThrow(/npm install @redis\/client/);
  });

  it("names amqplib when the RabbitMQ transport connects without it", async () => {
    const transport = new RabbitMqTransport({ url: "amqp://localhost" });
    await expect(transport.connect()).rejects.toThrow(/npm install amqplib/);
  });

  it("names bullmq when a redis queue is created without it", () => {
    expect(() =>
      createQueueBackend("emails", { transport: "redis" }, true),
    ).toThrow(/npm install bullmq/);
  });
});
