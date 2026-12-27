import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import { Readable } from "stream";
import * as cv from "class-validator";
import { MeghApplication } from "./application";
import { Controller, MeghRequest } from "../http/controller";
import {
  Get,
  HttpCode,
  Post,
  Redirect,
  ResponseHeader,
} from "../http/route-methods";
import { AuthUser, Body, Header, Param, Query, Session } from "../http/params";
import { UploadFile } from "../http/multipart";
import {
  AppMiddleware,
  Authorized,
  MeghMiddleware,
  Public,
  UseMiddlewares,
} from "../http/middleware";
import { AppService } from "../common/decorators";
import { NotFoundException } from "../common/exceptions";
import { Results, withStatus } from "../http/results";
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  Type,
  Validate,
  ValidatorConstraint,
} from "../validator";
import { fastPath } from "../common/utils/fast-path";
import { HttpRequest } from "./types";

// Every route here is answered by both handlers, the generated one and the
// generic one, and must answer the same way.

// ─── DTOs ────────────────────────────────────────────────────────────────────

class UserDto {
  @IsString() @IsNotEmpty() name!: string;
  @IsEmail() email!: string;
  @IsInt() @Min(0) @Max(120) age!: number;
}

@ValidatorConstraint({ name: "isFree", async: true })
class IsFree {
  async validate(value: any) {
    await new Promise((r) => setTimeout(r, 1));
    return value !== "taken";
  }
  defaultMessage() {
    return "$property is taken";
  }
}

class HandleDto {
  @IsString() @Validate(IsFree) handle!: string;
}

/** A DTO with a transform rule: not "flat". */
class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

/** class-validator, not Megh's decorators. */
class CvDto {
  @cv.IsString() name!: string;
  @cv.IsOptional() @cv.IsInt() age?: number;
}

// ─── Controllers ─────────────────────────────────────────────────────────────

@Controller("/p")
class PlainController {
  @Get("/obj") obj() {
    return { a: 1, nested: { b: [1, 2] } };
  }
  @Get("/arr") arr() {
    return [1, "two", { three: 3 }];
  }
  @Get("/str") str() {
    return "plain text";
  }
  @Get("/num") num() {
    return 42;
  }
  @Get("/null") nul() {
    return null;
  }
  @Get("/undef") undef() {
    return undefined;
  }
  @Get("/async") async asyncObj() {
    await new Promise((r) => setTimeout(r, 1));
    return { async: true };
  }
  @Get("/ok") ok() {
    return Results.Ok({ x: 1 });
  }
  @Get("/created") created() {
    return Results.Created({ id: 7 }, "/p/7");
  }
  @Get("/no-content") noContent() {
    return Results.NoContent();
  }
  @HttpCode(202) @Get("/http-code") httpCode() {
    return { accepted: true };
  }
  @HttpCode(202) @Get("/http-code-async") async httpCodeAsync() {
    return { accepted: true };
  }
  @Get("/with-status") ws() {
    return withStatus({ made: true }, 201);
  }
  @Get("/download") download() {
    return {
      download: true,
      stream: Readable.from(["file body"]),
      filename: "report.txt",
    };
  }
  @Get("/stream") stream() {
    return Readable.from(["streamed"]);
  }
  @Get("/throw") thrown() {
    throw new NotFoundException("nope");
  }
  @Get("/throw-async") async thrownAsync() {
    throw new NotFoundException("nope async");
  }
  @Get("/crash") crash() {
    throw new Error("boom");
  }
  @Get("/sent") sent(@MeghRequest() req: HttpRequest) {
    return { url: req.url };
  }
  @Redirect("/elsewhere", 301) @Get("/redirect") redirect() {
    return undefined;
  }
  @Redirect("/elsewhere") @Get("/redirect-override") redirectOverride() {
    return { url: "/chosen", statusCode: 307 };
  }
  @Redirect("/elsewhere") @Get("/redirect-external") redirectExternal() {
    return { url: "https://evil.example/" };
  }
  @Redirect("/elsewhere") @Get("/redirect-allowed") redirectAllowed() {
    return { url: "https://docs.example.com/", allowExternal: true };
  }
  @ResponseHeader("x-custom", "yes") @Get("/response-header") rh() {
    return { with: "header" };
  }
  @ResponseHeader("x-custom", "yes")
  @Get("/response-header-result")
  rhResult() {
    return Results.Created({ id: 1 });
  }
  @Get("/session") session(@Session() session: any) {
    return { has: !!session };
  }
}

