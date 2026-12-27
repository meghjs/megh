import "reflect-metadata";
import { Readable } from "stream";
import * as ct from "class-transformer";
import * as cv from "class-validator";
import { afterEach, beforeAll, afterAll, describe, expect, it } from "vitest";
import { Paginated, paginated } from "../collection/pagination";
import { NotFoundException } from "../common/exceptions";
import { fastPath } from "../common/utils/fast-path";
import { MeghApplication } from "../core/application";
import { ApiResponse } from "../openapi/responses";
import { OpenApiProperty } from "../openapi/swagger-schema";
import { Exclude, Expose, IsString, Transform, Type } from "../validator";
import { Controller } from "./controller";
import { OmitType, PickType } from "./map-types";
import { HttpResponse } from "./response";
import { HttpResult, Results, withStatus } from "./results";
import { Returns, type ReturnsType } from "./returns";
import { Get, HttpCode, Post, Redirect, ResponseHeader } from "./route-methods";

const SECRET = "s3cret-hash";

class PostDto {
  @Expose() id!: number;
  @IsString() title!: string;
}

class UserDto {
  @Expose() id!: number;
  @IsString() name!: string;
  @Expose() created_at?: string;
  @Type(() => PostDto) posts?: PostDto[];
  @Type(() => PostDto) pinned?: PostDto | null;
  @Expose() tags?: string[];
}

/** Stands in for a Megh ORM model: `hidden` is applied by toJSON(). */
class UserModel {
  id = 1;
  name = "Ann";
  password_hash = SECRET;
  hiddenName = SECRET;
  constructor(private readonly hidden: string[] = []) {}
  toJSON() {
    const { hidden, ...rest } = this;
    return Object.fromEntries(
      Object.entries(rest).filter(([k]) => !hidden.includes(k)),
    );
  }
}

const row = () => ({
  id: 1,
  name: "Ann",
  password_hash: SECRET,
  created_at: new Date("2026-01-02T03:04:05Z"),
  posts: [{ id: 5, title: "Hi", draft_notes: SECRET }],
  pinned: { id: 6, title: "Top", draft_notes: SECRET },
  tags: ["a", "b"],
  loaded: { secret: SECRET },
});
const SENT = {
  id: 1,
  name: "Ann",
  created_at: "2026-01-02T03:04:05.000Z",
  posts: [{ id: 5, title: "Hi" }],
  pinned: { id: 6, title: "Top" },
  tags: ["a", "b"],
};

class CustomResult extends HttpResult {
  readonly statusCode = 203;
  readonly body = row();
}

class RulesDto {
  @Expose({ name: "userName" }) user_name!: string;
  @Expose() @Exclude() both!: string;
  @IsString() @Exclude({ toPlainOnly: true }) password!: string;
  @Expose({ toClassOnly: true }) @IsString() requestOnly!: string;
  @Expose({ groups: ["admin"] }) @IsString() adminOnly!: string;
  @OpenApiProperty() documented!: string;
  @OpenApiProperty({ writeOnly: true }) writeOnly!: string;
  @OpenApiProperty({ exclude: true }) undocumented!: string;
  @Type(() => Number) price!: number;
  @Type(() => Object) settings!: Record<string, unknown>;
  @Transform(({ obj }) => `${obj.first} ${obj.last}`) full!: string;
  @Expose() get initials() {
    const { first, last } = this as unknown as Record<string, string>;
    return first[0] + last[0];
  }
}

@Exclude()
class ExcludeAllDto {
  @Expose() id!: number;
  @IsString() name!: string;
}

class CtPostDto {
  @ct.Expose() id!: number;
}
class CtDto {
  @ct.Expose({ name: "userName" }) user_name!: string;
  @cv.IsString() city!: string;
  @cv.IsString() @ct.Exclude() password!: string;
  @ct.Type(() => CtPostDto) posts!: CtPostDto[];
  @ct.Transform(({ value }) => value.toUpperCase()) code!: string;
}

class CatDto {
  @Expose() lives!: number;
}
class DogDto {
  @Expose() breed!: string;
}
class OwnerDto {
  @Type(() => Object, {
    discriminator: {
      property: "kind",
      subTypes: [
        { name: "cat", value: CatDto },
        { name: "dog", value: DogDto },
      ],
    },
  })
  pets!: unknown[];
}

class TreeDto {
  @Expose() id!: number;
  @Type(() => TreeDto) children?: TreeDto[];
}

class UntypedDto {
  @Expose() author!: unknown;
}

class NameDto extends PickType(UserDto, ["name"]) {}
class NoPostsDto extends OmitType(UserDto, ["posts", "pinned", "tags"]) {}

