import "reflect-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Container } from "../di";
import { SocketIoServer } from "../realtime/websocket";
import {
  DispatchNow,
  SocketContextService,
  SocketEventDispatcher,
} from "./socket-dispatcher";

function fakeIo() {
  const emit = vi.fn();
  const io = { emit, to: vi.fn(() => ({ emit })) };
  vi.spyOn(Container, "get").mockImplementation(((token: unknown) =>
    token === SocketIoServer ? io : { getSocket: () => undefined }) as any);
  return { io, emit };
}

describe("SocketEventDispatcher transports", () => {
  afterEach(() => vi.restoreAllMocks());

  it("emits over Socket.IO by default", async () => {
    const { emit } = fakeIo();
    await new SocketEventDispatcher().dispatch("chat", { text: "hi" });
    expect(emit).toHaveBeenCalledWith("chat", { text: "hi" });
  });

  it.each(["kafka", "rabbitmq"])(
    "throws for the unimplemented %s transport instead of ignoring it",
    async (transport) => {
      const { emit } = fakeIo();
      await expect(
        new SocketEventDispatcher().dispatch(
          "chat",
          {},
          {
            transports: ["socket", transport as any],
            retry: 3,
            retryDelay: 10_000,
          },
        ),
      ).rejects.toThrow(`Transport "${transport}" is not implemented`);
      // Nothing is emitted, and the error is not retried (it would time out).
      expect(emit).not.toHaveBeenCalled();
    },
  );
});

/** Socket.IO plus, optionally, a current client socket in the context. */
function fakeIoWithSocket(withSocket: boolean) {
  const ioEmit = vi.fn();
  const io = { emit: ioEmit, to: vi.fn(() => ({ emit: ioEmit })) };
  const socketEmit = vi.fn();
  const socket = {
    broadcast: { emit: socketEmit, to: vi.fn(() => ({ emit: socketEmit })) },
  };
  const dispatcher = new SocketEventDispatcher();
  vi.spyOn(Container, "get").mockImplementation(((token: unknown) => {
    if (token === SocketIoServer) return io;
    if (token === SocketEventDispatcher) return dispatcher;
    return { getSocket: () => (withSocket ? socket : undefined) };
  }) as any);
  return { io, ioEmit, socket, socketEmit, dispatcher };
}

describe("SocketEventDispatcher targets", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("emits to a room through the server", async () => {
    const { io, ioEmit } = fakeIoWithSocket(false);
    await new SocketEventDispatcher().dispatch("chat", 1, { room: "r1" });
    expect(io.to).toHaveBeenCalledWith("r1");
    expect(ioEmit).toHaveBeenCalledWith("chat", 1);
  });

  it("broadcasts from the current socket, leaving the sender out", async () => {
    const { socket, socketEmit, ioEmit } = fakeIoWithSocket(true);
    const dispatcher = new SocketEventDispatcher();

    await dispatcher.dispatch("typing", "a", { broadcast: true });
    await dispatcher.dispatch("typing", "b", { broadcast: true, room: "r1" });

    expect(socket.broadcast.to).toHaveBeenCalledWith("r1");
    expect(socketEmit.mock.calls).toEqual([
      ["typing", "a"],
      ["typing", "b"],
    ]);
    expect(ioEmit).not.toHaveBeenCalled();
  });

  it("falls back to the server when broadcasting outside a socket", async () => {
    const { ioEmit } = fakeIoWithSocket(false);
    await new SocketEventDispatcher().dispatch("typing", "a", {
      broadcast: true,
    });
    expect(ioEmit).toHaveBeenCalledWith("typing", "a");
  });

  it("retries a failed emit with a growing delay, then gives up", async () => {
    vi.useFakeTimers();
    const { ioEmit } = fakeIoWithSocket(false);
    ioEmit.mockImplementation(() => {
      throw new Error("socket down");
    });

    const result = new SocketEventDispatcher()
      .dispatch("chat", 1, { retry: 2, retryDelay: 100 })
      .catch((err: Error) => err);
    await vi.advanceTimersByTimeAsync(0);
    expect(ioEmit).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100); // first wait: 100 ms
    expect(ioEmit).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(199); // second wait: 200 ms
    expect(ioEmit).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(ioEmit).toHaveBeenCalledTimes(3);
    expect(((await result) as Error).message).toBe("socket down");
  });

  it("succeeds on a retry", async () => {
    const { ioEmit } = fakeIoWithSocket(false);
    ioEmit.mockImplementationOnce(() => {
      throw new Error("blip");
    });
    await new SocketEventDispatcher().dispatch("chat", 1, {
      retry: 1,
      retryDelay: 1,
    });
    expect(ioEmit).toHaveBeenCalledTimes(2);
  });
});

describe("SocketContextService", () => {
  it("exposes the socket only inside run()", async () => {
    const context = new SocketContextService();
    const socket = { id: "s1" } as any;
    let inside: unknown;
    await context.run(socket, async () => {
      await Promise.resolve();
      inside = context.getSocket();
    });
    expect(inside).toBe(socket);
    expect(context.getSocket()).toBeUndefined();
  });
});

describe("@DispatchNow", () => {
  afterEach(() => vi.restoreAllMocks());

  it("emits the method's result and still returns it", async () => {
    const { ioEmit, io } = fakeIoWithSocket(false);
    class ChatService {
      @DispatchNow("message:sent", { room: "general" })
      async send(text: string) {
        return { text };
      }
    }

    await expect(new ChatService().send("hi")).resolves.toEqual({
      text: "hi",
    });
    expect(io.to).toHaveBeenCalledWith("general");
    expect(ioEmit).toHaveBeenCalledWith("message:sent", { text: "hi" });
  });

  it("emits nothing when the method throws", async () => {
    const { ioEmit } = fakeIoWithSocket(false);
    class ChatService {
      @DispatchNow("message:sent")
      async send(): Promise<void> {
        throw new Error("invalid");
      }
    }

    await expect(new ChatService().send()).rejects.toThrow("invalid");
    expect(ioEmit).not.toHaveBeenCalled();
  });
});
