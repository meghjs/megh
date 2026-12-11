import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEnvelope, decodeEnvelope } from "../envelope";

type StoredRecord = {
  offset: number;
  key: Buffer | null;
  value: Buffer | null;
  headers?: Record<string, string>;
};

class FakeBroker {
  topics = new Map<string, { config: any; records: StoredRecord[] }>();
  committed = new Map<string, Map<string, number>>();
  deletedGroups: string[] = [];
  createdTopicsCalls = 0;
  throwTopicExistsOnce = false;
  listTopicsCalls = 0;
  lastKafkaConfig: any;
  lastProducerConfig: any;
  lastConsumerConfigs: any[] = [];
  lastRunConfigs: any[] = [];
  private liveConsumers = new Set<{
    groupId: string;
    topics: string[];
    fromBeginning: boolean;
    autoCommit: boolean;
    eachMessage?: (payload: any) => Promise<void>;
    closed: boolean;
  }>();

  ensureTopicInternal(topic: string, config?: any) {
    if (!this.topics.has(topic)) {
      this.topics.set(topic, { config: config ?? { topic }, records: [] });
    }
    return this.topics.get(topic)!;
  }

  getCommitted(groupId: string, topic: string): number {
    return this.committed.get(groupId)?.get(topic) ?? -1001;
  }

  setCommitted(groupId: string, topic: string, offset: number) {
    let byTopic = this.committed.get(groupId);
    if (!byTopic) {
      byTopic = new Map();
      this.committed.set(groupId, byTopic);
    }
    byTopic.set(topic, offset);
  }

  async appendAndDeliver(
    topic: string,
    msg: {
      key?: string | Buffer | null;
      value: string | Buffer | null;
      headers?: any;
    },
  ) {
    const entry = this.ensureTopicInternal(topic);
    const record: StoredRecord = {
      offset: entry.records.length,
      key:
        msg.key == null
          ? null
          : Buffer.isBuffer(msg.key)
            ? msg.key
            : Buffer.from(String(msg.key)),
      value:
        msg.value == null
          ? null
          : Buffer.isBuffer(msg.value)
            ? msg.value
            : Buffer.from(String(msg.value)),
      headers: msg.headers,
    };
    entry.records.push(record);

    for (const c of [...this.liveConsumers]) {
      if (c.closed || !c.eachMessage || !c.topics.includes(topic)) continue;
      await this.deliverOne(c, topic, record);
    }
  }

  async deliverBacklog(c: {
    groupId: string;
    topics: string[];
    fromBeginning: boolean;
    autoCommit: boolean;
    eachMessage?: (payload: any) => Promise<void>;
    closed: boolean;
  }) {
    for (const topic of c.topics) {
      const entry = this.topics.get(topic);
      if (!entry) continue;
      const committed = this.getCommitted(c.groupId, topic);
      const start =
        committed >= 0 ? committed : c.fromBeginning ? 0 : entry.records.length;
      for (let i = start; i < entry.records.length; i++) {
        if (c.closed || !c.eachMessage) break;
        await this.deliverOne(c, topic, entry.records[i]);
      }
    }
  }

  lastDeliveryError?: unknown;

  private async deliverOne(
    c: {
      groupId: string;
      autoCommit: boolean;
      eachMessage?: (payload: any) => Promise<void>;
    },
    topic: string,
    record: StoredRecord,
  ) {
    try {
      await c.eachMessage!({
        topic,
        partition: 0,
        message: {
          key: record.key,
          value: record.value,
          headers: record.headers ?? {},
          offset: String(record.offset),
          timestamp: String(Date.now()),
        },
        heartbeat: async () => undefined,
        pause: () => () => undefined,
      });
      if (c.autoCommit) {
        this.setCommitted(c.groupId, topic, record.offset + 1);
      }
    } catch (err) {
      this.lastDeliveryError = err;
    }
  }

