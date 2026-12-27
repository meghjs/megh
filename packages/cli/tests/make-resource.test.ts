import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { runCli } from "../src/program";
import { makeResource } from "../src/generators/make";
import { readModelSchema } from "../src/generators/resource";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-resource-"));
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "x" }));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const read = (...p: string[]) => fs.readFileSync(path.join(tmp, ...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(tmp, ...p));
const writeFile = (rel: string, content: string) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const CREATE_USERS = `import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("users")
    .addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("email", "varchar(255)", (col) => col.notNull().unique())
    .addColumn("bio", "text")
    .addColumn("age", "integer")
    .addColumn("rating", "decimal(3, 1)")
    .addColumn("is_admin", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("born_on", "date")
    .addColumn("settings", "json")
    .addColumn("created_at", "timestamp", (col) => col.notNull().defaultTo(sql\`CURRENT_TIMESTAMP\`))
    .addColumn("updated_at", "timestamp", (col) => col.notNull().defaultTo(sql\`CURRENT_TIMESTAMP\`))
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("users").execute();
}
`;

const usersMigration = () => writeFile("src/database/migrations/20260101000000_create_users_table.ts", CREATE_USERS);

/** The body of `class <name> { ... }` in a file. */
const classBody = (source: string, name: string) => source.split(`class ${name} {`)[1].split(/\n}\n/)[0];