@Controller("/r")
class ShapesController {
  @Returns(UserDto) @Get("/one") one() {
    return row();
  }
  @Returns(UserDto) @Get("/async") async asyncOne() {
    await new Promise((r) => setTimeout(r, 1));
    return row();
  }
  @Returns(UserDto) @Get("/model") model() {
    return new UserModel();
  }
  @Returns(UserDto) @Get("/hidden") hidden() {
    return new UserModel(["name"]);
  }
  @Returns([UserDto]) @Get("/list") list() {
    return [row(), new UserModel()];
  }
  @Returns([UserDto]) @Get("/set") set() {
    return new Set([row()]);
  }
  @Returns(Paginated(UserDto)) @Get("/page") page() {
    return { ...paginated([row()], 1, 1, 10), debug: SECRET };
  }
  @Returns(Paginated(UserDto)) @Get("/ok-page") okPage() {
    return Results.Ok(paginated([row()], 1, 1, 10));
  }
  @Returns(UserDto) @Get("/ok") ok() {
    return Results.Ok(row()).header("x-extra", "1");
  }
  @Returns(UserDto) @Post("/created") created() {
    return Results.Created(new UserModel());
  }
  @Returns(UserDto) @Get("/accepted") accepted() {
    return Results.Accepted(row());
  }
  @Returns(UserDto) @Get("/json") json() {
    return Results.Json(row(), 201);
  }
  @Returns(UserDto) @Get("/custom") custom() {
    return new CustomResult();
  }
  @Returns(UserDto) @Get("/with-status") withStatus() {
    return withStatus(row(), 201);
  }
  @Returns(UserDto) @HttpCode(202) @Get("/http-code") httpCode() {
    return row();
  }
  @Returns(UserDto) @ResponseHeader("x-a", "b") @Get("/header") header() {
    return row();
  }
  @Returns(UserDto) @Get("/null") nothing() {
    return null;
  }
  @Returns(UserDto) @Get("/legacy") legacy() {
    return HttpResponse.Ok(row());
  }
  @Returns(RulesDto) @Get("/rules") rules() {
    return {
      user_name: "ann",
      both: SECRET,
      password: SECRET,
      requestOnly: SECRET,
      adminOnly: SECRET,
      documented: "yes",
      writeOnly: SECRET,
      undocumented: SECRET,
      price: "12.5",
      settings: { theme: { dark: true } },
      first: "Ann",
      last: "Lee",
    };
  }
  @Returns(ExcludeAllDto) @Get("/exclude-all") excludeAll() {
    return { id: 1, name: SECRET };
  }
  @Returns(CtDto) @Get("/ct") ct() {
    return {
      user_name: "ann",
      city: "Oslo",
      password: SECRET,
      posts: [{ id: 1, notes: SECRET }],
      code: "ab",
      other: SECRET,
    };
  }
  @Returns(OwnerDto) @Get("/pets") pets() {
    return {
      pets: [
        { kind: "cat", lives: 9, chip: SECRET },
        { kind: "dog", breed: "Lab", chip: SECRET },
      ],
    };
  }
  @Returns(TreeDto) @Get("/tree") tree() {
    return { id: 1, children: [{ id: 2, x: SECRET, children: [{ id: 3 }] }] };
  }
  @Returns(NameDto) @Get("/pick") pick() {
    return row();
  }
  @Returns(NoPostsDto) @Get("/omit") omit() {
    return row();
  }
  @Returns(UntypedDto) @Get("/untyped") untyped() {
    return { author: { id: 1, password_hash: SECRET } };
  }
  @Returns(UntypedDto) @Get("/untyped-scalar") untypedScalar() {
    return { author: "Ann" };
  }

  // Left alone.
  @Returns(UserDto) @Get("/thrown") thrown() {
    throw new NotFoundException("No user");
  }
  @Returns(UserDto) @Get("/not-found") notFound() {
    return Results.NotFound("No user");
  }
  @Returns(UserDto) @Get("/error") error() {
    return Results.Error(409, "Taken", { field: "name" });
  }
  @Returns(UserDto) @Get("/error-status") errorStatus() {
    return withStatus({ reason: "bad" }, 422);
  }
  @Returns(UserDto) @Get("/text") text() {
    return Results.Text("hello");
  }
  @Returns(UserDto) @Get("/no-content") noContent() {
    return Results.NoContent();
  }
  @Returns(UserDto) @Get("/file") file() {
    return Results.File(Buffer.from("bytes"), { filename: "a.txt" });
  }
  @Returns(UserDto) @Get("/stream") stream() {
    return Readable.from(["streamed"]);
  }
  @Returns(UserDto) @Get("/download") download() {
    return {
      download: true,
      stream: Readable.from(["file body"]),
      filename: "report.txt",
    };
  }
  @Returns(UserDto) @Get("/buffer") buffer() {
    return Buffer.from("raw");
  }
  @Returns(UserDto) @Get("/redirect") redirect() {
    return Results.Redirect("/r/one");
  }
  @Returns(UserDto) @Redirect("/r/one") @Get("/redirect2") redirect2() {
    return { url: "/r/list" };
  }
}

