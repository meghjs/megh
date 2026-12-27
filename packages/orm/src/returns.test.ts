import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";
import {
  Controller,
  Expose,
  Get,
  MeghApplication,
  Paginated,
  Results,
  Returns,
  Type,
} from "@meghjs/core";
import { belongsTo, hasMany, Model } from "./index";

class RtUser extends Model {
  static readonly table = "rt_users";
  static readonly hidden = ["phone"];
  id: number;
  name: string;
  phone: string;
  password_hash: string;
  posts = hasMany(() => RtPost, "user_id");
}

class RtPost extends Model {
  static readonly table = "rt_posts";
  id: number;
  user_id: number;
  title: string;
  user = belongsTo(() => RtUser, "user_id");
}

class RtPostDto {
  @Expose() title!: string;
}

class RtUserDto {
  @Expose() id!: number;
  @Expose() name!: string;
  @Expose() phone!: string; // hidden on the model, so still not sent
  @Type(() => RtPostDto) posts?: RtPostDto[];
}

class RtPostWithUserDto {
  @Expose() title!: string;
  @Type(() => RtUserDto) user!: RtUserDto;
}

@Controller("/rt")
class RtController {
  @Returns(RtUserDto) @Get("/one") one() {
    return RtUser.query().with("posts").firstOrFail();
  }
  @Returns([RtUserDto]) @Get("/list") list() {
    return RtUser.query().get();
  }
  @Returns(Paginated(RtUserDto)) @Get("/page") page() {
    return RtUser.query().orderBy("id").paginate({ page: 1, perPage: 5 });
  }
  @Returns(Paginated(RtUserDto)) @Get("/cursor") cursor() {
    return RtUser.query().cursorPaginate({ perPage: 5 });
  }
  @Returns(RtUserDto) @Get("/ok") async ok() {
    return Results.Ok(await RtUser.query().firstOrFail());
  }
  @Returns(RtPostWithUserDto) @Get("/nested") nested() {
    return RtPost.query().with("user").firstOrFail();
  }
}

describe("@Returns with models", () => {
  let app: MeghApplication;
  let db: Parameters<typeof Model.useConnection>[0];

  beforeAll(async () => {
    const sqlite = new Database(":memory:");
    sqlite.exec(`
      create table rt_users (id integer primary key, name text, phone text, password_hash text);
      create table rt_posts (id integer primary key, user_id integer, title text);
      insert into rt_users values (1, 'Ann', '555', 'HASH');
      insert into rt_posts values (1, 1, 'Hello');
    `);
    db = new Kysely({ dialect: new SqliteDialect({ database: sqlite }) });
    Model.useConnection(db);
    app = MeghApplication.getInternalApp();
    app.useControllers([RtController]);
    await app.run(0);
  });
  afterAll(async () => {
    await app.close();
    await db.destroy();
  });

  const ann = { id: 1, name: "Ann" };
  it.each<[string, unknown]>([
    ["/one", { ...ann, posts: [{ title: "Hello" }] }],
    ["/list", [ann]],
    ["/page", { data: [ann], meta: { total: 1, page: 1 } }],
    ["/cursor", { data: [ann], meta: { perPage: 5, hasMore: false } }],
    ["/ok", { data: ann }],
    ["/nested", { title: "Hello", user: ann }],
  ])("GET %s never sends password_hash", async (path, body) => {
    const res = await app.inject({ method: "GET", url: `/rt${path}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject(body as object);
    expect(res.body).not.toMatch(/HASH|password_hash|phone|user_id/);
  });
});
