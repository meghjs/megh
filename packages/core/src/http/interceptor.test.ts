import "reflect-metadata";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppService } from "../common/decorators";
import { fastPath } from "../common/utils/fast-path";
import { MeghApplication } from "../core/application";
import { MeghFeature } from "../core/feature";
import type { HttpRequest } from "../core/types";
import { inject } from "../di";
import {
  type ExceptionFilter,
  UseFilters,
  UnauthorizedException,
} from "../errors";
import { Expose, IsInt, IsString } from "../validator";
import { Controller, MeghRequest } from "./controller";
import {
  AppInterceptor,
  MeghInterceptor,
  UseInterceptors,
  type InterceptorLike,
} from "./interceptor";
import {
  AppMiddleware,
  Authorized,
  CanAuthorize,
  MeghMiddleware,
  UseMiddlewares,
} from "./middleware";
import { Body, Param } from "./params";
import { Results } from "./results";
import { Returns } from "./returns";
import { Get, HttpCode, Post, Redirect, ResponseHeader } from "./route-methods";

type Next = () => Promise<unknown>;
let events: string[] = [];

/** Records when it is entered and left. */
class Trace extends MeghInterceptor {
  constructor(private readonly name: string) {
    super();
  }
  async intercept(_req: HttpRequest, next: Next) {
    events.push(`${this.name} in`);
    const result = await next();
    events.push(`${this.name} out`);
    return result;
  }
}

@AppService
class Clock {
  now = () => "noon";
}

@AppInterceptor
class StampInterceptor extends MeghInterceptor {
  private readonly clock = inject(Clock);
  async intercept(req: HttpRequest, next: Next) {
    const result = (await next()) as object;
    return { ...result, at: this.clock.now(), path: req.url };
  }
}

@AppInterceptor
class CachedInterceptor extends MeghInterceptor {
  async intercept() {
    return { cached: true };
  }
}

@AppInterceptor
class CatchInterceptor extends MeghInterceptor {
  async intercept(_req: HttpRequest, next: Next) {
    try {
      return await next();
    } catch (error) {
      return Results.Json({ caught: (error as Error).message }, 202);
    }
  }
}

@AppInterceptor
class TwiceInterceptor extends MeghInterceptor {
  async intercept(_req: HttpRequest, next: Next) {
    await next();
    return next();
  }
}

@AppInterceptor
class LeakInterceptor extends MeghInterceptor {
  async intercept(_req: HttpRequest, next: Next) {
    return { ...((await next()) as object), password_hash: "HASH" };
  }
}

class ReplaceInterceptor extends MeghInterceptor {
  constructor(private readonly value: unknown) {
    super();
  }
  async intercept(_req: HttpRequest, next: Next) {
    await next();
    return this.value;
  }
}

class ErrorFilter implements ExceptionFilter<Error> {
  catch(error: Error) {
    return { filtered: error.message };
  }
}

@AppMiddleware
class TraceMiddleware extends MeghMiddleware {
  async invoke(req: HttpRequest) {
    events.push("middleware");
    (req as unknown as Record<string, unknown>).tagged = "yes";
    return req;
  }
}

@AppInterceptor
class TagInterceptor extends MeghInterceptor {
  async intercept(req: HttpRequest, next: Next) {
    await next();
    return { tagged: (req as unknown as Record<string, unknown>).tagged };
  }
}

@CanAuthorize
class HeaderAuthorization {
  authorize(req: HttpRequest) {
    events.push("authorize");
    if (!req.headers["x-user"]) throw new UnauthorizedException("Sign in");
    return true;
  }
}

class NameDto {
  @IsString() name!: string;
}
class IdDto {
  @Expose() id!: number;
}
class AgeDto {
  @IsInt() age!: number;
}