async function start(
  controllers: Parameters<MeghApplication["useControllers"]>[0],
  setup?: (app: MeghApplication) => void,
): Promise<MeghApplication> {
  const app = MeghApplication.getInternalApp();
  setup?.(app);
  app.useControllers(controllers);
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
])("@Returns with the %s handler", (_name, fast) => {
  let app: MeghApplication;
  const generated: Record<string, boolean> = {};

  beforeAll(async () => {
    fastPath.enabled = fast;
    fastPath.onRoute = (route, g) => (generated[route] = g);
    app = await start([ShapesController]);
  });
  afterAll(async () => {
    fastPath.enabled = true;
    fastPath.onRoute = undefined;
    await app.close();
  });
  const get = (path: string, method: "GET" | "POST" = "GET") =>
    app.inject({ method, url: `/r${path}` });

  it("uses that handler", () => {
    expect(new Set(Object.values(generated))).toEqual(new Set([fast]));
  });

  const model = { id: 1, name: "Ann" };
  it.each<[string, number, unknown]>([
    ["/one", 200, SENT],
    ["/async", 200, SENT],
    ["/model", 200, model],
    ["/hidden", 200, { id: 1 }],
    ["/list", 200, [SENT, model]],
    ["/set", 200, [SENT]],
    ["/ok", 200, { data: SENT }],
    ["/accepted", 202, { data: SENT }],
    ["/json", 201, SENT],
    ["/custom", 203, SENT],
    ["/with-status", 201, SENT],
    ["/http-code", 202, SENT],
    ["/header", 200, SENT],
    ["/legacy", 200, {}],
    ["/pick", 200, { name: "Ann" }],
    ["/omit", 200, { id: 1, name: "Ann", created_at: SENT.created_at }],
    ["/exclude-all", 200, { id: 1 }],
    ["/untyped-scalar", 200, { author: "Ann" }],
    ["/tree", 200, { id: 1, children: [{ id: 2, children: [{ id: 3 }] }] }],
    [
      "/pets",
      200,
      {
        pets: [
          { kind: "cat", lives: 9 },
          { kind: "dog", breed: "Lab" },
        ],
      },
    ],
    [
      "/ct",
      200,
      { userName: "ann", city: "Oslo", posts: [{ id: 1 }], code: "AB" },
    ],
    [
      "/rules",
      200,
      {
        userName: "ann",
        documented: "yes",
        price: 12.5,
        settings: { theme: { dark: true } },
        full: "Ann Lee",
        initials: "AL",
      },
    ],
  ])("GET %s sends only declared fields", async (path, status, body) => {
    const res = await get(path);
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual(body);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.body).not.toContain(SECRET);
  });

  it("keeps the { data } of Results.Created and its status", async () => {
    const res = await get("/created", "POST");
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ data: model });
  });

  it("keeps a page's meta", async () => {
    const meta = {
      total: 1,
      page: 1,
      perPage: 10,
      lastPage: 1,
      next: null,
      prev: null,
    };
    expect((await get("/page")).json()).toEqual({ data: [SENT], meta });
    expect((await get("/ok-page")).json()).toEqual({
      data: { data: [SENT], meta },
    });
  });

  it("keeps headers", async () => {
    expect((await get("/ok")).headers["x-extra"]).toBe("1");
    expect((await get("/header")).headers["x-a"]).toBe("b");
  });

  it("refuses a nested object of unknown shape, without sending it", async () => {
    const res = await get("/untyped");
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain(SECRET);
  });

  it("leaves errors alone", async () => {
    for (const path of ["/thrown", "/not-found"]) {
      const res = await get(path);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 404, message: "No user" });
    }
    expect((await get("/error")).json()).toMatchObject({
      code: 409,
      data: { field: "name" },
    });
    const res = await get("/error-status");
    expect(res.statusCode).toBe(422);
    expect(res.json()).toEqual({ reason: "bad" });
  });

  it.each([
    ["/text", 200, "hello"],
    ["/no-content", 204, ""],
    ["/file", 200, "bytes"],
    ["/stream", 200, "streamed"],
    ["/download", 200, "file body"],
    ["/buffer", 200, "raw"],
  ])("leaves GET %s alone", async (path, status, body) => {
    const res = await get(path);
    expect(res.statusCode).toBe(status);
    expect(res.body).toBe(body);
  });

  it("leaves null and redirects alone", async () => {
    expect((await get("/null")).body).toBe(
      (await get("/null")).statusCode === 200 ? "null" : "",
    );
    expect((await get("/redirect")).headers.location).toBe("/r/one");
    expect((await get("/redirect2")).headers.location).toBe("/r/list");
  });
});

