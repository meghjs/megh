import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../src/program";
import { makeFactory, makeModel, makePolicy, makeResource, syncModel } from "../src/generators/make";
import { runCodemods } from "../src/upgrade/codemod";
import { CODEMODS, codemodsBetween } from "../src/upgrade/registry";
import { findInstalledPackage } from "../src/utils/project";
import { columnForProperty, configuredColumnNaming, propertyForColumn, usesCamelCaseProperties } from "../src/utils/column-naming";

/** Which property a column gets, by the project's `columnNaming`. */

let tmp: string;

function write(rel: string, content: string) {
  const file = path.join(tmp, ...rel.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
const read = (rel: string) => fs.readFileSync(path.join(tmp, ...rel.split("/")), "utf8");

const MIGRATION = "src/database/migrations/20260101000000_create_posts_table.ts";
const CREATE_POSTS = `import { defineMigration } from "@meghjs/orm";

export default defineMigration({
  async up(schema) {
    await schema.create("posts", (table) => {
      table.id();
      table.string("page_title");
      table.string("address_2");
      table.foreignId("user_id");
      table.timestamps();
    });
  },
  async down(schema) {
    await schema.dropIfExists("posts");
  },
});
`;

beforeEach(() => {
  // Inside the package, so that db:seed finds the installed ORM.
  const base = path.join(__dirname, "..", "node_modules", ".megh-test");
  fs.mkdirSync(base, { recursive: true });
  tmp = fs.mkdtempSync(path.join(base, "naming-"));
  write("package.json", JSON.stringify({ name: "x" }));
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("names", () => {
  it.each([
    ["created_at", "createdAt"],
    ["id", "id"],
    ["oauth_provider_id", "oauthProviderId"],
    ["address_2", "address2"],
    ["_internal_id", "_internalId"],
    ["createdAt", "createdAt"],
  ])("%s is the property %s", (column, property) => {
    expect(propertyForColumn(column, true)).toBe(property);
    expect(propertyForColumn(column, false)).toBe(column);
  });

  it("maps properties to columns with the ORM's rule", () => {
    const orm = require("@meghjs/orm");
    // Not exported: read it from the package's files.
    const { columnName } = require(path.join(findInstalledPackage("@meghjs/orm", __dirname)!, "dist", "naming.js"));
    class Sample extends orm.Model {}
    const properties = ["createdAt", "address2", "userID", "HTMLBody", "x", "a1B", "created_at"];
    for (const p of properties) orm.Column({ type: "string" })(Sample.prototype, p);
    expect(properties.map(columnForProperty)).toEqual(properties.map((p) => columnName(Sample, p)));
  });
});

describe("the project's setting", () => {
  it.each([
    ["app.useMeghORM({ columnNaming: 'same' });", "same"],
    ['app.useMeghORM({ url, columnNaming: "snake_case" });', "snake_case"],
    ['app.useMeghORM({ naming: "preserve" });', "same"],
    ['setColumnNaming("same");', "same"],
    ['setNamingStrategy("snake_case");', "snake_case"],
    ['// app.useMeghORM({ columnNaming: "same" });', undefined],
    ['const chart = { naming: "preserve" };', undefined],
    ["app.useMeghORM();", undefined],
  ])("%s", (code, expected) => {
    write("src/app.ts", code);
    expect(configuredColumnNaming(tmp)).toBe(expected);
  });

  it("prefers megh.database in package.json", () => {
    write("package.json", JSON.stringify({ megh: { database: { columnNaming: "same" } } }));
    write("src/app.ts", 'app.useMeghORM({ columnNaming: "snake_case" });');
    expect(configuredColumnNaming(tmp)).toBe("same");
  });

  it("is camelCase from the ORM's 0.11 on", () => {
    expect(usesCamelCaseProperties(tmp)).toBe(true);
    const installed = (version: string) =>
      write("node_modules/@meghjs/orm/package.json", JSON.stringify({ name: "@meghjs/orm", version }));
    installed("0.10.3");
    expect(usesCamelCaseProperties(tmp)).toBe(false);
    installed("0.11.0-next.2");
    expect(usesCamelCaseProperties(tmp)).toBe(true);
  });
});

describe("generators", () => {
  it("write camelCase properties, with a name for columns they don't map to", () => {
    write(MIGRATION, CREATE_POSTS);
    makeModel("post", { cwd: tmp, orm: true });
    const model = read("src/models/post.model.ts");
    expect(model).toContain("@Column()\n  pageTitle!: string;");
    expect(model).toContain("@Column({ name: 'address_2' })\n  address2!: string;");
    expect(model).toContain("@CreatedAt()\n  createdAt?: Date;");
  });

  it('keep the column names in a project set to "same"', () => {
    write("src/app.ts", 'app.useMeghORM({ columnNaming: "same" });');
    write(MIGRATION, CREATE_POSTS);
    makeResource("post", { cwd: tmp });
    makeFactory("post", { cwd: tmp });
    makePolicy("post", { cwd: tmp });
    const model = read("src/models/post.model.ts");
    expect(model).toContain("@Column()\n  page_title!: string;");
    expect(model).toContain("@Column()\n  address_2!: string;");
    expect(read("src/dtos/post.dto.ts")).toContain("page_title!: string;");
    expect(read("src/database/factories/post.factory.ts")).toContain("// user_id: UserFactory");
    expect(read("src/policies/post.policy.ts")).toContain("post.user_id");
  });

  it("write policies for userId", () => {
    makePolicy("post", { cwd: tmp });
    expect(read("src/policies/post.policy.ts")).toContain("post.userId");
    expect(read("src/policies/post.policy.spec.ts")).toContain("{ userId: 1 }");
  });

  it("model:sync updates fields under the names they have", () => {
    write(MIGRATION, CREATE_POSTS);
    makeModel("post", { cwd: tmp, orm: true });
    const before = read("src/models/post.model.ts");
    syncModel("post", { cwd: tmp });
    expect(read("src/models/post.model.ts")).toBe(before);

    // A snake_case property from before 0.11 maps to the same column: it stays.
    write("src/models/post.model.ts", before.replace("pageTitle!", "page_title!"));
    write(
      MIGRATION,
      CREATE_POSTS.replace('table.string("page_title")', 'table.string("page_title").nullable()').replace(
        'table.string("address_2")',
        'table.string("address_2").nullable()',
      ),
    );
    syncModel("post", { cwd: tmp });
    const after = read("src/models/post.model.ts");
    expect(after).toMatch(/page_title!?: string \| null/);
    expect(after).not.toContain("pageTitle");
    expect(after).toMatch(/@Column\(\{ name: 'address_2'[^\n]*\n  address2!?: string \| null/);
  });
});

describe("db:seed", () => {
  const seed = async (setting: string, column: string) => {
    write(".env", `DATABASE_URL=sqlite:${path.join(tmp, "db.sqlite")}\n`);
    write("src/app.ts", `app.useMeghORM(${setting});`);
    write(MIGRATION, CREATE_POSTS.replace(/table\.string\("page_title"\);[\s\S]*?timestamps\(\);/, `table.string("${column}");`));
    write(
      "src/database/seeders/posts.seeder.ts",
      `import { Column, Model, PrimaryKey, AutoIncrement, Table, defineSeeder } from "@meghjs/orm";

@Table("posts")
class Post extends Model {
  @PrimaryKey() @AutoIncrement() id?: number;
  @Column() pageTitle!: string;
}

export default defineSeeder({
  async run() {
    await Post.create({ pageTitle: "Hello" });
  },
});
`,
    );
    expect(await runCli(["migrate", "--seed"], { cwd: tmp })).toBe(0);
    const Database = require("better-sqlite3");
    const db = new Database(path.join(tmp, "db.sqlite"), { readonly: true });
    try {
      expect(db.prepare("select * from posts").get()[column]).toBe("Hello");
    } finally {
      db.close();
    }
  };

  it("uses snake_case columns by default", () => seed("", "page_title"));
  it('uses the app\'s "same"', () => seed('{ columnNaming: "same" }', "pageTitle"));
});

describe("megh upgrade", () => {
  const codemod = () => CODEMODS.filter((m) => m.id === "column-naming");
  const MODEL = `import { Column, Model } from "@meghjs/orm";

export class Post extends Model {
  @Column()
  pageTitle!: string;
}
`;

  it("runs for apps from before the default changed, not for apps created after it", () => {
    const ids = (from: string) => codemodsBetween(from, "0.11.0").map((m) => m.id);
    expect(ids("0.10.3")).toContain("column-naming");
    expect(ids("0.11.0-next.1")).toContain("column-naming");
    expect(ids("0.11.0-next.2")).not.toContain("column-naming");
  });

  it("names files that connect on their own when a model depends on the setting", async () => {
    write("src/app.ts", "app.useMeghORM();\n");
    write("src/models/post.model.ts", MODEL);
    write("scripts/import.ts", "Model.useConnection(db);\n");
    const { manual } = await runCodemods(tmp, codemod());
    expect(manual).toHaveLength(1);
    expect(manual[0].message).toMatch(/scripts\/import\.ts connects without/);
    expect(manual[0].message).not.toContain("src/app.ts");
  });

  it("names the app when its settings can't be read", async () => {
    write("src/app.ts", 'import { database } from "./database";\napp.useMeghORM(database);\n');
    write("src/database.ts", 'export const database = { url: "sqlite:a.db" };\n');
    write("src/models/post.model.ts", MODEL);
    const { manual } = await runCodemods(tmp, codemod());
    expect(manual[0].message).toContain("src/app.ts connects without");
  });

  it("says nothing when no column name changes", async () => {
    write("scripts/import.ts", "Model.useConnection(db);\n");
    write("src/models/post.model.ts", MODEL.replace("pageTitle", "page_title"));
    expect((await runCodemods(tmp, codemod())).manual).toEqual([]);
  });
});