describe("make:resource from a migration", () => {
  beforeEach(usersMigration);

  it("writes the model, DTOs, service and controller", () => {
    const files = makeResource("user", { cwd: tmp }).map((f) => path.relative(tmp, f).split(path.sep).join("/"));
    expect(files).toEqual([
      "src/models/user.model.ts",
      "src/dtos/user.dto.ts",
      "src/services/user.service.ts",
      "src/controllers/users.controller.ts",
      "src/services/user.service.spec.ts",
      "src/controllers/users.controller.spec.ts",
    ]);
    expect(read("src", "models", "user.model.ts")).toContain("@Table('users')");
  });

  it("writes no tests with notest", () => {
    const files = makeResource("user", { cwd: tmp, notest: true });
    expect(files.some((f) => f.endsWith(".spec.ts"))).toBe(false);
    expect(fs.existsSync(path.join(tmp, "src", "services", "user.service.spec.ts"))).toBe(false);
  });

  it("validates the writable columns in the DTOs", () => {
    makeResource("user", { cwd: tmp });
    const dto = read("src", "dtos", "user.dto.ts");
    const create = classBody(dto, "CreateUserDto");
    // Generated key and timestamps are never sent.
    expect(create).not.toMatch(/\bid[!?]:|createdAt|updatedAt/);
    expect(create).toContain("@IsString()\n  name!: string;");
    expect(create).toContain("@IsEmail()\n  @MaxLength(255)\n  email!: string;");
    expect(create).toContain("@IsOptional()\n  @IsString()\n  bio?: string | null;");
    expect(create).toContain("@IsOptional()\n  @IsInt()\n  age?: number | null;");
    expect(create).toContain("@IsOptional()\n  @IsNumber()\n  rating?: number | null;");
    // A column with a default may be left out.
    expect(create).toContain("@IsOptional()\n  @IsBoolean()\n  isAdmin?: boolean;");
    expect(create).toContain("@Type(() => Date)\n  @IsDate()\n  bornOn?: Date | null;");
    expect(create).toContain("@IsObject()\n  settings?: Record<string, unknown> | null;");

    const update = classBody(dto, "UpdateUserDto");
    expect(update).toContain("@IsOptional()\n  @IsString()\n  name?: string;");
    expect(update).not.toContain("!:");
    expect(dto).toContain("export class ListUsersQuery");
    expect(dto).toMatch(/import \{ [^}]*IsEmail[^}]*IsObject[^}]* \} from '@meghjs\/core';/);
  });

  it("declares the columns to send in a response DTO", () => {
    makeResource("user", { cwd: tmp });
    const dto = classBody(read("src", "dtos", "user.dto.ts"), "UserDto");
    expect(dto).toContain("@Expose()\n  id!: number;");
    expect(dto).toContain("@Expose()\n  email!: string;");
    // A nullable type is erased at runtime, so its schema is written out.
    expect(dto).toContain("@OpenApiProperty({ type: 'string', nullable: true })\n  bio!: string | null;");
    expect(dto).toContain("@OpenApiProperty({ type: 'string', format: 'date-time', nullable: true })\n  bornOn!: Date | null;");
    expect(dto).toContain("@Type(() => Object)\n  settings!: Record<string, unknown> | null;");
    expect(dto).toMatch(/createdAt!: Date/);
  });

  it("leaves hidden and secret columns out of the response DTO", () => {
    fs.mkdirSync(path.join(tmp, "src", "models"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "src", "models", "account.model.ts"),
      [
        "import { Model } from '@meghjs/orm';",
        "export class Account extends Model {",
        "  static readonly table = 'accounts';",
        "  static readonly hidden = ['notes'];",
        "  id!: number;",
        "  email!: string;",
        "  notes!: string;",
        "  password_hash!: string;",
        "  shipping!: string;",
        "}",
      ].join("\n"),
    );
    makeResource("account", { cwd: tmp });
    const source = read("src", "dtos", "account.dto.ts");
    const dto = classBody(source, "AccountDto");
    expect(dto).toMatch(/id!: number;[\s\S]*email!: string;[\s\S]*shipping!: string;/);
    expect(dto).not.toMatch(/notes|password_hash/);
    expect(source).toContain("Left out because they look secret: password_hash.");
  });

  it("writes a Megh ORM service and a typed controller", () => {
    makeResource("user", { cwd: tmp });
    const service = read("src", "services", "user.service.ts");
    expect(service).toContain("import { User } from '../models/user.model';");
    expect(service).toContain("return User.query().orderBy('id').paginate(request);");
    expect(service).toContain("create(input: CreateInput<typeof User>)");
    expect(service).toContain("return user.fill(sent).save();");
    expect(service).toContain("await user.delete();");

    const ctrl = read("src", "controllers", "users.controller.ts");
    expect(ctrl).toContain("@Controller('/users')");
    expect(ctrl).toContain("index(@Query() query: ListUsersQuery)");
    expect(ctrl).toContain("create(@Body() body: CreateUserDto)");
    expect(ctrl).toContain(
      "@Put('/:id')\n  @Returns(UserDto)\n  @ApiResponse(404)\n  update(@Param('id') id: number, @Body() body: UpdateUserDto)",
    );
    // Responses are filtered by the response DTO, and findOrFail()'s 404 is documented.
    expect(ctrl).toContain("import { CreateUserDto, ListUsersQuery, UpdateUserDto, UserDto } from '../dtos/user.dto';");
    expect(ctrl).not.toContain("models/user.model");
    expect(ctrl).toContain("@Get()\n  @Returns(Paginated(UserDto))\n  index(");
    expect(ctrl).toContain("this.userService.findOrFail(Number(id))");
    expect(ctrl).not.toContain("@Patch");
  });

  it("documents the service class and every method with JSDoc", () => {
    makeResource("user", { cwd: tmp });
    const service = read("src", "services", "user.service.ts");
    expect(service).toMatch(/\/\*\*\n \* Reads and writes User rows[\s\S]*?@example[\s\S]*?\*\/\n@AppService\nexport class UserService/);
    for (const method of ["findAll()", "paginate(", "find(", "findOrFail(", "create(", "async update(", "async delete("]) {
      const at = service.indexOf(`\n  ${method}`);
      expect(at, method).toBeGreaterThan(-1);
      // The method is directly preceded by a JSDoc block.
      expect(service.slice(0, at).trimEnd().endsWith("*/"), method).toBe(true);
    }
    expect(service).toContain("@param id - The `id` to look up.");
    expect(service.match(/@throws NotFoundException/g)).toHaveLength(3); // findOrFail, update, delete
    expect(service).toContain("{@link UserService.paginate}");
    expect(service).not.toMatch(/\{(ClassName|Model|modelVar|modelImport|primaryKey|primaryKeyType)\}/);
  });

  it("supports nested names and irregular plurals", () => {
    writeFile(
      "src/database/migrations/20260102000000_create_categories_table.ts",
      `export async function up(db) {
  await db.schema.createTable("categories").addColumn("id", "integer", (c) => c.primaryKey()).addColumn("name", "text").execute();
}`,
    );
    makeResource("admin/Category", { cwd: tmp });
    // The type folder comes first: src/{models,services,controllers,dtos}/admin/.
    const ctrl = read("src", "controllers", "admin", "categories.controller.ts");
    expect(ctrl).toContain("@Controller('/admin/categories')");
    expect(ctrl).toContain("from '../../dtos/admin/category.dto'");
    expect(ctrl).toContain("from '../../services/admin/category.service'");
    expect(read("src", "dtos", "admin", "category.dto.ts")).toContain("class ListCategoriesQuery");
    expect(exists("src", "models", "admin", "category.model.ts")).toBe(true);
    expect(exists("src", "admin")).toBe(false);
  });

  it("finds a model in the 0.6.3-0.8 location (src/admin/models/)", () => {
    writeFile(
      "src/database/migrations/20260102000000_create_categories_table.ts",
      `export async function up(db) {
  await db.schema.createTable("categories").addColumn("id", "integer", (c) => c.primaryKey()).addColumn("name", "text").execute();
}`,
    );
    writeFile(
      "src/admin/models/category.model.ts",
      `import { Column, Model, Table } from "@meghjs/orm";
@Table("categories")
export class Category extends Model {
  @Column() declare id: number;
  @Column() declare name: string;
}
`,
    );
    makeResource("admin/Category", { cwd: tmp });
    const service = read("src", "services", "admin", "category.service.ts");
    expect(service).toContain("from '../../admin/models/category.model'");
    expect(exists("src", "models", "admin", "category.model.ts")).toBe(false);
  });

  it("reads another table with --table", () => {
    makeResource("member", { cwd: tmp, table: "users" });
    expect(read("src", "models", "member.model.ts")).toContain("@Table('users')");
    expect(read("src", "dtos", "member.dto.ts")).toContain("email!: string;");
  });

  it("refuses to overwrite and writes nothing; --force overwrites", () => {
    writeFile("src/services/user.service.ts", "// mine");
    expect(() => makeResource("user", { cwd: tmp })).toThrow(/Already exists: src\/services\/user\.service\.ts/);
    expect(exists("src", "models", "user.model.ts")).toBe(false);
    expect(exists("src", "controllers")).toBe(false);
    makeResource("user", { cwd: tmp, force: true });
    expect(read("src", "services", "user.service.ts")).toContain("class UserService");
  });
});