@Controller("/upload")
class UploadController {
  @Post("/") upload(@UploadFile("file") file: any) {
    return { file: !!file };
  }
}

@Controller("/a")
class ArgsController {
  @Get("/s/:id") str(@Param("id") id: string, @Query("q") q: string) {
    return { id, q, types: [typeof id, typeof q] };
  }
  @Get("/n/:id") num(@Param("id") id: number, @Query("limit") limit: number) {
    return { id, limit, types: [typeof id, typeof limit] };
  }
  @Get("/b/:flag") bool(@Param("flag") flag: boolean) {
    return { flag, type: typeof flag };
  }
  @Get("/all/:x/:y") all(@Param() params: any, @Query() query: any) {
    return { params, query };
  }
  @Get("/h") header(@Header("x-test") test: string, @Header() all: any) {
    return { test, hasHost: typeof all.host === "string" };
  }
  @Get("/sparse/:id") sparse(@Query("q") q: string, @Param("id") id: string) {
    return { q, id };
  }
}

@Controller("/v")
class ValidationController {
  @Post("/user") user(@Body() body: UserDto) {
    return { isInstance: body instanceof UserDto, body };
  }
  @Post("/user-async") async userAsync(@Body() body: UserDto) {
    await new Promise((r) => setTimeout(r, 1));
    return { name: body.name };
  }
  @Post("/handle") handle(@Body() body: HandleDto) {
    return { handle: body.handle };
  }
  @Post("/raw") raw(@Body() body: any) {
    return { body };
  }
  @Post("/cv") cv(@Body() body: CvDto) {
    return { isInstance: body instanceof CvDto, body };
  }
  @Get("/page") page(@Query() query: PageQueryDto) {
    return { isInstance: query instanceof PageQueryDto, page: query.page };
  }
}

@AppService
class Greeting {
  text = "hi";
}

@AppMiddleware
class TagMiddleware extends MeghMiddleware {
  constructor(private greeting: Greeting) {
    super();
  }
  async invoke(req: HttpRequest) {
    (req as any).trail = [...((req as any).trail ?? []), this.greeting.text];
    return req;
  }
}

@AppMiddleware
class BlockMiddleware extends MeghMiddleware {
  async invoke(req: HttpRequest, res?: any) {
    if (req.headers["x-block"] === "yes") {
      res.status(401).send({ blocked: true });
    }
    return req;
  }
}

@UseMiddlewares(TagMiddleware)
@Controller("/m")
class MiddlewareController {
  @Get("/class") cls(@MeghRequest() req: HttpRequest) {
    return { trail: (req as any).trail };
  }
  @UseMiddlewares(BlockMiddleware)
  @Get("/block")
  block(@MeghRequest() req: HttpRequest) {
    return { trail: (req as any).trail };
  }
}

// ─── Auth ────────────────────────────────────────────────────────────────────

@AppService
class HeaderAuthentication {
  authenticate(req: HttpRequest) {
    const user = req.headers["x-user"];
    return typeof user === "string" ? { name: user } : null;
  }
}

@AppService
class RoleAuthorization {
  authorize(req: HttpRequest) {
    return (req as any).user?.name === "admin";
  }
}

@Controller("/auth")
class AuthController {
  @Public() @Get("/public") pub(@AuthUser() user: any) {
    return { user: user ?? null };
  }
  @Authorized() @Get("/admin") admin(@AuthUser() user: any) {
    return { user };
  }
  @Authorized()
  @Post("/admin-body")
  adminBody(@Body() body: UserDto, @AuthUser() user: any) {
    return { user, name: body.name };
  }
}

@Authorized()
@Controller("/class-auth")
class ClassAuthController {
  @Get("/") get(@AuthUser() user: any, @Query("q") q: string) {
    return { user, q };
  }
  @Public() @Get("/open") open() {
    return { open: true };
  }
}

// ─── Harness ─────────────────────────────────────────────────────────────────

type Req = {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  payload?: string;
};