  createKafkaClass() {
    const broker = this;
    return class FakeKafka {
      constructor(config: any) {
        broker.lastKafkaConfig = config;
      }

      producer(config: any) {
        broker.lastProducerConfig = config;
        return {
          connect: vi.fn(async () => undefined),
          disconnect: vi.fn(async () => undefined),
          send: vi.fn(async ({ topic, messages }: any) => {
            for (const m of messages) {
              await broker.appendAndDeliver(topic, m);
            }
            return [];
          }),
        };
      }

      admin() {
        return {
          connect: vi.fn(async () => undefined),
          disconnect: vi.fn(async () => undefined),
          createTopics: vi.fn(async ({ topics }: any) => {
            broker.createdTopicsCalls++;
            if (broker.throwTopicExistsOnce) {
              broker.throwTopicExistsOnce = false;
              const err: any = new Error("Topic already exists");
              err.code = 36;
              throw err;
            }
            let allNew = true;
            for (const t of topics) {
              if (broker.topics.has(t.topic)) allNew = false;
              broker.ensureTopicInternal(t.topic, t);
            }
            return allNew;
          }),
          listTopics: vi.fn(async () => {
            broker.listTopicsCalls++;
            return [...broker.topics.keys()];
          }),
          fetchTopicOffsets: vi.fn(async (topic: string) => {
            const entry = broker.topics.get(topic);
            const high = String(entry?.records.length ?? 0);
            return [{ partition: 0, offset: high, low: "0", high }];
          }),
          fetchOffsets: vi.fn(async ({ groupId, topics }: any) => {
            const list: string[] = topics ?? [...broker.topics.keys()];
            return list.map((topic) => ({
              topic,
              partitions: [
                {
                  partition: 0,
                  offset: String(broker.getCommitted(groupId, topic)),
                  metadata: null,
                  leaderEpoch: null,
                  error: null,
                },
              ],
            }));
          }),
          deleteGroups: vi.fn(async (groupIds: string[]) => {
            for (const g of groupIds) {
              broker.deletedGroups.push(g);
              broker.committed.delete(g);
            }
            return [];
          }),
        };
      }

      consumer(config: any) {
        broker.lastConsumerConfigs.push(config);
        const state = {
          groupId: config.kafkaJS.groupId as string,
          topics: [] as string[],
          fromBeginning: !!config.kafkaJS.fromBeginning,
          autoCommit: config.kafkaJS.autoCommit !== false,
          eachMessage: undefined as ((p: any) => Promise<void>) | undefined,
          closed: false,
        };
        return {
          connect: vi.fn(async () => undefined),
          disconnect: vi.fn(async () => {
            state.closed = true;
            broker.liveConsumers.delete(state);
          }),
          subscribe: vi.fn(async ({ topics, topic }: any) => {
            state.topics.push(...(topics ?? [topic]));
          }),
          commitOffsets: vi.fn(async (tps: any[]) => {
            for (const tp of tps) {
              broker.setCommitted(state.groupId, tp.topic, Number(tp.offset));
            }
          }),
          run: vi.fn(async (runConfig: any) => {
            broker.lastRunConfigs.push(runConfig);
            state.eachMessage = runConfig.eachMessage;
            broker.liveConsumers.add(state);
            await broker.deliverBacklog(state);
          }),
        };
      }
    };
  }
}

let broker = new FakeBroker();
let simulateMissingPeer = false;

vi.mock("../../common/utils/optional-peer", async (importActual) => {
  const actual =
    await importActual<typeof import("../../common/utils/optional-peer")>();
  return {
    ...actual,
    requireOptional: (pkg: string, options?: any) => {
      if (pkg === "@confluentinc/kafka-javascript") {
        if (simulateMissingPeer) {
          return actual.requireOptional(
            "megh-missing-@confluentinc/kafka-javascript",
            { install: ["@confluentinc/kafka-javascript"], ...options },
          );
        }
        return {
          KafkaJS: {
            Kafka: broker.createKafkaClass(),
            logLevel: { NOTHING: 0, ERROR: 1, WARN: 2, INFO: 3, DEBUG: 4 },
            ErrorCodes: { ERR_TOPIC_ALREADY_EXISTS: 36 },
          },
        };
      }
      return actual.requireOptional(pkg, options);
    },
  };
});

import { KafkaTransport } from "./kafka";