describe("make:resource with an existing model", () => {
  it("reuses the model, skipping statics, relations and methods", () => {
    usersMigration();
    const model = `import { Model, hasMany } from "@meghjs/orm";
import { Post } from "./post.model";

export class User extends Model {
  static readonly table = "users";
  static readonly generated = ["id", "is_admin"] as const;
  static readonly timestamps = true;
  static readonly casts = {
    is_admin: "boolean",
  } as const;

  id!: number;
  name!: string;
  email!: string;
  nickname!: string | null; // not in the migration
  is_admin!: boolean;
  created_at!: Date;
  updated_at!: Date;

  posts = hasMany(() => Post);

  greet(): string {
    const label: string = this.name;
    return label;
  }
}
`;
    writeFile("src/models/user.model.ts", model);
    makeResource("User", { cwd: tmp });
    expect(read("src", "models", "user.model.ts")).toBe(model);
    const create = classBody(read("src", "dtos", "user.dto.ts"), "CreateUserDto");
    expect(create.match(/^\s+\w+[!?]:/gm)!.map((l) => l.trim().slice(0, -2))).toEqual([
      "name",
      "email",
      "nickname",
      "is_admin",
    ]);
    // The migration still supplies the column's length.
    expect(create).toContain("@MaxLength(255)\n  email!: string;");
  });

  it("works without a migration when the model exists", () => {
    writeFile(
      "src/models/token.model.ts",
      `import { Model } from "@meghjs/orm";
export class Token extends Model {
  static readonly primaryKey = "uuid";
  static readonly generated = [] as const;

  uuid!: string;
  label!: string;
}
`,
    );
    makeResource("token", { cwd: tmp });
    const create = classBody(read("src", "dtos", "token.dto.ts"), "CreateTokenDto");
    // A key that is not generated is sent by the client.
    expect(create).toContain("@IsString()\n  uuid!: string;");
    expect(read("src", "services", "token.service.ts")).toContain("orderBy('uuid')");
    const ctrl = read("src", "controllers", "tokens.controller.ts");
    expect(ctrl).toContain("show(@Param('id') id: string)");
    expect(ctrl).toContain("this.tokenService.findOrFail(id)");
  });

  it("uses the TypeORM service for an @Entity model, without DTOs", () => {
    writeFile(
      "src/models/order.model.ts",
      `import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'orders' })
export class Order {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({
    nullable: true,
  })
  note!: string;
}
`,
    );
    makeResource("order", { cwd: tmp });
    expect(read("src", "services", "order.service.ts")).toContain("@InjectRepository(Order)");
    expect(read("src", "controllers", "orders.controller.ts")).toContain("@Controller('/orders')");
    expect(exists("src", "dtos")).toBe(false);
  });
});