describe("@Returns at startup", () => {
  let app: MeghApplication | undefined;
  afterEach(async () => {
    await app?.close().catch(() => undefined);
    app = undefined;
  });

  class EmptyDto {
    id!: number;
  }
  class OuterDto {
    @Type(() => EmptyDto) inner!: EmptyDto;
  }

  const startWith = async (type: unknown) => {
    @Controller("/bad")
    class BadController {
      @Returns(type as ReturnsType) @Get() show() {
        return {};
      }
    }
    app = await start([BadController]);
  };

  it.each([
    [
      "a class with no declared fields",
      EmptyDto,
      /BadController\.show: @Returns\(EmptyDto\) has no declared fields.*@Expose\(\)/,
    ],
    [
      "a nested class with none",
      OuterDto,
      /BadController\.show: OuterDto\.inner is EmptyDto, which has no declared fields/,
    ],
    ["undefined", undefined, /BadController\.show.*got undefined.*circular/],
    ["an undefined item", [undefined], /got undefined/],
    ["a JSON schema", { type: "object" }, /expects a DTO class/],
  ])("fails for %s", async (_name, type, message) => {
    await expect(startWith(type)).rejects.toThrow(message);
  });
});

describe("@Returns in the OpenAPI document", () => {
  it("is the success response, unless one is documented", async () => {
    @Controller("/docs-r")
    class DocsController {
      @Returns(UserDto) @ApiResponse(404) @Get("/one") one() {
        return {};
      }
      @Returns([UserDto]) @Get("/list") list() {
        return [];
      }
      @Returns(Paginated(UserDto)) @Get("/page") page() {
        return {};
      }
      @Returns(UserDto) @HttpCode(201) @Post("/made") made() {
        return {};
      }
      @Returns(UserDto) @ApiResponse(201, PostDto) @Post("/own") own() {
        return {};
      }
      @Returns(UserDto)
      @ApiResponse(200, undefined, "The user")
      @Get("/desc")
      desc() {
        return {};
      }
    }
    const app = await start([DocsController], (a) =>
      a.useOpenApi({ info: { title: "T", version: "1" } }),
    );
    try {
      type Schema = {
        properties: Record<string, { items?: unknown }>;
      };
      type Reply = {
        description: string;
        content: Record<string, { schema: Schema }>;
      };
      type Operation = { responses: Record<string, Reply> };
      const { fastify } = app as unknown as {
        fastify: {
          swagger(): {
            paths: Record<string, Record<string, Operation>>;
            components: { schemas: Record<string, Schema> };
          };
        };
      };
      const doc = fastify.swagger();
      const responses = (path: string, method = "get") =>
        doc.paths[`/docs-r${path}`][method].responses;
      const schema = (r: Reply) => r.content["application/json"].schema;
      const ref = { $ref: "#/components/schemas/UserDto" };

      expect(schema(responses("/one")["200"])).toEqual(ref);
      expect(responses("/one")["404"]).toBeDefined();
      expect(schema(responses("/list")["200"])).toEqual({
        type: "array",
        items: ref,
      });
      expect(schema(responses("/page")["200"]).properties.data.items).toEqual(
        ref,
      );
      expect(schema(responses("/made", "post")["201"])).toEqual(ref);
      expect(responses("/made", "post")["200"]).toBeUndefined();
      expect(Object.keys(responses("/own", "post"))).toEqual(["201"]);
      expect(schema(responses("/own", "post")["201"])).toEqual({
        $ref: "#/components/schemas/PostDto",
      });
      expect(responses("/desc")["200"].description).toBe("The user");
      expect(schema(responses("/desc")["200"])).toEqual(ref);
      expect(
        Object.keys(doc.components.schemas.UserDto.properties).sort(),
      ).toEqual(["created_at", "id", "name", "pinned", "posts", "tags"]);
    } finally {
      await app.close();
    }
  });
});