const JSON_HEADERS = { "content-type": "application/json" };
const user = (body: unknown) => ({
  method: "POST" as const,
  headers: JSON_HEADERS,
  payload: typeof body === "string" ? body : JSON.stringify(body),
});
const VALID = { name: "Alice", email: "alice@example.com", age: 30 };

const PLAIN_REQUESTS: Req[] = [
  ...[
    "obj",
    "arr",
    "str",
    "num",
    "null",
    "undef",
    "async",
    "ok",
    "created",
    "no-content",
    "http-code",
    "http-code-async",
    "with-status",
    "download",
    "stream",
    "throw",
    "throw-async",
    "crash",
    "sent",
    "redirect",
    "redirect-override",
    "redirect-external",
    "redirect-allowed",
    "response-header",
    "response-header-result",
    "session",
  ].map((r) => ({ method: "GET" as const, url: `/p/${r}` })),
  { method: "GET", url: "/a/s/42?q=x" },
  { method: "GET", url: "/a/s/42" },
  { method: "GET", url: "/a/s/42?q=" },
  { method: "GET", url: "/a/s/42?q=a&q=b" },
  { method: "GET", url: "/a/s/%20?q=x" },
  { method: "GET", url: "/a/n/7?limit=10" },
  { method: "GET", url: "/a/n/abc?limit=x" },
  { method: "GET", url: "/a/n/7" },
  { method: "GET", url: "/a/b/true" },
  { method: "GET", url: "/a/b/nope" },
  { method: "GET", url: "/a/all/1/two?x=1&y=true&z=a&z=b" },
  { method: "GET", url: "/a/h", headers: { "x-test": "hello" } },
  { method: "GET", url: "/a/h" },
  { method: "GET", url: "/a/sparse/9?q=z" },
  { url: "/v/user", ...user(VALID) },
  { url: "/v/user", ...user({ ...VALID, name: "" }) },
  { url: "/v/user", ...user({ ...VALID, email: "nope" }) },
  { url: "/v/user", ...user({ ...VALID, age: "30" }) },
  { url: "/v/user", ...user({ ...VALID, extra: 1 }) },
  { url: "/v/user", ...user({ ...VALID, nested: { a: [1, { b: 2 }] } }) },
  { url: "/v/user", ...user({ ...VALID, constructor: 1 }) },
  { url: "/v/user", ...user([1, 2]) },
  { url: "/v/user", ...user("\"str\"") },
  { url: "/v/user", ...user("null") },
  { url: "/v/user", ...user({}) },
  { url: "/v/user-async", ...user(VALID) },
  { url: "/v/user-async", ...user({ ...VALID, age: -1 }) },
  { url: "/v/handle", ...user({ handle: "free" }) },
  { url: "/v/handle", ...user({ handle: "taken" }) },
  { url: "/v/raw", ...user({ anything: [1, { goes: true }] }) },
  { url: "/v/cv", ...user({ name: "Bob", age: 3 }) },
  { url: "/v/cv", ...user({ name: 5 }) },
  { method: "GET", url: "/v/page?page=3" },
  { method: "GET", url: "/v/page?page=0" },
  { method: "GET", url: "/v/page" },
  { method: "GET", url: "/m/class" },
  { method: "GET", url: "/m/block" },
  { method: "GET", url: "/m/block", headers: { "x-block": "yes" } },
];

const AUTH_REQUESTS: Req[] = [
  { method: "GET", url: "/auth/public" },
  { method: "GET", url: "/auth/public", headers: { "x-user": "bob" } },
  { method: "GET", url: "/auth/admin" },
  { method: "GET", url: "/auth/admin", headers: { "x-user": "bob" } },
  { method: "GET", url: "/auth/admin", headers: { "x-user": "admin" } },
  {
    url: "/auth/admin-body",
    ...user(VALID),
    headers: { ...JSON_HEADERS, "x-user": "admin" },
  },
  {
    url: "/auth/admin-body",
    ...user({ ...VALID, age: 500 }),
    headers: { ...JSON_HEADERS, "x-user": "admin" },
  },
  { url: "/auth/admin-body", ...user(VALID) },
  { method: "GET", url: "/class-auth?q=1", headers: { "x-user": "admin" } },
  { method: "GET", url: "/class-auth?q=1", headers: { "x-user": "bob" } },
  { method: "GET", url: "/class-auth", headers: { "x-user": "admin" } },
  { method: "GET", url: "/class-auth/open" },
];