describe("readModelSchema", () => {
  it("reads a model described with decorators", () => {
    const schema = readModelSchema(`import { Model, Table, Column, PrimaryKey, AutoIncrement, CreatedAt, HasMany } from "@meghjs/orm";

@Table("orders")
export class Order extends Model {
  @PrimaryKey() @AutoIncrement() id?: number;
  @Column() customer_id!: number;
  @Column({ nullable: true }) note!: string | null;
  @Column({
    type: "decimal",
    cast: "number",
  })
  total!: number;
  @Column({ default: "new" }) status?: string;
  @CreatedAt() created_at?: Date;

  @HasMany(() => Line) lines!: HasMany<Line>;
  private cache!: string;
  scratch!: string;
}`);
    expect(schema).toMatchObject({ kind: "megh", table: "orders", primaryKey: "id", primaryKeyType: "number" });
    expect(schema.inputFields).toEqual([
      { name: "customer_id", ts: "number", nullable: false, generated: false },
      { name: "note", ts: "string", nullable: true, generated: false },
      { name: "total", ts: "number", nullable: false, generated: false },
      { name: "status", ts: "string", nullable: false, generated: true },
    ]);
  });

  it("reads TypeORM columns, with multi-line decorators", () => {
    const schema = readModelSchema(`@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    nullable: true,
  })
  note!: string;

  @Column()
  total!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @ManyToOne(() => User)
  user!: User;
}`);
    expect(schema).toMatchObject({ kind: "typeorm", table: "orders", primaryKey: "id", primaryKeyType: "string" });
    expect(schema.inputFields.map((f) => [f.name, f.nullable])).toEqual([
      ["note", true],
      ["total", false],
    ]);
  });
});

describe("make:resource errors and CLI", () => {
  it("fails with a hint when there is no model and no migration, writing nothing", async () => {
    expect(() => makeResource("widget", { cwd: tmp })).toThrow(/megh make:migration create_widgets_table/);
    expect(exists("src")).toBe(false);
    expect(await runCli(["make:resource", "widget"], { cwd: tmp })).toBe(1);
  });

  it("runs as make:resource and its m:r alias", async () => {
    usersMigration();
    expect(await runCli(["make:resource", "user"], { cwd: tmp })).toBe(0);
    expect(await runCli(["m:r", "user", "-f"], { cwd: tmp })).toBe(0);
    expect(exists("src", "controllers", "users.controller.ts")).toBe(true);
  });

  it("leaves no unrendered placeholders", () => {
    usersMigration();
    makeResource("user", { cwd: tmp });
    for (const dir of ["models", "dtos", "services", "controllers"]) {
      for (const file of fs.readdirSync(path.join(tmp, "src", dir))) {
        expect(read("src", dir, file)).not.toMatch(/\{[A-Za-z]+\}/);
      }
    }
  });
});

// ── Access: who may call a generated resource (GHSA-cx97-gqqw-cf2m) ──────────

const CREATE_NOTES = `import { type Kysely } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("notes")
    .addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
    .addColumn("title", "varchar(120)", (col) => col.notNull())
    .addColumn("body", "text")
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("notes").execute();
}
`;

const CREATE_TAGS = `import { type Kysely } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("tags")
    .addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
    .addColumn("name", "varchar(40)", (col) => col.notNull())
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("tags").execute();
}
`;

