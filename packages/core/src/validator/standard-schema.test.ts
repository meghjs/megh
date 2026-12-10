import "reflect-metadata";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { z } from "zod";
import { MeghApplication } from "../core/application";
import { Controller } from "../http/controller";
import { Get, Post } from "../http/route-methods";
import { Body, Header, Param, Query, Session } from "../http/params";
import { fastPath } from "../common/utils/fast-path";
import { IsString } from "./decorators";
import {
  isStandardSchema,
  schemaToJsonSchema,
  toValidationIssues,
  validateSchema,
} from "./standard-schema";
import { validateEnv, ConfigValidationError } from "../config/config";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const CreateUser = z.object({
  name: z.string().min(2),
  email: z.email(),
  tags: z.array(z.object({ label: z.string() })).default([]),
});

const ListUsers = z.object({
  page: z.coerce.number().int().min(1).default(1),
  q: z.string().optional(),
});

const TakenCheck = z.object({
  name: z.string().refine(async (v) => v !== "taken", "name is taken"),
});

class ClassDto {
  @IsString()
  name!: string;
}

@Controller("/schema")
class SchemaController {
  @Post("/users")
  create(@Body(CreateUser) body: z.infer<typeof CreateUser>) {
    return { body };
  }

  @Post("/options")
  withOptions(@Body({ schema: CreateUser }) body: z.infer<typeof CreateUser>) {
    return { body };
  }

  @Get("/users")
  list(@Query(ListUsers) query: z.infer<typeof ListUsers>) {
    return { query };
  }

  @Get("/limit")
  limit(@Query("limit", z.coerce.number().max(50).optional()) limit?: number) {
    return { limit: limit ?? null };
  }

  @Post("/async")
  async check(@Body(TakenCheck) body: z.infer<typeof TakenCheck>) {
    return { body };
  }

  @Get("/search")
  search(@Query("q", z.string()) q: string) {
    return { q, type: typeof q };
  }

  @Post("/email")
  email(@Body("email", z.email()) email: string) {
    return { email };
  }

  @Get("/items/:id")
  item(@Param("id", z.coerce.number().int().positive()) id: number) {
    return { id };
  }

  @Get("/orgs/:org/repos/:repo")
  repo(
    @Param(z.object({ org: z.string().min(2), repo: z.string() }))
    params: {
      org: string;
      repo: string;
    },
  ) {
    return { params };
  }

  @Get("/tenant")
  tenant(@Header("x-tenant", z.string().min(3)) tenant: string) {
    return { tenant };
  }

  @Get("/keyed-headers")
  keyedHeaders(
    @Header(z.object({ "x-api-key": z.string().length(4) }))
    headers: {
      "x-api-key": string;
    },
  ) {
    return { headers };
  }

  // Class-based validation still works beside schema-based.
  @Post("/class")
  classBased(@Body() body: ClassDto) {
    return { isInstance: body instanceof ClassDto };
  }
}

async function boot(setup: (app: MeghApplication) => void) {
  const app = MeghApplication.getInternalApp();
  setup(app);
  const before = {
    SIGTERM: process.listeners("SIGTERM"),
    SIGINT: process.listeners("SIGINT"),
  };
  await app.run(0);
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    for (const l of process.listeners(sig)) {
      if (!before[sig].includes(l)) process.removeListener(sig, l);
    }
  }
  return app;
}

// ─── Unit ───────────────────────────────────────────────────────────────────

describe("isStandardSchema", () => {
  it("recognises Zod schemas and rejects classes and plain objects", () => {
    expect(isStandardSchema(CreateUser)).toBe(true);
    expect(isStandardSchema(ClassDto)).toBe(false);
    expect(isStandardSchema({ type: ClassDto })).toBe(false);
    expect(isStandardSchema(null)).toBe(false);
  });

  it("accepts a function-shaped schema (ArkType types are functions)", () => {
    const fn = Object.assign(() => {}, {
      "~standard": { version: 1, vendor: "x", validate: () => ({ value: 1 }) },
    });
    expect(isStandardSchema(fn)).toBe(true);
  });
});

describe("toValidationIssues", () => {
  it("dots paths, groups by path and keys constraints by code", () => {
    expect(
      toValidationIssues([
        { message: "a", path: ["tags", 0, { key: "label" }], code: "x" } as any,
        { message: "b", path: ["tags", 0, "label"], code: "x" } as any,
        { message: "root" },
      ]),
    ).toEqual([
      { path: "tags.0.label", constraints: { x: "a", x_2: "b" } },
      { path: "", constraints: { schema: "root" } },
    ]);
  });
});

