import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeghApplication } from "../core/application";
import { MeghFeature } from "../core/feature";
import { Controller, MeghRequest } from "../http/controller";
import { Get } from "../http/route-methods";
import { AuthUser } from "../http/params";
import {
  AppMiddleware,
  Authorized,
  CanAuthorize,
  MeghMiddleware,
  Public,
  UseMiddlewares,
  createAuthorizedDecorator,
} from "../http/middleware";
import { AppService } from "../common/decorators";
import { Authenticate, MeghAuthentication } from "./authentication";
import { gate } from "./gate";
import { handshakeAuthentication } from "../realtime/handshake";
import { fastPath } from "../common/utils/fast-path";
import { requestContext } from "../observability/request-context";
import type { HttpRequest } from "../core/types";

type AuthUserInfo = { id: number; via: string; role?: string };

let sessionCalls = 0;
let jwtCalls = 0;
let apiKeyCalls = 0;

@AppService
class SessionAuth extends MeghAuthentication<AuthUserInfo> {
  authenticate(req: HttpRequest) {
    sessionCalls++;
    const v = req.headers["x-session"];
    return typeof v === "string"
      ? {
          id: Number(v),
          via: "session",
          role: String(req.headers["x-role"] ?? "member"),
        }
      : null;
  }
}

@AppService
class JwtAuth extends MeghAuthentication<AuthUserInfo> {
  authenticate(req: HttpRequest) {
    jwtCalls++;
    const h = req.headers.authorization;
    if (typeof h === "string" && h.startsWith("Bearer ")) {
      return { id: 10, via: "jwt", role: h.slice(7) };
    }
    return null;
  }
}

@AppService
class ApiKeyAuth extends MeghAuthentication<AuthUserInfo> {
  authenticate(req: HttpRequest) {
    apiKeyCalls++;
    const key = req.headers["x-api-key"];
    return key === "secret-key"
      ? { id: 99, via: "apiKey", role: "service" }
      : null;
  }
}

@CanAuthorize
class FailOpenAttemptAuthorizer {
  authorize(req: HttpRequest): any {
    const mode = req.headers["x-mode"];
    if (mode === "true") return true;
    if (mode === "undefined") return undefined;
    if (mode === "null") return null;
    if (mode === "object") return req;
    if (mode === "string") return "ok";
    return false;
  }
}

@CanAuthorize
class RoleAuthz {
  authorize(req: HttpRequest, options?: { roles?: string[] }) {
    const user = (req as any).user as AuthUserInfo | undefined;
    if (!user) return false;
    return !options?.roles || options.roles.includes(user.role ?? "");
  }
}

const RequireRole = createAuthorizedDecorator<{
  roles: ("admin" | "service")[];
}>("roles");

const apps: MeghApplication[] = [];

async function boot(setup: (app: MeghApplication) => void) {
  const app = MeghApplication.getInternalApp({ autoloadPlugins: false });
  app.useErrorLogger(false);
  setup(app);
  apps.push(app);
  await app.run(0);
  return app;
}

beforeEach(() => {
  sessionCalls = 0;
  jwtCalls = 0;
  apiKeyCalls = 0;
  fastPath.enabled = true;
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  fastPath.enabled = true;
  await Promise.all(apps.splice(0).map((a) => a.close()));
  vi.restoreAllMocks();
});

