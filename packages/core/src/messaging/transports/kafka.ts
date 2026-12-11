import { randomUUID } from "node:crypto";
import type { KafkaJS } from "@confluentinc/kafka-javascript";
import { requireOptional } from "../../common/utils/optional-peer";
import { internalLogger } from "../../observability/internal-logger";
import { decodeEnvelope, encodeEnvelope } from "../envelope";
import type {
  DeadLetter,
  DeliveryHandler,
  KafkaConnectionOptions,
  MessageEnvelope,
  PublishOptions,
  SubscribeOptions,
  Subscription,
  Transport,
  TransportCapabilities,
} from "../types";

const logger = internalLogger("messaging:kafka");

type ConfluentModule = typeof import("@confluentinc/kafka-javascript");

export interface KafkaTransportOptions extends KafkaConnectionOptions {
  /** Encoded-size limit for one message. Set by the bus. */
  maxPayloadBytes?: number;
}

type ActiveConsumer = {
  consumer: KafkaJS.Consumer;
  groupId: string;
  ephemeral: boolean;
  closed: boolean;
};

/**
 * Kafka transport, backed by `@confluentinc/kafka-javascript` (librdkafka).
 *
 * Each message type is a topic, `<prefix>.<type>`, and each listener group is
 * a Kafka consumer group, `<prefix>.<group>`, so every group receives each
 * message once and replicas in a group share its partitions. Dead letters live
 * in a single-partition compacted topic, `<prefix>.dlq`, keyed by dead-letter
 * ID so retries and discards write a tombstone (`value: null`).
 *
 * Kafka has no native delayed delivery (`capabilities.delay` is `false`).
 */
export class KafkaTransport implements Transport {
  readonly name = "kafka";
  readonly capabilities: TransportCapabilities = {
    durable: true,
    distributed: true,
    delay: false,
    replay: true,
    ordering: "none",
  };

  private readonly lib: ConfluentModule["KafkaJS"];
  private readonly prefix: string;
  private kafka?: KafkaJS.Kafka;
  private producer?: KafkaJS.Producer;
  private admin?: KafkaJS.Admin;
  private connected?: Promise<void>;
  private readonly ensuredTopics = new Map<string, Promise<void>>();
  private readonly consumers = new Set<ActiveConsumer>();

  constructor(private readonly options: KafkaTransportOptions) {
    if (!options?.brokers?.length) {
      throw new Error(
        "[Megh Messaging] The kafka transport needs brokers, e.g. MEGH_MESSAGING_URL=localhost:9092.",
      );
    }
    this.lib = requireOptional<ConfluentModule>(
      "@confluentinc/kafka-javascript",
    ).KafkaJS;
    this.prefix = options.topicPrefix ?? "megh";
  }

  /** Kafka topic for a message type. Characters outside `[A-Za-z0-9._-]` become `_`. */
  topicName(type: string): string {
    return `${this.prefix}.${type.replace(/[^A-Za-z0-9._-]/g, "_")}`;
  }

  /** Kafka consumer group ID for a Megh listener group. */
  groupId(group: string): string {
    return `${this.prefix}.${group}`;
  }

  private get dlqTopic(): string {
    return `${this.prefix}.dlq`;
  }

  connect(): Promise<void> {
    this.connected ??= (async () => {
      const logLevel = this.lib.logLevel?.WARN ?? 2;
      const kafka = new this.lib.Kafka({
        ...(this.options.rdkafka as Record<string, unknown>),
        kafkaJS: {
          clientId: this.options.clientId ?? "megh",
          brokers: this.options.brokers,
          ...(this.options.ssl !== undefined ? { ssl: this.options.ssl } : {}),
          ...(this.options.sasl ? { sasl: this.options.sasl } : {}),
          connectionTimeout: this.options.connectionTimeout ?? 3000,
          logLevel,
          logger: createKafkaLogger(logLevel),
        },
      } as KafkaJS.CommonConstructorConfig);

      const producer = kafka.producer({
        "linger.ms": 0,
        ...(this.options.rdkafka as Record<string, unknown>),
        kafkaJS: {
          acks: -1,
          idempotent: true,
        },
      } as KafkaJS.ProducerConstructorConfig);

      const admin = kafka.admin({
        ...(this.options.rdkafka as Record<string, unknown>),
      } as KafkaJS.AdminConstructorConfig);

      try {
        await producer.connect();
        await admin.connect();
      } catch (err) {
        await producer.disconnect().catch(() => undefined);
        await admin.disconnect().catch(() => undefined);
        throw err;
      }

      this.kafka = kafka;
      this.producer = producer;
      this.admin = admin;
      logger.debug(
        { brokers: this.options.brokers },
        "Kafka transport connected",
      );
    })().catch((err) => {
      this.connected = undefined;
      throw err;
    });
    return this.connected;
  }

