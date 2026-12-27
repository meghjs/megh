/**
 * Since 0.10 the ORM is its own package, `@meghjs/orm`. Generators write one
 * `import { … } from "@meghjs/core"` list; `splitOrmImports` moves the ORM's
 * names out of it into an `@meghjs/orm` import. `megh upgrade` (v0.10.0)
 * uses the same function on an app's files.
 */
import path from "path";
import { log } from "./log";
import { installedVersion, readJson } from "./project";

/** Runtime exports of `@meghjs/orm` (0.10). */
const ORM_VALUES = [
  "AutoIncrement", "BelongsTo", "BelongsToMany", "Blueprint", "Column", "ColumnDefinition",
  "CreatedAt", "DB", "DatabaseConfigError", "DeletedAt", "ENTRY_SEEDER", "Factory",
  "ForeignKeyDefinition", "HasMany", "HasManyThrough", "HasOne", "HasOneThrough", "HasRelation",
  "Identity", "MigrationError", "Migrations", "Model", "ModelQuery", "MorphMany", "MorphOne",
  "MorphTo", "ORM_CONNECTION", "PivotRelation", "PrimaryKey", "Schema", "SchemaError", "SeedError",
  "Seeders", "Table", "TableQuery", "UpdatedAt", "WhereClauses", "WhereGroup", "belongsTo",
  "belongsToMany", "createDatabase", "createMessagingTables", "defineFactory", "defineMigration",
  "defineSeeder", "dropMessagingTables", "getFaker", "getColumnNaming", "getModelMetadata", "getNamingStrategy",
  "hasMany", "hasManyThrough", "hasOne", "hasOneThrough", "modelSchema", "morphMany", "morphOne",
  "morphTo", "morphTypeOf", "ormPlugin", "readMigrationFolder", "readSeederFolder",
  "resolveDatabaseOptions", "seederName", "setColumnNaming", "setNamingStrategy", "useFaker",
];

/** Type-only exports of `@meghjs/orm` (0.10). */
const ORM_TYPES = [
  "Aggregated", "BelongsToManyDecoratorOptions", "BelongsToManyKeys", "BelongsToManyOptions",
  "BelongsToOptions", "Cast", "ColumnKeys", "ColumnMetadata", "ColumnNaming", "ColumnOptions", "ColumnType",
  "Columns", "ComparisonOperator", "Counted", "CreateInput", "CursorPageRequest", "CursorPaginated",
  "CustomCast", "DatabaseOf", "DatabaseOptions", "Dialect", "EagerConstraints", "EagerShape",
  "Existence", "FactoryAttributes", "FactoryContext", "HasOptions", "HasRelationKeys",
  "JoinOperator", "Migration", "MigrationStatus", "MigrationsOptions", "ModelAt", "ModelClass",
  "ModelEvent", "ModelMetadata", "MorphOptions", "NamingStrategy", "Operator", "PivotOf",
  "PoolOptions", "PrimaryKeyValue", "ReferentialAction", "RelatedRef", "RelationConstraint",
  "RelationKeys", "RelationPaths", "ResolvedDatabaseOptions", "Row", "SchemaDialect",
  "SchemaMigration", "Scope", "SeedContext", "Seeder", "SeedersOptions", "SimplePaginated",
  "SubQuery", "TableOf", "ThroughOptions", "TimestampKeys", "UpdateInput",
];

export const ORM_EXPORTS: ReadonlySet<string> = new Set([...ORM_VALUES, ...ORM_TYPES]);

/** `type Row` and `Row as R` are both the ORM's `Row`. */
const importedName = (spec: string) => spec.replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();

const IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*(["'])(@meghjs\/core|@meghjs\/orm)\3\s*;?/g;

/**
 * Move the ORM's names from `@meghjs/core` imports to an `@meghjs/orm`
 * import, merging with one the file already has. Returns the source
 * unchanged when there is nothing to move.
 */
export function splitOrmImports(source: string): string {
  type Found = { start: number; end: number; typeOnly: boolean; specs: string[]; quote: string; from: string };
  const found: Found[] = [];
  for (const m of source.matchAll(IMPORT)) {
    found.push({
      start: m.index!,
      end: m.index! + m[0].length,
      typeOnly: Boolean(m[1]),
      specs: m[2].split(",").map((s) => s.trim()).filter(Boolean),
      quote: m[3],
      from: m[4],
    });
  }
  const moved = found
    .filter((f) => f.from === "@meghjs/core")
    .flatMap((f) => f.specs.filter((s) => ORM_EXPORTS.has(importedName(s))).map((s) => (f.typeOnly ? `type ${s.replace(/^type\s+/, "")}` : s)));
  if (moved.length === 0) return source;

  const existing = found.find((f) => f.from === "@meghjs/orm" && !f.typeOnly);
  const quote = found.find((f) => f.from === "@meghjs/core")!.quote;
  const statement = (specs: string[], from: string, q: string, typeOnly = false) =>
    `import ${typeOnly ? "type " : ""}{ ${specs.join(", ")} } from ${q}${from}${q};`;

  const ormSpecs = [...(existing?.specs ?? [])];
  for (const spec of moved) {
    if (!ormSpecs.some((s) => importedName(s) === importedName(spec) && s.replace(/^type\s+/, "") === spec.replace(/^type\s+/, ""))) {
      ormSpecs.push(spec);
    }
  }
  const ormStatement = statement(ormSpecs, "@meghjs/orm", existing?.quote ?? quote);

  // Rewrite from the end so earlier offsets stay valid.
  let out = source;
  let placed = Boolean(existing);
  const edits = found
    .filter((f) => f.from === "@meghjs/core" || f === existing)
    .sort((a, b) => b.start - a.start);
  const firstCore = found.find((f) => f.from === "@meghjs/core" && f.specs.some((s) => ORM_EXPORTS.has(importedName(s))))!;
  for (const f of edits) {
    let replacement: string;
    if (f === existing) {
      replacement = ormStatement;
    } else {
      const kept = f.specs.filter((s) => !ORM_EXPORTS.has(importedName(s)));
      if (kept.length === f.specs.length) continue;
      replacement = kept.length ? statement(kept, "@meghjs/core", f.quote, f.typeOnly) : "";
      if (f === firstCore && !placed) {
        replacement = replacement ? `${replacement}\n${ormStatement}` : ormStatement;
        placed = true;
      }
    }
    // Drop the line break after a statement that went away entirely.
    let end = f.end;
    if (!replacement && out[end] === "\r") end++;
    if (!replacement && out[end] === "\n") end++;
    out = out.slice(0, f.start) + replacement + out.slice(end);
  }
  return out;
}

/**
 * Whether the project takes the ORM from `@meghjs/orm`: true unless it is
 * on a `@meghjs/core` older than 0.10 (which bundled the ORM) and doesn't
 * depend on `@meghjs/orm`. A project with neither installed counts as new.
 */
export function usesOrmPackage(projectRoot: string): boolean {
  let pkg: Record<string, any> = {};
  try {
    pkg = readJson(path.join(projectRoot, "package.json"));
  } catch {
    // No package.json: a new or unusual project.
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps["@meghjs/orm"]) return true;
  const version = installedVersion("@meghjs/core", projectRoot) ?? String(deps["@meghjs/core"] ?? "").replace(/^[^\d]*/, "");
  const m = /^(\d+)\.(\d+)/.exec(version);
  if (!m) return true;
  return Number(m[1]) > 0 || Number(m[2]) >= 10;
}

/** `splitOrmImports` for projects on `@meghjs/orm`; older projects keep core imports. */
export function adaptOrmImports(source: string, projectRoot?: string): string {
  return !projectRoot || usesOrmPackage(projectRoot) ? splitOrmImports(source) : source;
}


let warnedMissing = false;

/** Once per run: say to install `@meghjs/orm` when generated code imports it and the project doesn't depend on it. */
export function hintMissingOrmPackage(output: string, projectRoot?: string): void {
  if (warnedMissing || !projectRoot || !/from\s*["']@meghjs\/orm["']/.test(output)) return;
  let pkg: Record<string, any>;
  try {
    pkg = readJson(path.join(projectRoot, "package.json"));
  } catch {
    return;
  }
  if (pkg.dependencies?.["@meghjs/orm"] || pkg.devDependencies?.["@meghjs/orm"]) return;
  warnedMissing = true;
  // Same wording as the other generators' hints ("Install: npm install <pkg>").
  log.warn("Install: npm install @meghjs/orm");
}