describe("multi-handler useAuthentication and @Authenticate", () => {
  it("tries array of authentication handlers in order and stops on first user", async () => {
    @Controller("/chain")
    class ChainController {
      @Get("/me")
      me(@AuthUser() user: AuthUserInfo) {
        return { user: user ?? null };
      }
    }

    const app = await boot((a) =>
      a
        .useAuthentication([SessionAuth, JwtAuth, ApiKeyAuth])
        .useControllers([ChainController]),
    );

    const bySession = await app.inject({
      url: "/chain/me",
      headers: { "x-session": "5", authorization: "Bearer admin" },
    });
    expect(bySession.json().user).toMatchObject({ id: 5, via: "session" });
    expect(sessionCalls).toBe(1);
    expect(jwtCalls).toBe(0);
    expect(apiKeyCalls).toBe(0);

    const byApiKey = await app.inject({
      url: "/chain/me",
      headers: { "x-api-key": "secret-key" },
    });
    expect(byApiKey.json().user).toMatchObject({ id: 99, via: "apiKey" });
    expect(sessionCalls).toBe(2);
    expect(jwtCalls).toBe(1);
    expect(apiKeyCalls).toBe(1);
  });

  it("supports named authentication map and @Authenticate() on controller, method, and inline route", async () => {
    @Authenticate("jwt")
    @Controller("/named")
    class NamedController {
      @Get("/jwt-only")
      jwtOnly(@AuthUser() user: AuthUserInfo) {
        return { user: user ?? null };
      }

      @Authenticate("apiKey")
      @Get("/key-only")
      keyOnly(@AuthUser() user: AuthUserInfo) {
        return { user: user ?? null };
      }

      @Authenticate(["session", "apiKey"])
      @Get("/either")
      either(@AuthUser() user: AuthUserInfo) {
        return { user: user ?? null };
      }
    }

    const app = await boot((a) => {
      a.useAuthentication({
        session: SessionAuth,
        jwt: JwtAuth,
        apiKey: ApiKeyAuth,
      })
        .useControllers([NamedController])
        .mapGet("/inline-key", (req: any) => ({ user: req.user ?? null }))
        .authenticate("apiKey");
    });

    // Session header is ignored on jwt-only route
    const r1 = await app.inject({
      url: "/named/jwt-only",
      headers: { "x-session": "1" },
    });
    expect(r1.json().user).toBeNull();
    expect(sessionCalls).toBe(0);
    expect(jwtCalls).toBe(1);

    // Bearer header works on jwt-only
    const r2 = await app.inject({
      url: "/named/jwt-only",
      headers: { authorization: "Bearer admin" },
    });
    expect(r2.json().user).toMatchObject({ via: "jwt" });

    // Method @Authenticate("apiKey") overrides class @Authenticate("jwt")
    const r3 = await app.inject({
      url: "/named/key-only",
      headers: { authorization: "Bearer admin", "x-api-key": "secret-key" },
    });
    expect(r3.json().user).toMatchObject({ via: "apiKey" });

    // Inline .authenticate("apiKey")
    const r4 = await app.inject({
      url: "/inline-key",
      headers: { "x-session": "1", "x-api-key": "secret-key" },
    });
    expect(r4.json().user).toMatchObject({ via: "apiKey" });
  });

  it("rejects unknown scheme names at boot and invalid useAuthentication inputs", async () => {
    const app = MeghApplication.getInternalApp({ autoloadPlugins: false });
    expect(() => app.useAuthentication([] as any)).toThrow(
      /expects an authentication class/,
    );
    expect(() => app.useAuthentication({} as any)).toThrow(
      /expects an authentication class/,
    );
    expect(() => app.useAuthentication({ bad: "nope" } as any)).toThrow(
      /expects an authentication class/,
    );

    @Controller("/bad-scheme")
    class BadSchemeController {
      @Authenticate("missing")
      @Get("/")
      get() {
        return { ok: true };
      }
    }
    app
      .useAuthentication({ jwt: JwtAuth })
      .useControllers([BadSchemeController]);
    await expect(app.run(0)).rejects.toThrow(
      /No authentication handler registered under the name "missing"/,
    );
    await app.close();
  });

  it("runs Socket.IO handshakeAuthentication across an array of handlers", async () => {
    const mw = handshakeAuthentication([new SessionAuth(), new JwtAuth()]);
    const socket: any = {
      handshake: { headers: {}, auth: { token: "admin" }, query: {} },
      data: {},
    };
    const next = vi.fn();
    await mw(socket, next);
    expect(next).toHaveBeenCalledWith();
    expect(socket.data.user).toMatchObject({ via: "jwt", role: "admin" });
  });
});

