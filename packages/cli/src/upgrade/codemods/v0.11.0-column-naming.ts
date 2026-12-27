import { Node, SyntaxKind } from "ts-morph";
import type { ObjectLiteralExpression, SourceFile } from "ts-morph";
import { coreImports, prop, renameCoreImport, stringValue, unwrap } from "../ast";
import type { Codemod, FileContext } from "../codemod";
import { declaredProperties } from "../../generators/resource";

/**
 * 0.11 maps `createdAt` to `created_at` by default. An app that never chose a
 * naming gets `columnNaming: "same"`, so its queries keep using the columns
 * they use today; `naming` becomes `columnNaming`.
 */

const ORM = "@meghjs/orm";
const NEW_VALUE: Record<string, string> = { preserve: "same", snake_case: "snake_case" };

function quoteOf(sf: SourceFile): string {
  return sf.getImportDeclarations()[0]?.getModuleSpecifier().getText()[0] ?? '"';
}

/** Set `columnNaming` in the ORM's settings. */
function setInLiteral(obj: ObjectLiteralExpression, ctx: FileContext): void {
  if (obj.getProperty("columnNaming")) return;
  const sf = obj.getSourceFile();
  const old = obj.getProperty("naming");
  if (old) {
    const value = stringValue(prop(obj, "naming")?.getInitializer());
    const to = value && NEW_VALUE[value];
    if (to) {
      const q = prop(obj, "naming")!.getInitializer()!.getText()[0];
      ctx.replace(old, `columnNaming: ${q}${to}${q}`);
    } else {
      ctx.manual(old, 'Rename `naming` to `columnNaming`. The value "preserve" is now "same".');
    }
    return;
  }
  const q = quoteOf(sf);
  const setting = `columnNaming: ${q}same${q}`;
  const first = obj.getProperties()[0];
  if (!first) {
    ctx.replace(obj, `{ ${setting} }`);
    return;
  }
  // First, so that a spread that sets it still wins.
  const text = sf.getFullText();
  const open = obj.getStart() + 1;
  const gap = text.slice(open, first.getStart());
  const line = /^[ \t]*\r?\n[ \t]*/.exec(gap);
  ctx.edit(open, open, line ? `${line[0].replace(/^[ \t]+(?=\r?\n)/, "")}${setting},` : ` ${setting},${/^\s/.test(gap) ? "" : " "}`);
}

/** The settings objects a value stands for, when this file shows them. */
function literalsOf(node: Node | undefined, sf: SourceFile): ObjectLiteralExpression[] {
  if (!node) return [];
  const value = unwrap(node);
  if (Node.isObjectLiteralExpression(value)) return [value];
  if (!Node.isIdentifier(value)) return [];
  const cls = sf.getClass(value.getText());
  if (cls) return configLiterals(cls);
  const init = sf.getVariableDeclaration(value.getText())?.getInitializer();
  const literal = init && unwrap(init);
  return literal && Node.isObjectLiteralExpression(literal) ? [literal] : [];
}

/** What the `config()` of a config class returns. */
function configLiterals(cls: Node): ObjectLiteralExpression[] {
  if (!Node.isClassDeclaration(cls)) return [];
  const method = cls.getInstanceMethod("config");
  if (!method) return [];
  return method
    .getDescendantsOfKind(SyntaxKind.ReturnStatement)
    .filter((r) => r.getFirstAncestor((a) => Node.isFunctionLikeDeclaration(a)) === method)
    .flatMap((r) => literalsOf(r.getExpression(), cls.getSourceFile()));
}

const isOptionsType = (node: Node | undefined) => node?.getText().replace(/^.*\./, "") === "DatabaseOptions";

const COLUMN_DECORATOR = /^(Column|PrimaryKey|CreatedAt|UpdatedAt|DeletedAt)\b/;
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/** Whether a model has a column whose name depends on the setting. */
function dependsOnNaming(source: string): boolean {
  if (!/@(Column|CreatedAt|UpdatedAt|DeletedAt)\b/.test(source)) return false;
  return declaredProperties(source).some(
    (p) =>
      /[A-Z]/.test(p.name) &&
      p.decorators.some((d) => COLUMN_DECORATOR.test(d)) &&
      !p.decorators.some((d) => /\bname\s*:/.test(d)),
  );
}