const APP_WITH_AUTH = `import { Megh } from "@meghjs/core";
import { AppAuthentication } from "./auth/authentication";
import { AppAuthorization } from "./auth/authorization";

const app = Megh.createApplication();
app.useAuthentication(AppAuthentication);
app.useAuthorization(AppAuthorization);
export default app;
`;

describe("make:resource access control", () => {
  beforeEach(() => {
    usersMigration();
    writeFile("src/database/migrations/20260101000001_create_notes_table.ts", CREATE_NOTES);
    writeFile("src/database/migrations/20260101000002_create_tags_table.ts", CREATE_TAGS);
  });

  const withAuth = () => writeFile("src/app.ts", APP_WITH_AUTH);
  const warnings = () => (console.warn as any).mock.calls.flat().join("\n") + (console.log as any).mock.calls.flat().join("\n");

  describe("without authentication in src/app.ts", () => {
    it("generates public routes, says so in the controller, and warns", () => {
      makeResource("note", { cwd: tmp });
      const controller = read("src", "controllers", "notes.controller.ts");
      expect(controller).not.toMatch(/^@Authorized/m);
      expect(controller).toContain("PUBLIC: anyone can call these routes");
      expect(warnings()).toMatch(/notes\.controller\.ts is PUBLIC/);
    });

    it("refuses --owner, which needs a signed-in user", () => {
      expect(() => makeResource("note", { cwd: tmp, owner: "user_id" })).toThrow(/needs authentication/);
      expect(exists("src", "controllers", "notes.controller.ts")).toBe(false);
    });
  });

  describe("with authentication in src/app.ts", () => {
    beforeEach(withAuth);

    it("requires a signed-in user on a resource without an owner", () => {
      makeResource("tag", { cwd: tmp });
      const controller = read("src", "controllers", "tags.controller.ts");
      expect(controller).toMatch(/@Authorized\(\)\n@Controller\('\/tags'\)/);
      expect(controller).toMatch(/import \{[^}]*\bAuthorized\b[^}]*\} from '@meghjs\/core'/);
      expect(controller).not.toContain("PUBLIC");
    });

    it("scopes a resource with a foreign key to users to the signed-in user", () => {
      makeResource("note", { cwd: tmp });
      const controller = read("src", "controllers", "notes.controller.ts");
      const service = read("src", "services", "note.service.ts");
      const dto = read("src", "dtos", "note.dto.ts");

      // Every route needs a user, and passes the user's id to the service.
      expect(controller).toMatch(/@Authorized\(\)\n@Controller\('\/notes'\)/);
      for (const route of ["index", "show", "create", "update", "delete"]) {
        expect(controller).toMatch(new RegExp(`${route}\\(@AuthUser\\(\\) user: Owner`));
      }
      expect(controller).toContain("this.noteService.create(user.id, body)");

      // The client can't choose the owner.
      expect(classBody(dto, "CreateNoteDto")).not.toContain("userId");
      expect(classBody(dto, "UpdateNoteDto")).not.toContain("userId");
      expect(dto).toContain("title");

      // Every query is limited to the owner's rows; the owner comes from the user.
      expect(service).toContain("Note.query().where('userId', ownerId)");
      expect(service).toContain("{ ...input, userId: ownerId }");
      expect(service).toMatch(/key !== 'userId' && key !== 'id'/);
      expect(service).toContain("throw new NotFoundException('Note not found.')");
      expect(warnings()).toMatch(/limited to their own rows by "userId"/);
    });

    it("writes owner-aware tests for the scoped service and controller", () => {
      makeResource("note", { cwd: tmp });
      const serviceSpec = read("src", "services", "note.service.spec.ts");
      const controllerSpec = read("src", "controllers", "notes.controller.spec.ts");
      expect(serviceSpec).toContain("expect(query.where).toHaveBeenCalledWith('userId', ownerId)");
      expect(serviceSpec).toContain("update never changes the owner or the id");
      expect(controllerSpec).toContain("const user = { id: 1 }");
      expect(controllerSpec).toContain("toHaveBeenCalledWith(user.id, body)");
      for (const spec of [serviceSpec, controllerSpec]) expect(spec).not.toMatch(/\{[A-Za-z]+\}/);
    });

    it("finds an owner column by name when the migration has no foreign key", () => {
      writeFile(
        "src/database/migrations/20260101000003_create_posts_table.ts",
        CREATE_NOTES.replace(/notes/g, "posts").replace(/\.references\("users\.id"\)\.onDelete\("cascade"\)/, ""),
      );
      makeResource("post", { cwd: tmp });
      expect(classBody(read("src", "dtos", "post.dto.ts"), "CreatePostDto")).not.toContain("userId");
      expect(read("src", "services", "post.service.ts")).toContain("where('userId', ownerId)");
    });

    it("takes the owner column from --owner", () => {
      writeFile(
        "src/database/migrations/20260101000003_create_posts_table.ts",
        CREATE_NOTES.replace(/notes/g, "posts").replace(/user_id/g, "author_id").replace(/\.references\("users\.id"\)/, ""),
      );
      makeResource("post", { cwd: tmp, owner: "author_id" });
      expect(classBody(read("src", "dtos", "post.dto.ts"), "CreatePostDto")).not.toContain("authorId");
      expect(read("src", "services", "post.service.ts")).toContain("where('authorId', ownerId)");
    });

    it("fails on an --owner column the model doesn't have, writing nothing", () => {
      expect(() => makeResource("note", { cwd: tmp, owner: "author_id" })).toThrow(/no writable column named "author_id"/);
      expect(exists("src", "controllers", "notes.controller.ts")).toBe(false);
    });

    it("--no-owner only requires a signed-in user", () => {
      makeResource("note", { cwd: tmp, owner: false });
      expect(read("src", "controllers", "notes.controller.ts")).toContain("@Authorized()");
      expect(read("src", "controllers", "notes.controller.ts")).not.toContain("@AuthUser");
      expect(read("src", "dtos", "note.dto.ts")).toContain("userId");
    });

    it("--public generates public routes without a warning", () => {
      makeResource("note", { cwd: tmp, public: true });
      expect(read("src", "controllers", "notes.controller.ts")).not.toMatch(/^@Authorized/m);
      expect(warnings()).not.toMatch(/is PUBLIC/);
    });

    it("runs from the command line with --public", async () => {
      expect(await runCli(["make:resource", "note", "--public"], { cwd: tmp })).toBe(0);
      expect(read("src", "controllers", "notes.controller.ts")).not.toMatch(/^@Authorized/m);
    });
  });
});

