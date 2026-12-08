/**
 * @Listener({ broadcast: true }): every instance handles each event. Its own
 * file, because @Listener registers globally.
 */
import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Messaging } from "../messaging/bus";
import { MemoryTransport } from "../messaging/transports/memory";
import {
  DistributedEvent,
  Listener,
  startListeners,
  stopListeners,
} from "./distributed";
import {
  EventDispatcher,
  MeghEvent,
  MeghEventListener,
} from "./event-registry";

@DistributedEvent("cache.cleared")
class CacheCleared extends MeghEvent<{ key: string }> {}

const seen: string[] = [];

@Listener(CacheCleared, { broadcast: true })
class ClearLocalCache extends MeghEventListener<CacheCleared> {
  async handler(event: CacheCleared) {
    seen.push(`broadcast:${event.payload.key}`);
  }
}

@Listener(CacheCleared)
class AuditCacheClear extends MeghEventListener<CacheCleared> {
  async handler(event: CacheCleared) {
    seen.push(`shared:${event.payload.key}`);
  }
}
void ClearLocalCache;
void AuditCacheClear;

beforeEach(() => {
  seen.length = 0;
  Messaging.configure({ transport: "memory", retry: { retries: 0 } });
});

afterEach(async () => {
  await stopListeners();
  await Messaging.reset();
});

describe("@Listener({ broadcast: true })", () => {
  it("listens in a group of its own, named after the listener and this instance", async () => {
    const subscribe = vi.spyOn(MemoryTransport.prototype, "subscribe");
    await startListeners();
    const groups = subscribe.mock.calls.map(([, options]) => options);
    subscribe.mockRestore();
    expect(groups).toContainEqual(
      expect.objectContaining({ group: "AuditCacheClear" }),
    );
    expect(groups).toContainEqual(
      expect.objectContaining({
        group: expect.stringMatching(/^ClearLocalCache@/),
        ephemeral: true,
      }),
    );

    await new EventDispatcher().dispatch(new CacheCleared({ key: "users" }));
    await Messaging.whenIdle();
    expect(seen.sort()).toEqual(["broadcast:users", "shared:users"]);
  });
});

describe("@Listener({ broadcast: true }) on a local event", () => {
  it("fails at startup, since a local event never leaves this process", async () => {
    // A fresh module graph, so this listener doesn't join the ones above.
    vi.resetModules();
    const events = await import("./distributed");
    const registry = await import("./event-registry");
    const bus = await import("../messaging/bus");
    bus.Messaging.configure({ transport: "memory" });
    class Tick extends registry.MeghEvent<number> {}
    @events.Listener(Tick, { broadcast: true })
    class OnTick extends registry.MeghEventListener<Tick> {
      async handler() {}
    }
    void OnTick;
    await expect(events.startListeners()).rejects.toThrow(
      /OnTick has broadcast: true, but Tick is a local event.*@DistributedEvent/,
    );
    await bus.Messaging.reset();
  });
});