/**
 * `version` is the prerelease the default changed in. Apps created on it or
 * later rely on the new default, so they must not get `"same"`.
 */
export const columnNaming = (guide: string): Codemod => ({
  id: "column-naming",
  version: "0.11.0-next.2",
  title: "Column names: naming is columnNaming, and snake_case is the default",
  guide,
  transform(sf, ctx) {
    const literals = new Set<ObjectLiteralExpression>();
    const add = (found: ObjectLiteralExpression[]) => found.forEach((l) => literals.add(l));

    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const callee = call.getExpression();
      if (!Node.isPropertyAccessExpression(callee) || callee.getName() !== "useMeghORM") continue;
      const arg = call.getArguments()[0];
      if (arg) add(literalsOf(arg, sf));
      else {
        const q = quoteOf(sf);
        ctx.edit(callee.getEnd(), call.getEnd(), `({ columnNaming: ${q}same${q} })`);
      }
    }
    // Settings another file passes on: a config class, or a typed constant.
    for (const cls of sf.getClasses()) {
      const base = cls.getExtends();
      if (base?.getExpression().getText() === "MeghConfig" && isOptionsType(base.getTypeArguments()[0])) {
        add(configLiterals(cls));
      }
    }
    for (const decl of sf.getVariableDeclarations()) {
      const init = decl.getInitializer();
      if (isOptionsType(decl.getTypeNode()) || (Node.isSatisfiesExpression(init) && isOptionsType(init.getTypeNode()))) {
        add(literalsOf(init, sf));
      }
    }
    for (const literal of literals) setInLiteral(literal, ctx);

    // setNamingStrategy("preserve") → setColumnNaming("same")
    const imports = coreImports(sf, ORM);
    const local = imports.specifiers.get("setNamingStrategy")?.getAliasNode()?.getText() ?? "setNamingStrategy";
    const calls = sf
      .getDescendantsOfKind(SyntaxKind.CallExpression)
      .filter((c) => c.getExpression().getText().split(".").pop() === local);
    if (imports.specifiers.has("setNamingStrategy") || imports.namespaces.size > 0) {
      const values = calls.map((c) => stringValue(c.getArguments()[0]));
      if (values.every((v) => v !== undefined && NEW_VALUE[v])) {
        if (renameCoreImport(sf, ctx, "setNamingStrategy", "setColumnNaming", ORM)) {
          calls.forEach((c, i) => {
            const arg = c.getArguments()[0];
            const q = arg.getText()[0];
            if (values[i] === "preserve") ctx.replace(arg, `${q}same${q}`);
          });
        }
      } else {
        ctx.manual(calls[0], 'Use setColumnNaming() instead of setNamingStrategy(). The value "preserve" is now "same".');
      }
    }
    for (const [from, to] of [
      ["getNamingStrategy", "getColumnNaming()"],
      ["NamingStrategy", "ColumnNaming"],
    ]) {
      const spec = imports.specifiers.get(from);
      if (spec) ctx.manual(spec, `Use ${to} instead of ${from}. The value "preserve" is now "same".`);
    }
  },
  project({ sources, manual }) {
    const code = [...sources].map(([rel, text]) => ({ rel, text: withoutComments(text) }));
    if (!code.some((f) => dependsOnNaming(f.text))) return;
    // Settings that were snake_case already: the new default is what they use.
    if (code.some((f) => /\b(columnNaming["']?\s*:|setColumnNaming\s*\()\s*["'`]snake_case/.test(f.text))) return;
    const sets = (text: string) => /\b(set)?columnNaming\b/i.test(text);
    const anySets = code.some((f) => sets(f.text));
    const files = code
      .filter((f) => !sets(f.text))
      .filter((f) => /\.(useConnection|useDatabase)\s*\(/.test(f.text) || (!anySets && /\.useMeghORM\s*\(/.test(f.text)))
      .map((f) => f.rel);
    if (files.length) {
      manual(
        `Models with camelCase columns now read snake_case ones (createdAt → created_at). ` +
          `${files.join(", ")} connect${files.length === 1 ? "s" : ""} without setting the column naming: ` +
          'call setColumnNaming("same") from @meghjs/orm before the first query to keep today\'s columns.',
      );
    }
  },
});