/** Values that differ per request, not per handler. */
const VOLATILE_HEADERS = ["date", "x-request-id", "content-length"];
const normalize = (body: string) =>
  body
    .replace(/"requestId":"[^"]*"/g, "\"requestId\":\"…\"")
    .replace(/"timestamp":"[^"]*"/g, "\"timestamp\":\"…\"");

async function answers(
  fast: boolean,
  setup: (app: MeghApplication) => void,
  requests: Req[],
) {
  const previous = fastPath.enabled;
  fastPath.enabled = fast;
  const generated: Record<string, boolean> = {};
  fastPath.onRoute = (route, g) => (generated[route] = g);
  const app = MeghApplication.getInternalApp();
  setup(app);
  const listeners = {
    SIGTERM: process.listeners("SIGTERM"),
    SIGINT: process.listeners("SIGINT"),
  };
  try {
    await app.run(0);
    for (const sig of ["SIGTERM", "SIGINT"] as const) {
      for (const l of process.listeners(sig)) {
        if (!listeners[sig].includes(l)) process.removeListener(sig, l);
      }
    }
    const out: string[] = [];
    for (const r of requests) {
      const res = await app.inject(r as any);
      const headers = Object.entries(res.headers)
        .filter(([k]) => !VOLATILE_HEADERS.includes(k))
        .sort(([a], [b]) => a.localeCompare(b));
      out.push(
        `${r.method} ${r.url} ${r.payload ?? ""} ${JSON.stringify(r.headers ?? {})}\n` +
          `  -> ${res.statusCode} ${JSON.stringify(headers)}\n` +
          `  -> ${normalize(res.body)}`,
      );
    }
    return { out, generated };
  } finally {
    await app.close();
    fastPath.enabled = previous;
    fastPath.onRoute = undefined;
  }
}

async function expectParity(
  setup: (app: MeghApplication) => void,
  requests: Req[],
) {
  const fast = await answers(true, setup, requests);
  const generic = await answers(false, setup, requests);
  for (let i = 0; i < requests.length; i++) {
    expect(fast.out[i], `request #${i}`).toBe(generic.out[i]);
  }
  expect(Object.values(generic.generated).some(Boolean)).toBe(false);
  return fast.generated;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("generated route handlers", () => {
  afterEach(() => {
    fastPath.enabled = true;
    fastPath.onRoute = undefined;
  });

  it("answer exactly as the generic handler does", async () => {
    const generated = await expectParity(
      (app) =>
        app.useControllers([
          PlainController,
          ArgsController,
          ValidationController,
          MiddlewareController,
        ]),
      PLAIN_REQUESTS,
    );
    expect(generated).toMatchSnapshot();
  });

  it("answer exactly as the generic handler does with authentication and authorization", async () => {
    const generated = await expectParity(
      (app) =>
        app
          .useAuthentication(HeaderAuthentication)
          .useAuthorization(RoleAuthorization)
          .useControllers([AuthController, ClassAuthController]),
      AUTH_REQUESTS,
    );
    expect(generated).toMatchSnapshot();
  });

  it("answer exactly as the generic handler does when @Authorized has no authorizer", async () => {
    await expectParity(
      (app) => app.useControllers([ClassAuthController]),
      [
        { method: "GET", url: "/class-auth?q=1" },
        { method: "GET", url: "/class-auth/open" },
      ],
    );
  });

  it("are used for every route except multipart and file uploads", async () => {
    const { generated } = await answers(
      true,
      (app) =>
        app
          .useAuthentication(HeaderAuthentication)
          .useAuthorization(RoleAuthorization)
          .useControllers([
            PlainController,
            ArgsController,
            ValidationController,
            MiddlewareController,
            AuthController,
            ClassAuthController,
            UploadController,
          ]),
      [],
    );
    const generic = Object.entries(generated)
      .filter(([, g]) => !g)
      .map(([r]) => r);
    expect(generic).toEqual(["UploadController.upload"]);
  });
});