describe("fail-closed authorize() and createAuthorizedDecorator", () => {
  it.each([true, false])(
    "denies with 403 unless authorize() explicitly returns true (fastPath=%s)",
    async (useFast) => {
      fastPath.enabled = useFast;

      @Controller("/strict")
      class StrictController {
        @Authorized()
        @Get("/")
        get() {
          return { ok: true };
        }
      }

      const app = await boot((a) => {
        a.useAuthorization(FailOpenAttemptAuthorizer)
          .useControllers([StrictController])
          .mapGet("/inline-strict", () => ({ ok: true }))
          .authorized();
      });

      for (const url of ["/strict", "/inline-strict"]) {
        expect(
          (await app.inject({ url, headers: { "x-mode": "true" } })).statusCode,
        ).toBe(200);
        expect(
          (await app.inject({ url, headers: { "x-mode": "undefined" } }))
            .statusCode,
        ).toBe(403);
        expect(
          (await app.inject({ url, headers: { "x-mode": "null" } })).statusCode,
        ).toBe(403);
        expect(
          (await app.inject({ url, headers: { "x-mode": "object" } }))
            .statusCode,
        ).toBe(403);
        expect(
          (await app.inject({ url, headers: { "x-mode": "string" } }))
            .statusCode,
        ).toBe(403);
        expect(
          (await app.inject({ url, headers: { "x-mode": "false" } }))
            .statusCode,
        ).toBe(403);
      }
    },
  );

  it("supports createAuthorizedDecorator bound to a named authorizer", async () => {
    @Controller("/typed")
    class TypedController {
      @RequireRole({ roles: ["admin"] })
      @Get("/admin")
      admin() {
        return { ok: true };
      }
    }

    const app = await boot((a) =>
      a
        .useAuthentication(JwtAuth)
        .useAuthorization({ roles: RoleAuthz })
        .useControllers([TypedController]),
    );

    expect(
      (
        await app.inject({
          url: "/typed/admin",
          headers: { authorization: "Bearer member" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          url: "/typed/admin",
          headers: { authorization: "Bearer admin" },
        })
      ).statusCode,
    ).toBe(200);
  });
});

describe("feature-level authorization, authentication, and post-auth middleware", () => {
  it("protects a feature with useAuthorization, narrows with useAuthentication, and exposes user to feature middleware", async () => {
    @AppMiddleware
    class ReadUserMw extends MeghMiddleware {
      async invoke(req: HttpRequest) {
        (req as any).seenUserInMw =
          requestContext.getUser<AuthUserInfo>()?.via ?? null;
        return req;
      }
    }

    @Controller("/invoices")
    class InvoicesController {
      @Get("/")
      list(@AuthUser() user: AuthUserInfo, @MeghRequest() req: any) {
        return { user, seenUserInMw: req.seenUserInMw };
      }

      @Public()
      @Get("/webhook")
      webhook() {
        return { ok: "webhook" };
      }
    }

    @Public()
    @Controller("/public-info")
    class PublicInfoController {
      @Get("/")
      info() {
        return { info: true };
      }
    }

    const billing = new MeghFeature("billing")
      .usePrefix("/billing")
      .useAuthentication("apiKey")
      .useMiddlewares([ReadUserMw])
      .useAuthorization({ roles: ["service"] })
      .useControllers([InvoicesController, PublicInfoController]);

    const app = await boot((a) =>
      a
        .useAuthentication({ session: SessionAuth, apiKey: ApiKeyAuth })
        .useAuthorization(RoleAuthz)
        .useFeatures([billing]),
    );

    // Session auth is ignored because feature narrowed to "apiKey"
    expect(
      (
        await app.inject({
          url: "/billing/invoices",
          headers: { "x-session": "1", "x-role": "service" },
        })
      ).statusCode,
    ).toBe(403);
    expect(sessionCalls).toBe(0);

    // Valid API key passes feature auth
    const ok = await app.inject({
      url: "/billing/invoices",
      headers: { "x-api-key": "secret-key" },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user).toMatchObject({ via: "apiKey" });
    expect(ok.json().seenUserInMw).toBe("apiKey");

    // Method @Public() and controller @Public() opt out of feature authorization
    expect(
      (await app.inject({ url: "/billing/invoices/webhook" })).statusCode,
    ).toBe(200);
    expect((await app.inject({ url: "/billing/public-info" })).statusCode).toBe(
      200,
    );
  });
});

describe("@Public({ skipAuth: true })", () => {
  it.each([true, false])(
    "skips useAuthentication when skipAuth is true, but keeps it when omitted (fastPath=%s)",
    async (useFast) => {
      fastPath.enabled = useFast;

      @Controller("/pub")
      class PubController {
        @Public()
        @Get("/soft")
        soft(@AuthUser() user: AuthUserInfo) {
          return { user: user ?? null };
        }

        @Public({ skipAuth: true })
        @Get("/fast")
        fast(@AuthUser() user: AuthUserInfo) {
          return { user: user ?? null };
        }
      }

      @Public({ skipAuth: true })
      @Controller("/open-ctrl")
      class OpenCtrl {
        @Get("/ping")
        ping(@AuthUser() user: AuthUserInfo) {
          return { user: user ?? null };
        }

        @Authorized()
        @Get("/guarded")
        guarded(@AuthUser() user: AuthUserInfo) {
          return { user };
        }
      }

      const app = await boot((a) => {
        a.useAuthentication(SessionAuth)
          .useAuthorization(RoleAuthz, { default: "authenticated" })
          .useControllers([PubController, OpenCtrl])
          .mapGet("/inline-fast", (req: any) => ({ user: req.user ?? null }))
          .public({ skipAuth: true });
      });

      const soft = await app.inject({
        url: "/pub/soft",
        headers: { "x-session": "7" },
      });
      expect(soft.statusCode).toBe(200);
      expect(soft.json().user).toMatchObject({ id: 7 });
      expect(sessionCalls).toBe(1);

      const fast = await app.inject({
        url: "/pub/fast",
        headers: { "x-session": "7" },
      });
      expect(fast.statusCode).toBe(200);
      expect(fast.json().user).toBeNull();
      expect(sessionCalls).toBe(1); // not called!

      const ping = await app.inject({
        url: "/open-ctrl/ping",
        headers: { "x-session": "7" },
      });
      expect(ping.statusCode).toBe(200);
      expect(ping.json().user).toBeNull();
      expect(sessionCalls).toBe(1); // still not called!

      // @Authorized() on a method inside a @Public({ skipAuth: true }) controller DOES run authn
      const guarded = await app.inject({
        url: "/open-ctrl/guarded",
        headers: { "x-session": "7" },
      });
      expect(guarded.statusCode).toBe(200);
      expect(guarded.json().user).toMatchObject({ id: 7 });
      expect(sessionCalls).toBe(2);

      // Inline .public({ skipAuth: true })
      const inlineFast = await app.inject({
        url: "/inline-fast",
        headers: { "x-session": "7" },
      });
      expect(inlineFast.statusCode).toBe(200);
      expect(inlineFast.json().user).toBeNull();
      expect(sessionCalls).toBe(2); // still not called!
    },
  );
});

describe("app-scoped Gate and async gates", () => {
  it("isolates gates per MeghApplication instance without collisions", async () => {
    @Controller("/check")
    class CheckController {
      @Get("/")
      check() {
        return { allowed: gate.allows("feature-x") };
      }
    }

    const app1 = await boot((a) => {
      a.useAuthentication(SessionAuth);
      a.defineGate("feature-x", () => true);
      a.useControllers([CheckController]);
    });

    const app2 = await boot((a) => {
      a.useAuthentication(SessionAuth);
      a.defineGate("feature-x", () => false);
      a.useControllers([CheckController]);
    });

    const [r1, r2] = await Promise.all([
      app1.inject({ url: "/check", headers: { "x-session": "1" } }),
      app2.inject({ url: "/check", headers: { "x-session": "1" } }),
    ]);

    expect(r1.json()).toEqual({ allowed: true });
    expect(r2.json()).toEqual({ allowed: false });

    // Direct app.gate isolation outside requests
    expect(app1.gate.forUser({ id: 1 }).allows("feature-x")).toBe(true);
    expect(app2.gate.forUser({ id: 1 }).allows("feature-x")).toBe(false);
  });

  it("supports async gates via allowsAsync, deniesAsync, and authorizeAsync", async () => {
    @Controller("/teams")
    class TeamController {
      @Get("/check")
      async check() {
        return {
          allows: await gate.allowsAsync("team-admin", 42),
          denies: await gate.deniesAsync("team-admin", 42),
        };
      }

      @Get("/enforce")
      async enforce() {
        await gate.authorizeAsync("team-admin", 42);
        return { ok: true };
      }
    }

    const app = await boot((a) => {
      a.useAuthentication(SessionAuth);
      a.defineGate("team-admin", async (user: AuthUserInfo, teamId: number) => {
        await Promise.resolve();
        return user.id === 1 && teamId === 42;
      });
      a.useControllers([TeamController]);
    });

    const guest = await app.inject({ url: "/teams/enforce" });
    expect(guest.statusCode).toBe(401);

    const member = await app.inject({
      url: "/teams/enforce",
      headers: { "x-session": "2" },
    });
    expect(member.statusCode).toBe(403);

    const admin = await app.inject({
      url: "/teams/enforce",
      headers: { "x-session": "1" },
    });
    expect(admin.statusCode).toBe(200);

    const check = await app.inject({
      url: "/teams/check",
      headers: { "x-session": "1" },
    });
    expect(check.json()).toEqual({ allows: true, denies: false });

    // forUser async helpers
    await expect(
      app.gate.forUser({ id: 1 }).allowsAsync("team-admin", 42),
    ).resolves.toBe(true);
    await expect(
      app.gate.forUser({ id: 2 }).deniesAsync("team-admin", 42),
    ).resolves.toBe(true);
    await expect(
      app.gate.forUser({ id: 2 }).authorizeAsync("team-admin", 42),
    ).rejects.toThrow(/Forbidden/);
  });
});

describe("@Public() and subclasses", () => {
  it.each([true, false])(
    "does not make a subclass public through an inherited class-level @Public() (fastPath=%s)",
    async (useFast) => {
      fastPath.enabled = useFast;

      @Public()
      @Controller("/open-base")
      class OpenBaseController {
        @Get("/")
        get() {
          return { ok: true };
        }
      }

      @Controller("/admin-users")
      class AdminUsersController extends OpenBaseController {
        @Get("/")
        list() {
          return { users: [] };
        }
      }

      const admin = new MeghFeature("admin")
        .useAuthorization({ roles: ["admin"] })
        .useControllers([AdminUsersController]);

      const app = await boot((a) => {
        a.useAuthentication(SessionAuth)
          .useAuthorization(RoleAuthz, { default: "authenticated" })
          .useControllers([OpenBaseController])
          .useFeatures([admin]);
      });

      // The base class keeps its own @Public().
      expect((await app.inject({ url: "/open-base" })).statusCode).toBe(200);
      // The subclass gets the feature's authorization, not the parent's @Public().
      // RoleAuthz returns false for a guest, so 403 (it doesn't throw 401).
      expect((await app.inject({ url: "/admin-users" })).statusCode).toBe(403);
      expect(
        (
          await app.inject({
            url: "/admin-users",
            headers: { "x-session": "1", "x-role": "member" },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            url: "/admin-users",
            headers: { "x-session": "1", "x-role": "admin" },
          })
        ).statusCode,
      ).toBe(200);
    },
  );

  it.each([true, false])(
    "does not carry a parent method's @Public() to an override (fastPath=%s)",
    async (useFast) => {
      fastPath.enabled = useFast;

      class BaseController {
        @Public()
        @Get("/status")
        status() {
          return { status: "base" };
        }

        @Public()
        @Get("/ping")
        ping() {
          return { pong: "base" };
        }
      }

      @Controller("/svc")
      class ServiceController extends BaseController {
        // Keeps the inherited route, not the inherited @Public().
        override status() {
          return { status: "override" };
        }

        // Public again because it says so itself.
        @Public()
        override ping() {
          return { pong: "override" };
        }
      }

      const app = await boot((a) => {
        a.useAuthentication(SessionAuth)
          .useAuthorization(RoleAuthz, { default: "authenticated" })
          .useControllers([ServiceController]);
      });

      expect((await app.inject({ url: "/svc/status" })).statusCode).toBe(401);
      const signedIn = await app.inject({
        url: "/svc/status",
        headers: { "x-session": "1" },
      });
      expect(signedIn.statusCode).toBe(200);
      expect(signedIn.json()).toEqual({ status: "override" });

      const ping = await app.inject({ url: "/svc/ping" });
      expect(ping.statusCode).toBe(200);
      expect(ping.json()).toEqual({ pong: "override" });
    },
  );
});

describe("auth settings after routes are built", () => {
  it("throws when useAuthentication, useAuthorization or useMiddlewares come too late", async () => {
    class LateMiddleware extends MeghMiddleware {
      invoke() {}
    }

    const app = await boot((a) => {
      a.useAuthentication(SessionAuth).useAuthorization(RoleAuthz);
    });

    expect(() => app.useAuthentication(JwtAuth)).toThrow(
      /useAuthentication\(\) must be called before/,
    );
    expect(() =>
      app.useAuthorization(RoleAuthz, { default: "authenticated" }),
    ).toThrow(/useAuthorization\(\) must be called before/);
    expect(() =>
      app.useMiddlewares([LateMiddleware], { afterAuth: true }),
    ).toThrow(/useMiddlewares\(\) must be called before/);
  });

  it("still accepts them in an onInit hook, before routes are built", async () => {
    @Controller("/late")
    class LateController {
      @Get("/")
      get() {
        return { ok: true };
      }
    }

    const app = await boot((a) => {
      a.useControllers([LateController]);
      a.onInit(() => {
        a.useAuthentication(SessionAuth).useAuthorization(RoleAuthz, {
          default: "authenticated",
        });
      });
    });

    expect((await app.inject({ url: "/late" })).statusCode).toBe(401);
  });
});

describe("sync gate checks on async gates", () => {
  it("does not leave the gate's rejected Promise unhandled", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => void unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      const app = await boot((a) => {
        a.defineGate("db-backed", async () => {
          await new Promise((r) => setTimeout(r, 5));
          throw new Error("db down");
        });
      });

      expect(() => app.gate.forUser({ id: 1 }).allows("db-backed")).toThrow(
        /returned a Promise/,
      );
      await new Promise((r) => setTimeout(r, 50));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