describe("validateSchema", () => {
  it("returns the schema's output on success", async () => {
    const { value, errors } = await validateSchema(ListUsers, { page: "3" });
    expect(errors).toBeNull();
    expect(value).toEqual({ page: 3 });
  });

  it("returns Megh-shaped issues on failure", async () => {
    const { errors } = await validateSchema(CreateUser, {
      name: "a",
      email: "nope",
    });
    expect(errors?.map((e) => e.path)).toEqual(["name", "email"]);
    expect(errors?.[0].constraints).toHaveProperty("too_small");
  });
});

describe("schemaToJsonSchema", () => {
  it("produces the input JSON schema without $schema", () => {
    const json = schemaToJsonSchema(z.object({ a: z.string() }))!;
    expect(json).not.toHaveProperty("$schema");
    expect(json).toMatchObject({
      type: "object",
      properties: { a: { type: "string" } },
      required: ["a"],
    });
  });

  it("is undefined for a schema that can't be represented", () => {
    expect(schemaToJsonSchema(z.custom(() => true))).toBeUndefined();
  });
});

describe("parameter decorators", () => {
  it("refuse a schema on @Session()", () => {
    expect(() => Session(z.object({}) as any)).toThrow(
      /@Body\(\), @Query\(\), @Param\(\) and @Header\(\)/,
    );
  });

  it("accept a schema on @Param(), @Header() and keyed @Body()", () => {
    expect(() => Param("id", z.string())).not.toThrow();
    expect(() => Header("x-a", z.string())).not.toThrow();
    expect(() => Body("email", z.email())).not.toThrow();
  });

  it("refuse `type` and `schema` together", () => {
    expect(() => Body({ type: ClassDto, schema: CreateUser })).toThrow(
      /not both/,
    );
  });
});

describe("validateEnv with a schema", () => {
  it("coerces and returns the schema output", () => {
    const env = validateEnv(
      z.object({ PORT: z.coerce.number().int(), DEBUG: z.stringbool() }),
      { PORT: "4000", DEBUG: "true", OTHER: "x" },
    );
    expect(env).toEqual({ PORT: 4000, DEBUG: true });
  });

  it("throws a ConfigValidationError listing each variable", () => {
    try {
      validateEnv(z.object({ PORT: z.coerce.number().int() }), {});
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigValidationError);
      expect((e as ConfigValidationError).issues[0].path).toBe("PORT");
    }
  });
});

// ─── Routes ─────────────────────────────────────────────────────────────────

