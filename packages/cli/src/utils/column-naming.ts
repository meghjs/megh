/**
 * Property names for database columns. Since 0.11 the ORM maps `createdAt` to
 * `created_at` by default (`columnNaming: "snake_case"`), so generators write
 * camelCase properties. A project that turned that off, or whose ORM is older,
 * keeps properties named like their columns.
 */
import fs from "fs";
import path from "path";
import { projectLayout } from "./entry";
import { installedVersion, readPackageJson } from "./project";
import { baseVersion, compareVersions, isVersion, versionFromRange } from "./semver";

export type ColumnNaming = "snake_case" | "same";

/** The column a property maps to under `"snake_case"`: the same rule as the ORM's. */
export function columnForProperty(property: string): string {
  return property
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

/**
 * The property to generate for a column. In camelCase it may not map back to
 * the column (`address_2` → `address2`): the field then needs a `name`.
 */
export function propertyForColumn(column: string, camelCase: boolean): string {
  return camelCase ? column.replace(/(?<=[^_])_+([a-z0-9])/gi, (_, c: string) => c.toUpperCase()) : column;
}

const SETTINGS = [
  /\bcolumnNaming["']?\s*:\s*(["'`])(snake_case|same)\1/,
  /\bsetColumnNaming\s*\(\s*(["'`])(snake_case|same)\1/,
  // Before 0.11.
  /\bsetNamingStrategy\s*\(\s*(["'`])(snake_case|preserve)\1/,
];
/** The old option has a common name, so it only counts next to the ORM's settings. */
const OLD_OPTION = /\bnaming["']?\s*:\s*(["'`])(snake_case|preserve)\1/;

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

function settingIn(source: string): ColumnNaming | undefined {
  if (!/columnNaming|ColumnNaming|naming|NamingStrategy/.test(source)) return undefined;
  const code = withoutComments(source);
  const patterns = /useMeghORM|DatabaseOptions/.test(code) ? [...SETTINGS, OLD_OPTION] : SETTINGS;
  for (const pattern of patterns) {
    const value = pattern.exec(code)?.[2];
    if (value) return value === "snake_case" ? "snake_case" : "same";
  }
  return undefined;
}

/**
 * The column naming a project sets: `megh.database.columnNaming` in
 * package.json, else a literal in its code (`useMeghORM({ columnNaming })`, a
 * config class or `setColumnNaming()`). With `compiled`, the built code is read.
 */
export function configuredColumnNaming(root: string, compiled = false): ColumnNaming | undefined {
  const conf = readPackageJson(root).megh?.database?.columnNaming;
  if (conf === "same" || conf === "snake_case") return conf;
  const layout = projectLayout(root, compiled);
  const dir = compiled ? layout.outDir : layout.srcDir;
  if (!fs.existsSync(dir)) return undefined;
  const files = fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.[cm]?[jt]s$/.test(e.name) && !/\.(d|spec|test)\.[cm]?[jt]s$/.test(e.name))
    .map((e) => path.join((e as any).parentPath ?? (e as any).path, e.name))
    .filter((f) => !path.relative(dir, f).split(path.sep).includes("node_modules"))
    .sort();
  for (const file of files) {
    const found = settingIn(fs.readFileSync(file, "utf8"));
    if (found) return found;
  }
  return undefined;
}

/** Whether generated models get camelCase properties in this project. */
export function usesCamelCaseProperties(root: string): boolean {
  const naming = configuredColumnNaming(root);
  if (naming) return naming === "snake_case";
  const pkg = readPackageJson(root);
  const range = pkg.dependencies?.["@meghjs/orm"] ?? pkg.devDependencies?.["@meghjs/orm"];
  const version = installedVersion("@meghjs/orm", root) ?? (typeof range === "string" ? versionFromRange(range) : null);
  // Older versions stored `createdAt` in a column of that name.
  return !version || !isVersion(version) || compareVersions(baseVersion(version), "0.11.0") >= 0;
}