describe("make:resource registers its controller in src/app.ts", () => {
  const app = (body: string, imports = "") =>
    writeFile("src/app.ts", `import { Megh } from '@meghjs/core';\n${imports}\nconst app = Megh.createApplication();\n\n${body}\n\nexport default app;\n`);
  const make = () => makeResource("user", { cwd: tmp, notest: true, force: true });
  const HOME = "import { HomeController } from './controllers/home.controller';\n";
  const hinted = () => vi.mocked(console.log).mock.calls.some(([line]) => String(line).includes("Register it in your app"));

  beforeEach(usersMigration);

  it("adds the import and the list entry, once", () => {
    app("app.useControllers([HomeController]);", HOME);
    make();
    make();
    const source = read("src/app.ts");
    expect(source).toContain("app.useControllers([HomeController, UsersController]);");
    expect(source.match(/import \{ UsersController \} from '\.\/controllers\/users\.controller';/g)).toHaveLength(1);
    expect(hinted()).toBe(false);
  });

  it("leaves an app that scans for controllers alone", () => {
    app("app.useControllers({ auto: true });");
    const before = read("src/app.ts");
    make();
    expect(read("src/app.ts")).toBe(before);
    expect(hinted()).toBe(false);
  });

  it("prints the line when there is no list, or the name is another controller's", () => {
    app("app.mapGet('/', () => 'hi');");
    make();
    expect(read("src/app.ts")).not.toContain("UsersController");
    expect(hinted()).toBe(true);

    vi.mocked(console.log).mockClear();
    app("app.useControllers([UsersController]);", "import { UsersController } from './controllers/admin/users.controller';\n");
    const before = read("src/app.ts");
    make();
    expect(read("src/app.ts")).toBe(before);
    expect(hinted()).toBe(true);
  });
});