describe.each([
  ["generated handler", true],
  ["generic handler", false],
])("schema-based validation on routes (%s)", (_name, fast) => {
  let app: MeghApplication;
  let spies: MockInstance[] = [];
  const saved = fastPath.enabled;

  beforeAll(async () => {
    fastPath.enabled = fast;
    app = await boot((a) => {
      a.useOpenApi({ info: { title: "t", version: "1" } });
      a.useControllers([SchemaController]);
    });
  });

  afterAll(async () => {
    fastPath.enabled = saved;
    await app.close();
  });

  beforeEach(() => {
    spies = (["log", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
  });

  afterEach(() => spies.forEach((s) => s.mockRestore()));

  const get = (url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: "GET", url, headers });

  const post = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, payload: payload as any });

  it("passes the parsed body (defaults applied, unknown keys stripped)", async () => {
    const res = await post("/schema/users", {
      name: "Ada",
      email: "ada@example.com",
      extra: true,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().body).toEqual({
      name: "Ada",
      email: "ada@example.com",
      tags: [],
    });
  });

  it("rejects an invalid body with the usual 400 shape", async () => {
    const res = await post("/schema/users", {
      name: "A",
      email: "x",
      tags: [{ label: 1 }],
    });
    expect(res.statusCode).toBe(400);
    const json = res.json();
    expect(json).toMatchObject({ code: 400, status: "Error" });
    expect(json.errors.map((e: any) => e.path)).toEqual([
      "name",
      "email",
      "tags.0.label",
    ]);
    expect(json.message).toContain("Invalid email address");
  });

  it("accepts `{ schema }` as an option", async () => {
    const res = await post("/schema/options", { name: "A", email: "x" });
    expect(res.statusCode).toBe(400);
  });

  it("coerces query strings through the schema", async () => {
    const ok = await app.inject({ method: "GET", url: "/schema/users?page=2" });
    expect(ok.json()).toEqual({ query: { page: 2 } });
    const bad = await app.inject({
      method: "GET",
      url: "/schema/users?page=0",
    });
    expect(bad.statusCode).toBe(400);
  });

  it("lets the schema decide whether a keyed query value is required", async () => {
    const none = await app.inject({ method: "GET", url: "/schema/limit" });
    expect(none.json()).toEqual({ limit: null });
    const ok = await app.inject({
      method: "GET",
      url: "/schema/limit?limit=5",
    });
    expect(ok.json()).toEqual({ limit: 5 });
    const bad = await app.inject({
      method: "GET",
      url: "/schema/limit?limit=99",
    });
    expect(bad.statusCode).toBe(400);
  });

  it("awaits async schemas", async () => {
    expect((await post("/schema/async", { name: "ok" })).statusCode).toBe(200);
    const taken = await post("/schema/async", { name: "taken" });
    expect(taken.statusCode).toBe(400);
    expect(taken.json().message).toBe("name is taken");
  });

  it("keeps class-based DTOs working on the same controller", async () => {
    const res = await post("/schema/class", { name: "x" });
    expect(res.json()).toEqual({ isInstance: true });
  });

  it("passes query strings to the schema uncast", async () => {
    // Without a schema Megh would guess "123" is a number.
    expect((await get("/schema/search?q=123")).json()).toEqual({
      q: "123",
      type: "string",
    });
    expect((await get("/schema/search?q=true")).json().q).toBe("true");
  });

  it("validates a keyed body field and passes only that value", async () => {
    const ok = await post("/schema/email", {
      email: "a@b.co",
      other: 1,
    });
    expect(ok.json()).toEqual({ email: "a@b.co" });
    const bad = await post("/schema/email", { email: "nope" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().errors[0].path).toBe("");
  });

  it("validates and coerces a keyed path parameter", async () => {
    expect((await get("/schema/items/7")).json()).toEqual({ id: 7 });
    expect((await get("/schema/items/abc")).statusCode).toBe(400);
    expect((await get("/schema/items/0")).statusCode).toBe(400);
  });

  it("validates all path parameters with an object schema", async () => {
    expect((await get("/schema/orgs/meghjs/repos/core")).json()).toEqual({
      params: { org: "meghjs", repo: "core" },
    });
    const bad = await get("/schema/orgs/m/repos/core");
    expect(bad.statusCode).toBe(400);
    expect(bad.json().errors[0].path).toBe("org");
  });

  it("validates a keyed header", async () => {
    expect(
      (await get("/schema/tenant", { "x-tenant": "acme" })).json(),
    ).toEqual({ tenant: "acme" });
    expect((await get("/schema/tenant", { "x-tenant": "a" })).statusCode).toBe(
      400,
    );
    expect((await get("/schema/tenant")).statusCode).toBe(400);
  });

  it("validates headers with an object schema (unknown headers stripped)", async () => {
    const ok = await get("/schema/keyed-headers", { "x-api-key": "abcd" });
    expect(ok.json()).toEqual({ headers: { "x-api-key": "abcd" } });
    const bad = await get("/schema/keyed-headers", { "x-api-key": "abc" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().errors[0].path).toBe("x-api-key");
  });

  it("documents schema params, headers and body fields in OpenAPI", async () => {
    const spec = (await get("/swagger/json")).json();
    const item = spec.paths["/schema/items/{id}"].get.parameters;
    expect(item.find((p: any) => p.name === "id")).toMatchObject({
      in: "path",
      required: true,
      schema: { type: "integer", minimum: 0, exclusiveMinimum: true },
    });
    const tenant = spec.paths["/schema/tenant"].get.parameters;
    expect(tenant).toContainEqual(
      expect.objectContaining({
        name: "x-tenant",
        in: "header",
        schema: { type: "string", minLength: 3 },
      }),
    );
    const email =
      spec.paths["/schema/email"].post.requestBody.content["application/json"]
        .schema;
    expect(email).toMatchObject({
      type: "object",
      properties: { email: { type: "string", format: "email" } },
    });
  });

  it("documents schema bodies and queries in OpenAPI", async () => {
    const spec = (
      await app.inject({ method: "GET", url: "/swagger/json" })
    ).json();
    const body =
      spec.paths["/schema/users"].post.requestBody.content["application/json"]
        .schema;
    expect(body).toMatchObject({
      type: "object",
      properties: { name: { type: "string", minLength: 2 } },
    });
    const params = spec.paths["/schema/users"].get.parameters.filter(
      (p: any) => p.in === "query",
    );
    expect(params.map((p: any) => p.name)).toEqual(["page", "q"]);
  });
});
