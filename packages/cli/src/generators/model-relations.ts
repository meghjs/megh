import fs from "fs";
import path from "path";
import { databasePaths } from "../commands/migrate";
import { projectLayout } from "../utils/entry";
import { log } from "../utils/log";
import { camelCase, pascalCase, snakeCase } from "../utils/names";
import { importPath } from "./make";
import { readMigrationSchema } from "./migration-schema";
import { patchModel } from "./patch-model";

type ModelFile = { file: string; className: string };

/** The project's decorated ORM models by table. A table with two models is left out. */
function modelsByTable(projectRoot: string): Map<string, ModelFile> {
  const models = new Map<string, ModelFile>();
  const twice = new Set<string>();
  const { srcDir } = projectLayout(projectRoot);
  if (!fs.existsSync(srcDir)) return models;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".model.ts")) continue;
    const file = path.join((entry as any).parentPath ?? (entry as any).path, entry.name);
    const source = fs.readFileSync(file, "utf8");
    for (const m of source.matchAll(/@Table\s*\(\s*["'`]([^"'`]+)["'`][^)]*\)[\s\S]*?\bclass\s+(\w+)/g)) {
      if (models.has(m[1])) twice.add(m[1]);
      models.set(m[1], { file, className: m[2] });
    }
  }
  for (const table of twice) models.delete(table);
  return models;
}

const member = (name: string) => new RegExp(`^\\s*(?:readonly\\s+)?${name}\\s*[!?]?\\s*[:=(]`, "m");

/**
 * Give newly generated models a relation for each foreign key: `@BelongsTo`
 * on the model, `@HasMany` on the one it points to. A key that can't be
 * turned into one is printed with what to add.
 */
export function addRelations(projectRoot: string, created: string[]): void {
  if (!created.length) return;
  const schema = readMigrationSchema(databasePaths(projectRoot).migrations);
  const models = modelsByTable(projectRoot);
  const isNew = new Set(created.map((f) => path.resolve(f)));

  for (const [table, child] of models) {
    if (!isNew.has(path.resolve(child.file))) continue;
    const keys = (schema.get(table)?.columns ?? []).filter((c) => c.references);
    for (const column of keys) {
      const target = column.references!.table;
      const parent = models.get(target);
      const base = column.name.match(/^(.+)_id$/)?.[1];
      if (!parent || !base) {
        log.info(
          `  ${child.className}.${column.name} points to "${target}"` +
            (parent
              ? `. Add @BelongsTo(() => ${parent.className}, { foreignKey: "${column.name}" }) to ${child.className}.`
              : `, which has no model. Create it, then add @BelongsTo(() => ${pascalCase(base ?? target)}) to ${child.className}.`),
        );
        continue;
      }

      const self = parent.file === child.file;
      const field = camelCase(base);
      patchModel(projectRoot, child.file, {
        core: ["BelongsTo"],
        imports: self ? [] : [`import { ${parent.className} } from "${importPath(child.file, parent.file)}";`],
        members: [
          {
            has: member(field),
            code: `  @BelongsTo(() => ${parent.className})\n  ${field}${column.notNull ? "!" : "?"}: BelongsTo<${parent.className}>;`,
          },
        ],
      });

      // `posts`, or `editorPosts` for a second key to the same table.
      const byDefault = snakeCase(parent.className) === base;
      const first = keys.find((k) => k.references!.table === target) === column;
      const plural = camelCase(table);
      const list = self ? (first ? "children" : `${field}Children`) : first ? plural : `${field}${pascalCase(table)}`;
      patchModel(projectRoot, parent.file, {
        core: ["HasMany"],
        imports: self ? [] : [`import { ${child.className} } from "${importPath(parent.file, child.file)}";`],
        members: [
          {
            has: member(list),
            code:
              `  @HasMany(() => ${child.className}${byDefault ? "" : `, { foreignKey: "${column.name}" }`})\n` +
              `  ${list}!: HasMany<${child.className}>;`,
          },
        ],
      });
    }
  }
}
