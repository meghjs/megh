import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../src/program";

let tmp: string;
const read = (name: string) => fs.readFileSync(path.join(tmp, "src", "models", `${name}.model.ts`), "utf8").replace(/\r\n/g, "\n");
const make = (name: string, fields: string, ...more: string[]) =>
  runCli(["make:model", name, "--fields", fields, "-y", ...more], { cwd: tmp });

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-relations-"));
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "x", dependencies: { "@meghjs/orm": "^0.10.0" } }));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("make:model --fields with foreign keys (#259)", () => {
  it("adds @BelongsTo to the model and @HasMany to its parent", async () => {
    expect(await make("Product", "name:string")).toBe(0);
    expect(await make("Review", "rating:integer,product_id:cascade")).toBe(0);
    const review = read("review");
    expect(review).toContain("  @BelongsTo(() => Product)\n  product!: BelongsTo<Product>;");
    expect(review).toMatch(/import \{ Product \} from ["']\.\/product\.model["'];/);
    expect(review).toMatch(/import \{[^}]*\bBelongsTo\b[^}]*\} from ["']@meghjs\/orm["'];/);
    const product = read("product");
    expect(product).toContain("  @HasMany(() => Review)\n  reviews!: HasMany<Review>;");
    expect(product).toMatch(/import \{ Review \} from ["']\.\/review\.model["'];/);
  });

  it("names the key when it isn't the default, and keeps two keys to one table apart", async () => {
    await make("User", "name:string");
    await make("Post", "title,author_id:foreign(users),editor_id?:foreign(users)");
    const post = read("post");
    expect(post).toContain("  @BelongsTo(() => User)\n  author!: BelongsTo<User>;");
    expect(post).toContain("  @BelongsTo(() => User)\n  editor?: BelongsTo<User>;");
    const user = read("user");
    expect(user).toContain('  @HasMany(() => Post, { foreignKey: "author_id" })\n  posts!: HasMany<Post>;');
    expect(user).toContain('  @HasMany(() => Post, { foreignKey: "editor_id" })\n  editorPosts!: HasMany<Post>;');
  });

  it("relates a table to itself", async () => {
    await make("Category", "name:string,parent_id?:foreign(categories)");
    const category = read("category");
    expect(category).toContain("  @BelongsTo(() => Category)\n  parent?: BelongsTo<Category>;");
    expect(category).toContain('  @HasMany(() => Category, { foreignKey: "parent_id" })\n  children!: HasMany<Category>;');
    expect(category).not.toMatch(/import \{ Category \}/);
  });

  it("says what to add when the parent has no model", async () => {
    await make("Visit", "clinic_id:foreign(clinics)", "--no-deps");
    expect(read("visit")).not.toContain("BelongsTo");
    expect(vi.mocked(console.log).mock.calls.join("\n")).toContain('Visit.clinic_id points to "clinics", which has no model');
  });
});
