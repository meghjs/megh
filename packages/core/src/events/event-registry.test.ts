import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Container } from "../di";
import { SocketIoServer } from "../realtime/websocket";
import {
  EventDispatcher,
  EventQueue,
  EventRegistry,
  MeghEvent,
  MeghEventListener,
  parseDelay,
} from "./event-registry";

class UserCreated extends MeghEvent<{ id: number }> {}
class OrderPlaced extends MeghEvent<{ total: number }> {}

/** A listener that records the payloads it saw. */
function recorder<T extends MeghEvent>(fn?: (event: T) => unknown) {
  const seen: unknown[] = [];
  const listener = {
    handler: vi.fn(async (event: T) => {
      seen.push(event.payload);
      await fn?.(event);
    }),
  };
  return { listener, seen };
}

const registry = EventRegistry.getInstance();
const queue = EventQueue.getInstance();

beforeEach(() => {
  registry.clear();
  queue.clear();
  queue.clearFailed();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("parseDelay", () => {
  it.each([
    [undefined, 0],
    [0, 0],
    [250, 250],
    ["500ms", 500],
    ["5s", 5000],
    ["2m", 120_000],
    ["1h", 3_600_000],
    ["1d", 86_400_000],
    ["2day", 172_800_000],
    ["3days", 259_200_000],
    [" 7s ", 7000],
  ])("parses %j as %d ms", (input, ms) => {
    expect(parseDelay(input as any)).toBe(ms);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects the number %d",
    (input) => {
      expect(() => parseDelay(input)).toThrow("Invalid delay");
    },
  );

  it.each(["", "5", "5 s", "1w", "-5s", "1.5s", "soon"])(
    "rejects the string %j",
    (input) => {
      expect(() => parseDelay(input)).toThrow("Invalid delay format");
    },
  );
});

describe("MeghEvent", () => {
  it("takes its name from the class and stamps the time", () => {
    vi.useFakeTimers({ now: 1_700_000_000_000 });
    const event = new UserCreated({ id: 1 });
    expect(event.name).toBe("UserCreated");
    expect(event.timestamp).toBe(1_700_000_000_000);
    expect(event.payload).toEqual({ id: 1 });
  });
});

describe("EventRegistry", () => {
  it("is a singleton", () => {
    expect(EventRegistry.getInstance()).toBe(registry);
  });

  it("keeps listeners per event class, in registration order", () => {
    const a = recorder().listener;
    const b = recorder().listener;
    const c = recorder().listener;
    registry.register(UserCreated, a);
    registry.register(UserCreated, b);
    registry.register(OrderPlaced, c);

    expect(registry.getListeners(UserCreated).map((e) => e.listener)).toEqual([
      a,
      b,
    ]);
    // An instance resolves to its class.
    expect(
      registry
        .getListeners(new OrderPlaced({ total: 1 }))
        .map((e) => e.listener),
    ).toEqual([c]);
  });

  it("keeps two event classes with the same name apart", () => {
    const make = () => class SameName extends MeghEvent {};
    const [First, Second] = [make(), make()];
    const first = recorder().listener;
    registry.register(First, first);

    expect(First.name).toBe(Second.name);
    expect(registry.getListeners(First)).toHaveLength(1);
    expect(registry.getListeners(Second)).toEqual([]);
  });

  it("returns a copy from getListeners", () => {
    registry.register(UserCreated, recorder().listener);
    registry.getListeners(UserCreated).length = 0;
    expect(registry.getListeners(UserCreated)).toHaveLength(1);
  });

  it("unregisters only the given listener", () => {
    const a = recorder().listener;
    const b = recorder().listener;
    registry.register(UserCreated, a);
    registry.register(UserCreated, b);

    registry.unregister(UserCreated, a);
    expect(registry.getListeners(UserCreated).map((e) => e.listener)).toEqual([
      b,
    ]);

    registry.unregister(UserCreated, b);
    registry.unregister(OrderPlaced, b); // nothing registered: a no-op
    expect(registry.getListeners(UserCreated)).toEqual([]);
  });

  it("claim() returns every listener and removes the one-time ones", () => {
    const persistent = recorder().listener;
    const oneTime = recorder().listener;
    registry.register(UserCreated, persistent);
    registry.once(UserCreated, oneTime);

    const first = registry.claim(UserCreated);
    expect(first.map((e) => [e.listener, e.once])).toEqual([
      [persistent, false],
      [oneTime, true],
    ]);
    expect(registry.claim(UserCreated).map((e) => e.listener)).toEqual([
      persistent,
    ]);
  });

  it("clears one event class or all of them", () => {
    registry.register(UserCreated, recorder().listener);
    registry.register(OrderPlaced, recorder().listener);

    registry.clear(UserCreated);
    expect(registry.getListeners(UserCreated)).toEqual([]);
    expect(registry.getListeners(OrderPlaced)).toHaveLength(1);

    registry.clear();
    expect(registry.getListeners(OrderPlaced)).toEqual([]);
  });
});

describe("EventDispatcher", () => {
  it("runs the event's listeners in order, and only those", async () => {
    const order: string[] = [];
    registry.register(UserCreated, {
      handler: async () => {
        await Promise.resolve();
        order.push("first");
      },
    });
    registry.register(UserCreated, {
      handler: () => void order.push("second"),
    });
    const other = recorder();
    registry.register(OrderPlaced, other.listener);

    await new EventDispatcher().dispatch(new UserCreated({ id: 1 }));

    expect(order).toEqual(["first", "second"]);
    expect(other.listener.handler).not.toHaveBeenCalled();
  });

  it("works with MeghEventListener subclasses", async () => {
    const seen: number[] = [];
    class SendWelcome extends MeghEventListener<UserCreated> {
      handler(event: UserCreated) {
        seen.push(event.payload.id);
      }
    }
    registry.register(UserCreated, new SendWelcome());
    await new EventDispatcher().dispatch(new UserCreated({ id: 7 }));
    expect(seen).toEqual([7]);
  });

  it("isolates a throwing listener from the rest", async () => {
    const after = recorder();
    registry.register(UserCreated, {
      handler: () => {
        throw new Error("boom");
      },
    });
    registry.register(UserCreated, after.listener);

    await expect(
      new EventDispatcher().dispatch(new UserCreated({ id: 1 })),
    ).resolves.toBeUndefined();
    expect(after.seen).toEqual([{ id: 1 }]);
  });

  it("fires a once listener exactly once, even for concurrent dispatches", async () => {
    const once = recorder(() => new Promise((r) => setImmediate(r)));
    registry.once(UserCreated, once.listener);
    const dispatcher = new EventDispatcher();

    await Promise.all([
      dispatcher.dispatch(new UserCreated({ id: 1 })),
      dispatcher.dispatch(new UserCreated({ id: 2 })),
    ]);
    await dispatcher.dispatch(new UserCreated({ id: 3 }));

    expect(once.seen).toEqual([{ id: 1 }]);
  });

  it("runs listeners after the delay", async () => {
    vi.useFakeTimers();
    const { listener, seen } = recorder();
    registry.register(UserCreated, listener);

    await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
      delay: "2s",
    });
    await vi.advanceTimersByTimeAsync(1999);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual([{ id: 1 }]);
  });

  it("binds listeners at dispatch time, not when a delayed run fires", async () => {
    vi.useFakeTimers();
    const early = recorder();
    const late = recorder();
    registry.register(UserCreated, early.listener);

    await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
      delay: 100,
    });
    registry.register(UserCreated, late.listener);
    await vi.advanceTimersByTimeAsync(100);

    expect(early.seen).toEqual([{ id: 1 }]);
    expect(late.seen).toEqual([]);
  });

  it("rejects an invalid delay before running anything", async () => {
    const { listener } = recorder();
    registry.register(UserCreated, listener);
    await expect(
      new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        delay: "soon",
      }),
    ).rejects.toThrow("Invalid delay format");
    expect(listener.handler).not.toHaveBeenCalled();
  });

  describe("queue: true", () => {
    it("runs listeners on a later tick, not inside dispatch()", async () => {
      const { listener, seen } = recorder();
      registry.register(UserCreated, listener);

      await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        queue: true,
      });
      expect(seen).toEqual([]);

      await queue.whenIdle();
      expect(seen).toEqual([{ id: 1 }]);
    });

    it("processes queued events in dispatch order", async () => {
      const { listener, seen } = recorder(
        () => new Promise((r) => setTimeout(r, 1)),
      );
      registry.register(UserCreated, listener);
      const dispatcher = new EventDispatcher();

      for (const id of [1, 2, 3]) {
        await dispatcher.dispatch(new UserCreated({ id }), { queue: true });
      }
      await queue.whenIdle();
      expect(seen).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    });

    it("retries a failing listener, then succeeds", async () => {
      let calls = 0;
      registry.register(UserCreated, {
        handler: () => {
          if (++calls < 3) throw new Error(`fail ${calls}`);
        },
      });

      await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        queue: true,
        retry: 2,
        retryDelay: 1,
      });
      await queue.whenIdle();

      expect(calls).toBe(3);
      expect(queue.getFailedJobs()).toEqual([]);
    });

    it("records a listener that still fails after its retries", async () => {
      const failing = {
        handler: vi.fn(() => {
          throw new Error("down");
        }),
      };
      const healthy = recorder();
      registry.register(UserCreated, failing);
      registry.register(UserCreated, healthy.listener);
      const event = new UserCreated({ id: 1 });

      await new EventDispatcher().dispatch(event, {
        queue: true,
        retry: 1,
        retryDelay: 1,
      });
      await queue.whenIdle();

      expect(failing.handler).toHaveBeenCalledTimes(2);
      expect(healthy.seen).toEqual([{ id: 1 }]);
      const [failed, ...rest] = queue.getFailedJobs();
      expect(rest).toEqual([]);
      expect(failed).toMatchObject({ event, listener: failing, attempts: 2 });
      expect((failed.error as Error).message).toBe("down");

      queue.clearFailed();
      expect(queue.getFailedJobs()).toEqual([]);
    });

    it("waits for a delayed job in whenIdle() and drops it on clear()", async () => {
      vi.useFakeTimers();
      const { listener, seen } = recorder();
      registry.register(UserCreated, listener);

      await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        queue: true,
        delay: "1s",
      });
      let idle = false;
      void queue.whenIdle().then(() => (idle = true));
      await vi.advanceTimersByTimeAsync(500);
      expect(idle).toBe(false);

      queue.clear();
      await vi.advanceTimersByTimeAsync(1000);
      expect(idle).toBe(true);
      expect(seen).toEqual([]);
    });

    it("claims listeners itself when enqueued directly", async () => {
      const once = recorder();
      registry.once(UserCreated, once.listener);

      queue.enqueue(new UserCreated({ id: 1 }), { queue: true });
      queue.enqueue(new UserCreated({ id: 2 }), { queue: true });
      await queue.whenIdle();

      expect(once.seen).toEqual([{ id: 1 }]);
    });
  });

  describe("broadcast", () => {
    function fakeIo(available = true) {
      const emit = vi.fn();
      const io = { emit, to: vi.fn(() => ({ emit })) };
      vi.spyOn(Container, "has").mockImplementation(
        (token: unknown) => available && token === SocketIoServer,
      );
      vi.spyOn(Container, "get").mockImplementation(((token: unknown) =>
        token === SocketIoServer ? io : undefined) as any);
      return { io, emit };
    }

    it("emits { name, payload } on the channel to everyone", async () => {
      const { io, emit } = fakeIo();
      const { listener, seen } = recorder();
      registry.register(UserCreated, listener);

      await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        broadcast: { type: "socket", channel: "users" },
      });

      expect(io.to).not.toHaveBeenCalled();
      expect(emit).toHaveBeenCalledWith("users", {
        name: "UserCreated",
        payload: { id: 1 },
      });
      expect(seen).toEqual([{ id: 1 }]);
    });

    it("emits to a room when given", async () => {
      const { io, emit } = fakeIo();
      await new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
        broadcast: { type: "socket", channel: "users", room: "admins" },
      });
      expect(io.to).toHaveBeenCalledWith("admins");
      expect(emit).toHaveBeenCalledTimes(1);
    });

    it("throws without Socket.IO, before any listener runs", async () => {
      fakeIo(false);
      const { listener } = recorder();
      registry.register(UserCreated, listener);

      await expect(
        new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
          broadcast: { type: "socket", channel: "users" },
        }),
      ).rejects.toThrow("app.useSocketIo()");
      expect(listener.handler).not.toHaveBeenCalled();
    });

    it.each(["kafka", "rabbitmq"])(
      "throws for the unimplemented %s transport",
      async (type) => {
        const { emit } = fakeIo();
        await expect(
          new EventDispatcher().dispatch(new UserCreated({ id: 1 }), {
            broadcast: { type, channel: "users" } as any,
          }),
        ).rejects.toThrow(`Broadcast transport "${type}" is not implemented`);
        expect(emit).not.toHaveBeenCalled();
      },
    );
  });
});