  private ensureTopic(
    topic: string,
    extra: Partial<KafkaJS.ITopicConfig> = {},
  ): Promise<void> {
    let pending = this.ensuredTopics.get(topic);
    if (!pending) {
      pending = (async () => {
        const admin = this.requireAdmin();
        const topicConfig: KafkaJS.ITopicConfig = {
          topic,
          ...(this.options.numPartitions !== undefined
            ? { numPartitions: this.options.numPartitions }
            : {}),
          ...(this.options.replicationFactor !== undefined
            ? { replicationFactor: this.options.replicationFactor }
            : {}),
          ...extra,
        };
        try {
          await admin.createTopics({ topics: [topicConfig] });
        } catch (err) {
          if (!isTopicAlreadyExists(err, this.lib.ErrorCodes)) throw err;
        }
      })().catch((err) => {
        this.ensuredTopics.delete(topic);
        throw err;
      });
      this.ensuredTopics.set(topic, pending);
    }
    return pending;
  }

  private ensureDlqTopic(): Promise<void> {
    return this.ensureTopic(this.dlqTopic, {
      numPartitions: 1,
      configEntries: [{ name: "cleanup.policy", value: "compact" }],
    });
  }

  /**
   * Fetch partition watermarks for `topic`, waiting briefly after topic
   * creation until every partition leader reports non-negative offsets.
   */
  private async fetchReadyTopicOffsets(topic: string) {
    const admin = this.requireAdmin();
    const expected =
      topic === this.dlqTopic ? 1 : (this.options.numPartitions ?? 1);
    const isReady = (
      list: Array<{ partition: number; high: string; low: string }>,
    ) =>
      list.length >= expected &&
      list.every((w) => Number(w.high) >= 0 && Number(w.low) >= 0);

    let watermarks = await admin.fetchTopicOffsets(topic);
    for (let attempt = 0; attempt < 20 && !isReady(watermarks); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      watermarks = await admin.fetchTopicOffsets(topic);
    }
    return watermarks;
  }

  /**
   * Commit current end offsets for `groupId` on any partition of `topic` that
   * has no committed offset yet. That marks the group's starting point before
   * `ensureGroup()` or `subscribe()` returns, avoiding a race with messages
   * published while the consumer group is still rebalancing.
   */
  private async seedGroupOffsets(
    topic: string,
    groupId: string,
    existingConsumer?: KafkaJS.Consumer,
  ): Promise<void> {
    const admin = this.requireAdmin();
    const [committed, watermarks] = await Promise.all([
      admin.fetchOffsets({ groupId, topics: [topic] }),
      this.fetchReadyTopicOffsets(topic),
    ]);
    if (!watermarks.length) return;

    const committedPartitions = new Set<number>();
    for (const entry of committed) {
      if (entry.topic !== topic) continue;
      for (const p of entry.partitions) {
        if (Number(p.offset) >= 0) committedPartitions.add(p.partition);
      }
    }

    const offsets = watermarks
      .filter(
        (w) => !committedPartitions.has(w.partition) && Number(w.high) >= 0,
      )
      .map((w) => ({
        topic,
        partition: w.partition,
        offset: w.high,
      }));
    if (!offsets.length) return;

    if (existingConsumer) {
      await existingConsumer.commitOffsets(offsets);
      return;
    }

    const temp = this.requireKafka().consumer({
      ...(this.options.rdkafka as Record<string, unknown>),
      kafkaJS: { groupId, fromBeginning: false },
    } as KafkaJS.ConsumerConstructorConfig);
    await temp.connect();
    try {
      await temp.commitOffsets(offsets);
    } finally {
      await temp.disconnect().catch(() => undefined);
    }
  }

  async ensureGroup(type: string, group: string): Promise<void> {
    await this.connect();
    const topic = this.topicName(type);
    await this.ensureTopic(topic);
    await this.seedGroupOffsets(topic, this.groupId(group));
  }

  async publish(
    envelope: MessageEnvelope,
    options: PublishOptions = {},
  ): Promise<void> {
    if (options.delay && options.delay > 0) {
      throw new Error(
        "[Megh Messaging] The \"kafka\" transport does not support delayed messages.",
      );
    }
    await this.connect();
    const topic = this.topicName(envelope.type);
    await this.ensureTopic(topic);
    const value = Buffer.from(
      encodeEnvelope(envelope, this.options.maxPayloadBytes),
    );
    await this.requireProducer().send({
      topic,
      messages: [
        {
          key: envelope.id,
          value,
          headers: {
            "content-type": "application/cloudevents+json",
            ce_id: envelope.id,
            ce_type: envelope.type,
          },
        },
      ],
    });
  }