describe("KafkaTransport", () => {
  beforeEach(() => {
    broker = new FakeBroker();
    simulateMissingPeer = false;
  });

  it("validates brokers and reports a missing @confluentinc/kafka-javascript peer", () => {
    expect(() => new KafkaTransport({ brokers: [] })).toThrow(/needs brokers/);

    simulateMissingPeer = true;
    expect(() => new KafkaTransport({ brokers: ["localhost:9092"] })).toThrow(
      /npm install @confluentinc\/kafka-javascript/,
    );
  });

  it("formats topic and group names and sanitizes disallowed characters", () => {
    const t = new KafkaTransport({
      brokers: ["localhost:9092"],
      topicPrefix: "shop",
    });
    expect(t.topicName("order.placed")).toBe("shop.order.placed");
    expect(t.topicName("job:email/welcome")).toBe("shop.job_email_welcome");
    expect(t.groupId("billing")).toBe("shop.billing");
    expect(t.capabilities).toEqual({
      durable: true,
      distributed: true,
      delay: false,
      replay: true,
      ordering: "none",
    });
  });

  it("passes kafkaJS options, rdkafka properties, acks=-1 and idempotent producer", async () => {
    const t = new KafkaTransport({
      brokers: ["b1:9092", "b2:9092"],
      clientId: "billing-api",
      ssl: true,
      sasl: { mechanism: "scram-sha-256", username: "u", password: "p" },
      connectionTimeout: 5000,
      rdkafka: { "ssl.ca.pem": "CERT" },
    });
    await t.connect();

    expect(broker.lastKafkaConfig).toMatchObject({
      "ssl.ca.pem": "CERT",
      kafkaJS: {
        clientId: "billing-api",
        brokers: ["b1:9092", "b2:9092"],
        ssl: true,
        sasl: { mechanism: "scram-sha-256", username: "u", password: "p" },
        connectionTimeout: 5000,
      },
    });
    expect(broker.lastProducerConfig).toMatchObject({
      "linger.ms": 0,
      "ssl.ca.pem": "CERT",
      kafkaJS: { acks: -1, idempotent: true },
    });
    expect(t.raw()).toBeDefined();
    await t.close();
  });

  it("publishes CloudEvents envelopes, caches topic creation, tolerates existing topics, and enforces limits", async () => {
    const t = new KafkaTransport({
      brokers: ["localhost:9092"],
      numPartitions: 3,
      replicationFactor: 1,
      maxPayloadBytes: 300,
    });
    broker.throwTopicExistsOnce = true;

    const env = createEnvelope({
      type: "order.placed",
      data: { id: 7 },
      source: "megh://shop",
    });
    await t.publish(env);
    await t.publish(env);

    expect(broker.createdTopicsCalls).toBe(1);
    const records = broker.topics.get("megh.order.placed")?.records ?? [];
    expect(records).toHaveLength(2);
    expect(records[0].key?.toString("utf8")).toBe(env.id);
    expect(records[0].headers).toEqual({
      "content-type": "application/cloudevents+json",
      ce_id: env.id,
      ce_type: "order.placed",
    });
    expect(decodeEnvelope(records[0].value!)).toEqual(env);

    await expect(t.publish(env, { delay: 1000 })).rejects.toThrow(
      /does not support delayed messages/,
    );

    const huge = createEnvelope({
      type: "order.placed",
      data: "x".repeat(400),
      source: "megh://shop",
    });
    await expect(t.publish(huge)).rejects.toThrow(/over the 300-byte limit/);
    await t.close();
  });

  it("consumes messages, drops malformed ones, filters meghtarget, passes concurrency, and leaves failing offsets uncommitted", async () => {
    const t = new KafkaTransport({ brokers: ["localhost:9092"] });
    const received: any[] = [];
    let shouldFail = false;

    const sub = await t.subscribe(
      "order.placed",
      { group: "billing", concurrency: 4 },
      async (env) => {
        if (shouldFail) throw new Error("handler crashed");
        received.push(env.data);
      },
    );

    expect(broker.lastConsumerConfigs[0].kafkaJS).toMatchObject({
      groupId: "megh.billing",
      fromBeginning: false,
    });
    expect(broker.lastRunConfigs[0].partitionsConsumedConcurrently).toBe(4);

    // Valid delivery
    const good = createEnvelope({
      type: "order.placed",
      data: { n: 1 },
      source: "megh://shop",
    });
    await t.publish(good);
    expect(received).toEqual([{ n: 1 }]);
    expect(broker.getCommitted("megh.billing", "megh.order.placed")).toBe(1);

    // Malformed payload is dropped and committed
    await broker.appendAndDeliver("megh.order.placed", {
      key: "bad",
      value: "not-json",
    });
    expect(received).toEqual([{ n: 1 }]);
    expect(broker.getCommitted("megh.billing", "megh.order.placed")).toBe(2);

    // Targeted retry for another group is skipped
    await t.publish({ ...good, id: "retry-other", meghtarget: "mail" });
    expect(received).toEqual([{ n: 1 }]);
    expect(broker.getCommitted("megh.billing", "megh.order.placed")).toBe(3);

    // Handler rejection bubbles out of eachMessage so offset is NOT committed
    shouldFail = true;
    await t.publish({ ...good, id: "crash-1", data: { n: 2 } });
    expect(broker.lastDeliveryError).toBeInstanceOf(Error);
    expect(broker.getCommitted("megh.billing", "megh.order.placed")).toBe(3);

    await sub.close();
    expect(broker.deletedGroups).toEqual([]);
    await t.close();
  });

  it("deletes ephemeral consumer groups on close", async () => {
    const t = new KafkaTransport({ brokers: ["localhost:9092"] });
    const sub = await t.subscribe(
      "cache.clear",
      { group: "ClearCache@host:1:abc", ephemeral: true },
      async () => undefined,
    );
    await sub.close();
    expect(broker.deletedGroups).toEqual(["megh.ClearCache@host:1:abc"]);
    await t.close();
  });

  it("ensureGroup seeds end offsets only when the group has no committed offsets", async () => {
    const t = new KafkaTransport({ brokers: ["localhost:9092"] });
    const before = createEnvelope({
      type: "jobs",
      data: "before",
      source: "megh://shop",
    });
    await t.publish(before);

    await t.ensureGroup("jobs", "workers");
    expect(broker.getCommitted("megh.workers", "megh.jobs")).toBe(1);

    const after = createEnvelope({
      type: "jobs",
      data: "after",
      source: "megh://shop",
    });
    await t.publish(after);

    // Calling ensureGroup again must NOT jump over "after" (offset 1)
    await t.ensureGroup("jobs", "workers");
    expect(broker.getCommitted("megh.workers", "megh.jobs")).toBe(1);

    const seen: unknown[] = [];
    await t.subscribe("jobs", { group: "workers" }, async (env) => {
      seen.push(env.data);
    });
    expect(seen).toEqual(["after"]);
    await t.close();
  });

  it("stores, lists, retries and discards dead letters with tombstones", async () => {
    const t = new KafkaTransport({ brokers: ["localhost:9092"] });
    const env1 = createEnvelope({
      type: "order.placed",
      data: { n: 1 },
      source: "megh://shop",
    });
    const env2 = createEnvelope({
      type: "order.placed",
      data: { n: 2 },
      source: "megh://shop",
    });

    await t.deadLetter({
      group: "billing",
      envelope: env1,
      error: { message: "boom 1" },
      attempts: 3,
      failedAt: "2026-12-11T10:00:00.000Z",
    });
    await t.deadLetter({
      group: "mail",
      envelope: env2,
      error: { message: "boom 2" },
      attempts: 3,
      failedAt: "2026-12-11T10:01:00.000Z",
    });

    const dlqConfig = broker.topics.get("megh.dlq")?.config;
    expect(dlqConfig).toMatchObject({
      topic: "megh.dlq",
      numPartitions: 1,
      configEntries: [{ name: "cleanup.policy", value: "compact" }],
    });

    const limited = await t.listDeadLetters(1);
    expect(limited).toHaveLength(1);
    expect(limited[0].group).toBe("billing");

    const all = await t.listDeadLetters();
    expect(all.map((d) => d.group)).toEqual(["billing", "mail"]);

    // Retry first dead letter: republished with meghtarget="billing", removed from DLQ
    const billingSeen: any[] = [];
    const mailSeen: any[] = [];
    await t.subscribe("order.placed", { group: "billing" }, async (e) => {
      billingSeen.push(e.data);
    });
    await t.subscribe("order.placed", { group: "mail" }, async (e) => {
      mailSeen.push(e.data);
    });

    expect(await t.retryDeadLetter("missing")).toBe(false);
    expect(await t.retryDeadLetter(all[0].id)).toBe(true);
    expect(billingSeen).toEqual([{ n: 1 }]);
    expect(mailSeen).toEqual([]);

    const afterRetry = await t.listDeadLetters();
    expect(afterRetry.map((d) => d.id)).toEqual([all[1].id]);

    // Discard second dead letter
    expect(await t.discardDeadLetter("missing")).toBe(false);
    expect(await t.discardDeadLetter(all[1].id)).toBe(true);
    expect(await t.listDeadLetters()).toEqual([]);

    await t.close();
  });

  it("pings through admin.listTopics", async () => {
    const t = new KafkaTransport({ brokers: ["localhost:9092"] });
    await t.ping();
    expect(broker.listTopicsCalls).toBe(1);
    await t.close();
  });
});