@UseInterceptors(new Trace("controller"))
@Controller("/i")
class RoutesController {
  @UseInterceptors(new Trace("route 1"), new Trace("route 2"))
  @Get("/order")
  order() {
    events.push("handler");
    return { ok: true };
  }
  @UseMiddlewares(TraceMiddleware)
  @Authorized()
  @Post("/pipeline")
  pipeline(@Body() body: AgeDto) {
    events.push("handler");
    return body;
  }
  @Get("/sync/:id") sync(@Param("id") id: number) {
    return { id };
  }
  @Get("/request") request(@MeghRequest() req: HttpRequest) {
    return { url: req.url };
  }
  @UseInterceptors(StampInterceptor) @Get("/di") di() {
    return { ok: true };
  }
  @UseInterceptors(CachedInterceptor) @Get("/cached") cached() {
    events.push("handler");
    return { cached: false };
  }
  @UseInterceptors(CatchInterceptor) @Get("/catch") catches() {
    throw new Error("sync boom");
  }
  @UseInterceptors(CatchInterceptor) @Get("/catch-async") async catchAsync() {
    throw new Error("async boom");
  }
  @UseFilters(new ErrorFilter()) @Get("/uncaught") uncaught() {
    throw new Error("boom");
  }
  @UseFilters(new ErrorFilter())
  @UseInterceptors(TwiceInterceptor)
  @Get("/twice")
  twice() {
    events.push("handler");
    return { ok: true };
  }
  @Returns(IdDto) @UseInterceptors(LeakInterceptor) @Get("/returns") returns() {
    return { id: 1 };
  }
  @HttpCode(201)
  @ResponseHeader("x-a", "b")
  @UseInterceptors(new ReplaceInterceptor({ replaced: true }))
  @Get("/replace")
  replace() {
    return { replaced: false };
  }
  @UseInterceptors(new ReplaceInterceptor(Results.NotFound("gone")))
  @Get("/result")
  result() {
    return { ok: true };
  }
  @Redirect("/a")
  @UseInterceptors(new ReplaceInterceptor({ url: "/b" }))
  @Get("/redirect")
  redirect() {}
  @UseMiddlewares(TraceMiddleware)
  @UseInterceptors(TagInterceptor)
  @Post("/tag")
  tag(@Body() _body: NameDto) {
    return {};
  }
}

@Controller("/plain")
class PlainController {
  @Get() plain() {
    events.push("handler");
    return { plain: true };
  }
}

@Controller("/feature")
class FeatureController {
  @UseInterceptors(new Trace("route")) @Get() show() {
    events.push("handler");
    return { ok: true };
  }
}

async function start(setup: (app: MeghApplication) => void) {
  const app = MeghApplication.getInternalApp();
  setup(app);
  const before = {
    SIGTERM: process.listeners("SIGTERM"),
    SIGINT: process.listeners("SIGINT"),
  };
  try {
    await app.run(0);
  } finally {
    for (const sig of ["SIGTERM", "SIGINT"] as const)
      for (const l of process.listeners(sig))
        if (!before[sig].includes(l)) process.removeListener(sig, l);
  }
  return app;
}