  async subscribe(
    type: string,
    options: SubscribeOptions,
    handler: DeliveryHandler,
  ): Promise<Subscription> {
    await this.connect();
    const topic = this.topicName(type);
    const groupId = this.groupId(options.group);
    await this.ensureTopic(topic);

    const consumer = this.requireKafka().consumer({
      ...(this.options.rdkafka as Record<string, unknown>),
      kafkaJS: {
        groupId,
        fromBeginning: false,
      },
    } as KafkaJS.ConsumerConstructorConfig);

    await consumer.connect();
    try {
      await this.seedGroupOffsets(topic, groupId, consumer);
      await consumer.subscribe({ topics: [topic] });
      await consumer.run({
        partitionsConsumedConcurrently: options.concurrency ?? 1,
        eachMessage: async ({ message }) => {
          if (!message.value) return;
          let envelope: MessageEnvelope;
          try {
            envelope = decodeEnvelope(message.value);
          } catch (err) {
            logger.error(
              { err, topic, group: options.group },
              "Dropping malformed message",
            );
            return;
          }
          if (envelope.meghtarget && envelope.meghtarget !== options.group) {
            return;
          }
          // Throwing causes the client to seek back to this offset instead of storing it.
          await handler(envelope);
        },
      });
    } catch (err) {
      await consumer.disconnect().catch(() => undefined);
      throw err;
    }

    const active: ActiveConsumer = {
      consumer,
      groupId,
      ephemeral: !!options.ephemeral,
      closed: false,
    };
    this.consumers.add(active);

    return {
      close: async () => {
        if (active.closed) return;
        active.closed = true;
        this.consumers.delete(active);
        await consumer.disconnect().catch(() => undefined);
        if (active.ephemeral) {
          await this.admin?.deleteGroups([groupId]).catch(() => undefined);
        }
      },
    };
  }

  async deadLetter(letter: Omit<DeadLetter, "id">): Promise<void> {
    await this.connect();
    await this.ensureDlqTopic();
    const id = randomUUID();
    await this.requireProducer().send({
      topic: this.dlqTopic,
      messages: [
        {
          key: id,
          value: Buffer.from(JSON.stringify({ ...letter, id })),
          headers: { "content-type": "application/json" },
        },
      ],
    });
  }

