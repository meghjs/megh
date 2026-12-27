import fs from "fs";
import os from "os";
import path from "path";
import { ts } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../src/program";
import { matchQuotes, withQuotes } from "../src/utils/quotes";

const STUBS_DIR = path.join(__dirname, "..", "stubs");

/** How generated code looks: single quotes, and controllers named like their route. */

let tmp: string;
const at = (rel: string) => path.join(tmp, ...rel.split("/"));
const read = (rel: string) => fs.readFileSync(at(rel), "utf8");
const exists = (rel: string) => fs.existsSync(at(rel));
function write(rel: string, content: string) {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), content);
}
const run = async (...args: string[]) => expect(await runCli([...args], { cwd: tmp })).toBe(0);

const APP = `import { Megh } from '@meghjs/core';

const app = Megh.createApplication();
app.useMeghORM();
app.useControllers([]);

export default app;
`;

/** String literals in double quotes that don't contain a single quote. */
function doubleQuoted(source: string): string[] {
  const sf = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node)) {
      const text = node.getText(sf);
      if (text[0] === '"' && !text.includes("'")) found.push(text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function filesIn(dir: string, pattern: RegExp): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && pattern.test(e.name))
    .map((e) => path.join((e as any).parentPath ?? (e as any).path, e.name));
}

let logs: string[];
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-style-"));
  write("package.json", JSON.stringify({ name: "x" }));
  write("src/app.ts", APP);
  logs = [];
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((t) => void logs.push(String(t)));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("withQuotes", () => {
  it.each([
    ['const a = "x";', "const a = 'x';"],
    [`const a = "Can't";`, `const a = "Can't";`],
    ['const a = "say \\"hi\\"";', `const a = 'say "hi"';`],
    ['const a = "a\\\\b\\n";', "const a = 'a\\\\b\\n';"],
    ['// say "hi"\nf("x");', "// say \"hi\"\nf('x');"],
    ['/* "a" */ f("x");', "/* \"a\" */ f('x');"],
    ['const t = `"a" ${f("b", { c: `"d" ${"e"}` })} "f"`; g("h");', "const t = `\"a\" ${f('b', { c: `\"d\" ${'e'}` })} \"f\"`; g('h');"],
    ['s.replace(/["/\\/]/g, "x");', "s.replace(/[\"/\\/]/g, 'x');"],
    ['const n = a / b; f("x / y");', "const n = a / b; f('x / y');"],
    ['return /"/.test("a");', "return /\"/.test('a');"],
  ])("%s", (input, expected) => {
    expect(withQuotes(input, "'")).toBe(expected);
    expect(withQuotes(expected, "'")).toBe(expected);
  });

  it("follows the quotes of the file the code goes into", () => {
    expect(matchQuotes("f('x')", 'import { a } from "b";')).toBe('f("x")');
    expect(matchQuotes('f("x")', "import { a } from 'b';")).toBe("f('x')");
  });
});