describe.each([
  ["generated", true],
  ["generic", false],
])("interceptors with the %s handler", (_name, fast) => {
  let app: MeghApplication;
  const generated: Record<string, boolean> = {};

  beforeAll(async () => {
    fastPath.enabled = fast;
    fastPath.onRoute = (route, g) => (generated[route] = g);
    app = await start((a) => {
      a.useAuthorization(HeaderAuthorization);
      a.useInterceptors([new Trace("app")]);
      a.useControllers([RoutesController, PlainController]);
      a.useFeatures([
        new MeghFeature("shop")
          .useInterceptors([new Trace("feature")])
          .useControllers([FeatureController]),
      ]);
      a.mapGet("/inline", () => {
        events.push("handler");
        return { inline: true };
      }).useInterceptors([new Trace("inline"), StampInterceptor]);
    });
  });
  afterAll(async () => {
    fastPath.enabled = true;
    fastPath.onRoute = undefined;
    await app.close();
  });
  afterEach(() => {
    events = [];
  });
  const get = (url: string) => app.inject({ method: "GET", url });

  it("uses that handler", () => {
    expect(new Set(Object.values(generated))).toEqual(new Set([fast]));
  });

  it("runs app → controller → route, and back in reverse", async () => {
    expect((await get("/i/order")).json()).toEqual({ ok: true });
    expect(events).toEqual([
      "app in",
      "controller in",
      "route 1 in",
      "route 2 in",
      "handler",
      "route 2 out",
      "route 1 out",
      "controller out",
      "app out",
    ]);
  });

  it("puts the feature's between the app's and the route's", async () => {
    await get("/feature");
    expect(events.slice(0, 4)).toEqual([
      "app in",
      "feature in",
      "route in",
      "handler",
    ]);
  });

  it("runs the app's only on other controllers", async () => {
    await get("/plain");
    expect(events).toEqual(["app in", "handler", "app out"]);
  });

  it("wraps inline routes", async () => {
    const res = await get("/inline");
    expect(res.json()).toEqual({ inline: true, at: "noon", path: "/inline" });
    expect(events).toEqual([
      "app in",
      "inline in",
      "handler",
      "inline out",
      "app out",
    ]);
  });

  it("runs after middleware, authorization and validation", async () => {
    const post = (age: unknown, headers: Record<string, string> = {}) =>
      app.inject({
        method: "POST",
        url: "/i/pipeline",
        payload: { age },
        headers,
      });
    expect((await post(5, { "x-user": "ann" })).json()).toEqual({ age: 5 });
    expect(events.slice(0, 3)).toEqual(["middleware", "authorize", "app in"]);

    events = [];
    expect((await post(5)).statusCode).toBe(401);
    expect((await post("x", { "x-user": "ann" })).statusCode).toBe(400);
    expect(events).not.toContain("app in");
  });

  it("passes the handler its arguments", async () => {
    expect((await get("/i/sync/7")).json()).toEqual({ id: 7 });
    expect((await get("/i/request")).json()).toEqual({ url: "/i/request" });
  });

  it("gets the request middleware changed", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/i/tag",
      payload: { name: "a" },
    });
    expect(res.json()).toEqual({ tagged: "yes" });
  });

  it("resolves classes through DI and can change the result", async () => {
    expect((await get("/i/di")).json()).toEqual({
      ok: true,
      at: "noon",
      path: "/i/di",
    });
  });

  it("can answer without calling next()", async () => {
    expect((await get("/i/cached")).json()).toEqual({ cached: true });
    expect(events).not.toContain("handler");
  });

  it("can catch the handler's errors, thrown or rejected", async () => {
    const res = await get("/i/catch");
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ caught: "sync boom" });
    expect((await get("/i/catch-async")).json()).toEqual({
      caught: "async boom",
    });
  });

  it("passes an uncaught error to the exception filters", async () => {
    expect((await get("/i/uncaught")).body).toContain("boom");
    expect(events).toEqual(["app in", "controller in"]);
  });

  it("refuses a second next(), and runs the handler once", async () => {
    expect((await get("/i/twice")).body).toMatch(
      /RoutesController\.twice: TwiceInterceptor called next\(\) twice/,
    );
    expect(events.filter((e) => e === "handler")).toHaveLength(1);
  });

  it("can't send a field past @Returns", async () => {
    expect((await get("/i/returns")).json()).toEqual({ id: 1 });
  });

  it("keeps the route's status, headers and redirect", async () => {
    const res = await get("/i/replace");
    expect(res.statusCode).toBe(201);
    expect(res.headers["x-a"]).toBe("b");
    expect(res.json()).toEqual({ replaced: true });
    expect((await get("/i/result")).statusCode).toBe(404);
    expect((await get("/i/redirect")).headers.location).toBe("/b");
  });
});

describe("interceptors at startup", () => {
  class NotOne {}

  it("reject a class without intercept()", async () => {
    expect(() =>
      AppInterceptor(NotOne as unknown as typeof CachedInterceptor),
    ).toThrow(/"NotOne" must implement an "intercept" method/);

    @UseInterceptors(new NotOne() as unknown as InterceptorLike)
    @Controller("/bad")
    class BadController {
      @Get() show() {
        return {};
      }
    }
    await expect(
      start((a) => a.useControllers([BadController])),
    ).rejects.toThrow(/BadController\.show: .* is not an interceptor/);
  });
});