  /**
   * Read active dead letters from the compacted DLQ topic, oldest first.
   * Fine for an operator's CLI; not meant for hot paths.
   */
  async listDeadLetters(limit = 100): Promise<DeadLetter[]> {
    await this.connect();
    await this.ensureDlqTopic();
    const admin = this.requireAdmin();
    const watermarks = await this.fetchReadyTopicOffsets(this.dlqTopic);
    const targets = new Map<number, bigint>();
    for (const w of watermarks) {
      const low = BigInt(w.low);
      const high = BigInt(w.high);
      if (high > low) targets.set(w.partition, high - 1n);
    }
    if (targets.size === 0) return [];

    const readerGroup = `${this.dlqTopic}.reader.${randomUUID()}`;
    const consumer = this.requireKafka().consumer({
      ...(this.options.rdkafka as Record<string, unknown>),
      kafkaJS: {
        groupId: readerGroup,
        fromBeginning: true,
        autoCommit: false,
      },
    } as KafkaJS.ConsumerConstructorConfig);

    const letters = new Map<string, DeadLetter>();
    await consumer.connect();
    try {
      await consumer.subscribe({ topics: [this.dlqTopic] });
      await new Promise<void>((resolve, reject) => {
        let idleTimer: ReturnType<typeof setTimeout> | undefined;
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (idleTimer) clearTimeout(idleTimer);
          resolve();
        };
        const bumpIdle = (ms: number) => {
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(finish, ms);
        };
        // Safety bound if the last record on a compacted segment was cleaned away.
        bumpIdle(10_000);

        consumer
          .run({
            eachMessage: async ({ partition, message }) => {
              const key = message.key?.toString("utf8");
              if (message.value === null) {
                if (key) letters.delete(key);
              } else {
                try {
                  const parsed = JSON.parse(
                    message.value.toString("utf8"),
                  ) as DeadLetter;
                  const id = key || parsed.id;
                  if (id) {
                    letters.delete(id);
                    letters.set(id, parsed);
                  }
                } catch {
                  // ignore malformed DLQ record
                }
              }
              const target = targets.get(partition);
              if (target !== undefined && BigInt(message.offset) >= target) {
                targets.delete(partition);
              }
              if (targets.size === 0) finish();
              else bumpIdle(1500);
            },
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              if (idleTimer) clearTimeout(idleTimer);
              reject(err);
            }
          });
      });
    } finally {
      await consumer.disconnect().catch(() => undefined);
      await admin.deleteGroups([readerGroup]).catch(() => undefined);
    }

    return [...letters.values()].slice(0, limit);
  }

  async retryDeadLetter(id: string): Promise<boolean> {
    const all = await this.listDeadLetters(Infinity);
    const found = all.find((letter) => letter.id === id);
    if (!found) return false;

    const topic = this.topicName(found.envelope.type);
    await this.ensureTopic(topic);
    const targeted: MessageEnvelope = {
      ...found.envelope,
      meghtarget: found.group,
    };
    const producer = this.requireProducer();
    await producer.send({
      topic,
      messages: [
        {
          key: targeted.id,
          value: Buffer.from(
            encodeEnvelope(targeted, this.options.maxPayloadBytes),
          ),
          headers: {
            "content-type": "application/cloudevents+json",
            ce_id: targeted.id,
            ce_type: targeted.type,
          },
        },
      ],
    });
    await producer.send({
      topic: this.dlqTopic,
      messages: [{ key: id, value: null }],
    });
    return true;
  }

  async discardDeadLetter(id: string): Promise<boolean> {
    const all = await this.listDeadLetters(Infinity);
    if (!all.some((letter) => letter.id === id)) return false;

    await this.requireProducer().send({
      topic: this.dlqTopic,
      messages: [{ key: id, value: null }],
    });
    return true;
  }

  async ping(): Promise<void> {
    await this.connect();
    await this.requireAdmin().listTopics({
      timeout: this.options.connectionTimeout ?? 3000,
    });
  }

  async close(): Promise<void> {
    const running = [...this.consumers];
    this.consumers.clear();
    await Promise.all(
      running.map(async (active) => {
        active.closed = true;
        await active.consumer.disconnect().catch(() => undefined);
        if (active.ephemeral) {
          await this.admin
            ?.deleteGroups([active.groupId])
            .catch(() => undefined);
        }
      }),
    );
    await this.producer?.disconnect().catch(() => undefined);
    await this.admin?.disconnect().catch(() => undefined);
    this.ensuredTopics.clear();
    this.producer = undefined;
    this.admin = undefined;
    this.kafka = undefined;
    this.connected = undefined;
  }

  raw(): unknown {
    return this.kafka;
  }

  private requireKafka(): KafkaJS.Kafka {
    if (!this.kafka) {
      throw new Error("[Megh Messaging] Kafka is not connected.");
    }
    return this.kafka;
  }

  private requireProducer(): KafkaJS.Producer {
    if (!this.producer) {
      throw new Error("[Megh Messaging] Kafka is not connected.");
    }
    return this.producer;
  }

  private requireAdmin(): KafkaJS.Admin {
    if (!this.admin) {
      throw new Error("[Megh Messaging] Kafka is not connected.");
    }
    return this.admin;
  }
}

function createKafkaLogger(
  initialLevel: KafkaJS.logLevel,
  namespace?: string,
): KafkaJS.Logger {
  let level = initialLevel;
  const meta = (extra?: object) =>
    namespace ? { namespace, ...extra } : (extra ?? {});
  return {
    error: (msg, extra) => {
      if (level >= 1) logger.error(meta(extra), msg);
    },
    warn: (msg, extra) => {
      if (level >= 2) logger.warn(meta(extra), msg);
    },
    info: (msg, extra) => {
      if (level >= 3) logger.debug(meta(extra), msg);
    },
    debug: (msg, extra) => {
      if (level >= 4) logger.debug(meta(extra), msg);
    },
    namespace: (ns, nsLevel) =>
      createKafkaLogger(
        nsLevel ?? level,
        namespace ? `${namespace}:${ns}` : ns,
      ),
    setLogLevel: (next) => {
      level = next;
    },
  };
}

function isTopicAlreadyExists(
  err: unknown,
  codes?: { ERR_TOPIC_ALREADY_EXISTS?: number },
): boolean {
  const code = codes?.ERR_TOPIC_ALREADY_EXISTS ?? 36;
  const check = (one: unknown) => {
    const candidate = one as { code?: unknown; message?: unknown } | null;
    return (
      candidate?.code === code ||
      /already exists/i.test(String(candidate?.message ?? ""))
    );
  };
  if (check(err)) return true;
  const errors = (err as { errors?: unknown[] } | null)?.errors;
  return Array.isArray(errors) && errors.length > 0 && errors.every(check);
}