describe("single quotes", () => {
  it("in every TypeScript stub", () => {
    // Views and frontend pages are HTML and JSX, whose attributes take double quotes.
    const stubs = filesIn(STUBS_DIR, /\.stub$/).filter(
      (f) => /^import |^export /m.test(fs.readFileSync(f, "utf8")) && !/[\\/](views|frontend|inertia[\\/](page|home\.(react|vue|svelte)|app|root))/.test(f),
    );
    expect(stubs.length).toBeGreaterThan(40);
    const bad = stubs.filter((f) =>
      fs
        .readFileSync(f, "utf8")
        .split("\n")
        .some((l) => /"/.test(l.replace(/"[^"]*'[^"]*"/g, "")) && !/^\s*(\/\*|\*|\/\/)/.test(l) && !/'[^']*"[^']*"[^']*'/.test(l)),
    );
    expect(bad.map((f) => path.basename(f))).toEqual([]);
  });

  it("in everything the generators write", async () => {
    process.env.MEGH_SKIP_INSTALL = "1";
    try {
      await run("scaffold:auth", "--strategy", "both", "--roles", "multiple", "--permissions", "--social", "google", "-y");
      await run("make:resource", "Ticket", "--fields", "title,body,address_2:string,status:in(open|closed),user_id:cascade", "--factory", "-y");
      await run("make:feature", "billing");
      for (const kind of [
        "controller", "service", "middleware", "config", "dto", "mail", "notification", "gate", "policy",
        "event", "listener", "queue", "worker", "task", "agent", "class", "seeder",
      ]) {
        await run(`make:${kind}`, "sample", "-y");
      }
      await run("make:seeder", "database", "-y");
      await run("make:migration", "add_note_to_tickets_table");
      await run("make:migration", "create_things_table");
      await run("make:migration", "do_something");
      await run("messaging:table");
    } finally {
      delete process.env.MEGH_SKIP_INSTALL;
    }
    const files = filesIn(path.join(tmp, "src"), /\.ts$/);
    expect(files.length).toBeGreaterThan(50);
    const bad = files.flatMap((f) => doubleQuoted(fs.readFileSync(f, "utf8")).map((s) => `${path.relative(tmp, f)}: ${s}`));
    expect(bad).toEqual([]);
  });

  it("leaves a double-quoted model as it is when adding to it", async () => {
    await run("make:model", "Author", "--fields", "name", "-y");
    const file = "src/models/author.model.ts";
    write(file, withQuotes(read(file), '"'));
    await run("make:model", "Book", "--fields", "title,author_id:cascade", "-y");
    const author = read(file);
    expect(author).toContain('import { Book } from "./book.model";');
    expect(author).not.toContain("'");
  });
});

describe("controller names", () => {
  it.each([
    ["product", "products", "ProductsController"],
    ["products", "products", "ProductsController"],
    ["ProductController", "products", "ProductsController"],
    ["OrderItem", "order-items", "OrderItemsController"],
    ["category", "categories", "CategoriesController"],
    ["person", "people", "PeopleController"],
  ])("make:controller %s", async (name, file, className) => {
    await run("make:controller", name);
    const source = read(`src/controllers/${file}.controller.ts`);
    expect(source).toContain(`export class ${className} {`);
    expect(source).toContain(`@Controller('/${file}')`);
    expect(exists(`src/controllers/${file}.controller.spec.ts`)).toBe(true);
  });

  it("make:resource keeps the model and service singular", async () => {
    await run("make:resource", "Product", "--fields", "name", "-y");
    for (const f of ["models/product.model", "services/product.service", "dtos/product.dto", "controllers/products.controller"]) {
      expect(exists(`src/${f}.ts`)).toBe(true);
    }
    const source = read("src/controllers/products.controller.ts");
    expect(source).toContain("export class ProductsController {");
    expect(source).toContain("constructor(private readonly productService: ProductService)");
    expect(read("src/app.ts")).toContain("app.useControllers([ProductsController]);");
  });

  it("make:feature names the controller like the feature, whose route it serves", async () => {
    await run("make:feature", "billing");
    expect(read("src/features/billing/billing.controller.ts")).toContain("class BillingController");
  });

  it("keeps a singular controller from before 0.11, instead of adding a second one", async () => {
    await run("make:resource", "Product", "--fields", "name", "-y");
    const old = read("src/controllers/products.controller.ts").replace(/ProductsController/g, "ProductController");
    fs.rmSync(at("src/controllers/products.controller.ts"));
    fs.rmSync(at("src/controllers/products.controller.spec.ts"));
    write("src/controllers/product.controller.ts", old);
    write("src/app.ts", APP.replace("[]", "[ProductController]").replace("\n\n", "\nimport { ProductController } from './controllers/product.controller';\n\n"));

    expect(await runCli(["make:controller", "product"], { cwd: tmp })).toBe(1);
    expect(logs.join("\n")).toMatch(/product\.controller\.ts already exists/);
    await run("make:resource", "Product", "--force", "-y");
    expect(exists("src/controllers/products.controller.ts")).toBe(false);
    expect(read("src/controllers/product.controller.ts")).toContain("export class ProductController {");
    expect(read("src/app.ts")).not.toContain("ProductsController");
  });

  it("make:test finds the controller by either name", async () => {
    await run("make:controller", "product", "--notest");
    const spec = "src/controllers/products.controller.spec.ts";
    for (const name of ["product", "products", "ProductController", "ProductsController", "product.controller"]) {
      await run("make:test", name);
      expect(exists(spec), name).toBe(true);
      fs.rmSync(at(spec));
    }
  });
});
