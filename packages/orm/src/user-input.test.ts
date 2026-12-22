import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";
import { BadRequestException } from "@meghjs/core";
import { DB, Model } from "./index";

class Product extends Model {
  static readonly table = "ui_products";
  id: number;
  name: string;
  price: number;
}

let db: Kysely<any>;

beforeAll(async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    create table ui_products (id integer primary key, name text, price integer);
    insert into ui_products (name, price) values
      ('100% cotton', 30), ('snake_case mug', 10), ('snakeXcase mug', 10),
      ('Wow! [new]', 20);
  `);
  db = new Kysely({ dialect: new SqliteDialect({ database: sqlite }) });
  Model.useConnection(db);
});

afterAll(() => db.destroy());

const queries = {
  "model query": () => Product.query() as any,
  "DB.table": () => DB.table("ui_products") as any,
};

describe.each(Object.entries(queries))("search terms: %s", (_name, query) => {
  const names = async (q: any) =>
    (await q.orderBy("id").get()).map((r: any) => r.name);

  it("takes wildcards literally", async () => {
    expect(await names(query().whereContains("name", "%"))).toEqual([
      "100% cotton",
    ]);
    expect(await names(query().whereContains("name", "e_c"))).toEqual([
      "snake_case mug",
    ]);
    expect(await names(query().whereContains("name", "! [n"))).toEqual([
      "Wow! [new]",
    ]);
  });

  it("anchors whereStartsWith, and joins with or", async () => {
    expect(await names(query().whereStartsWith("name", "mug"))).toEqual([]);
    expect(
      await names(
        query().whereStartsWith("name", "100%").orWhereContains("name", "["),
      ),
    ).toEqual(["100% cotton", "Wow! [new]"]);
    expect(
      await names(
        query().whereContains("name", "zzz").orWhereStartsWith("name", "Wow"),
      ),
    ).toEqual(["Wow! [new]"]);
  });
});

describe.each(Object.entries(queries))("sortBy: %s", (_name, query) => {
  const ids = async (q: any) => (await q.get()).map((r: any) => r.id);

  it("sorts by allowed columns, with - for descending", async () => {
    expect(await ids(query().sortBy("-price,name", ["price", "name"]))).toEqual(
      [1, 4, 3, 2],
    );
  });

  it("uses the fallback without a sort", async () => {
    expect(await ids(query().sortBy(undefined, ["price"], "-id"))).toEqual([
      4, 3, 2, 1,
    ]);
    expect(await ids(query().sortBy("", ["price"]).orderBy("id"))).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it.each([
    "password",
    "-password",
    "price,password",
    "price desc",
    "-",
    ["price"],
    "price,-price",
  ])("answers %j with a 400 that doesn't repeat it", (sort) => {
    let error: any;
    try {
      query().sortBy(sort, ["price", "name"]);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toBe(
      "Invalid sort. Sort by: price, name (add \"-\" in front for descending).",
    );
  });
});
