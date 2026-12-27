/**
 * Property names on models, column names in the database.
 *
 * A decorated column's name comes from `@Column({ name })`, else from the
 * column naming: `"snake_case"` (the default) turns `createdAt` into
 * `created_at`, `"same"` uses the property name. Models without column
 * decorators always use their property names.
 *
 * The rest of the ORM works in property names and converts at the edges:
 * values on their way into SQL, rows on their way out, and column names in
 * queries.
 */
import { warnDeprecated } from "./core";
import { getModelMetadata } from "./decorators";
import { snakeCase } from "./relations";

/** How a property without an explicit column name maps to its column. */
export type ColumnNaming = "snake_case" | "same";

/** @deprecated Use {@link ColumnNaming}: `"preserve"` is now `"same"`. Removed in 1.0. */
export type NamingStrategy = "preserve" | "snake_case";

let columnNaming: ColumnNaming = "snake_case";

/**
 * How decorated properties without an explicit `name` map to columns.
 * `app.useMeghORM({ columnNaming })` sets it. Call it directly in scripts,
 * tests and apps that bring their own connection.
 */
export function setColumnNaming(value: ColumnNaming): void {
  if (value !== "same" && value !== "snake_case") {
    throw new Error(
      `[Megh ORM] Unknown column naming "${value}". Use "snake_case" or "same".`,
    );
  }
  columnNaming = value;
}

/** The column naming in use. */
export function getColumnNaming(): ColumnNaming {
  return columnNaming;
}

/** `value` of the old `naming` setting as a column naming. @internal */
export function fromNamingStrategy(value: NamingStrategy): ColumnNaming {
  return value === "preserve" ? "same" : value;
}

/** @deprecated Use {@link setColumnNaming}: `"preserve"` is now `"same"`. Removed in 1.0. */
export function setNamingStrategy(value: NamingStrategy): void {
  warnDeprecated("setNamingStrategy()", "setColumnNaming()");
  setColumnNaming(fromNamingStrategy(value));
}

/** @deprecated Use {@link getColumnNaming}: `"preserve"` is now `"same"`. Removed in 1.0. */
export function getNamingStrategy(): NamingStrategy {
  warnDeprecated("getNamingStrategy()", "getColumnNaming()");
  return columnNaming === "same" ? "preserve" : columnNaming;
}

interface NameMap {
  toColumn: Map<string, string>;
  toProperty: Map<string, string>;
}

const EMPTY: NameMap = { toColumn: new Map(), toProperty: new Map() };
const cache = new WeakMap<Function, { naming: ColumnNaming; map: NameMap }>();

/** The property ↔ column pairs that differ, for one model class. */
function nameMap(cls: Function): NameMap {
  const cached = cache.get(cls);
  if (cached && cached.naming === columnNaming) return cached.map;

  const columns = getModelMetadata(cls)?.columns;
  let map = EMPTY;
  if (columns && columns.size > 0) {
    map = { toColumn: new Map(), toProperty: new Map() };
    for (const column of columns.values()) {
      const name =
        column.name ??
        (columnNaming === "snake_case"
          ? snakeCase(column.property)
          : column.property);
      if (name === column.property) continue;
      map.toColumn.set(column.property, name);
      map.toProperty.set(name, column.property);
    }
  }
  cache.set(cls, { naming: columnNaming, map });
  return map;
}

/**
 * The column for a property of `cls`. Anything else (a column name already,
 * a qualified `table.column`) is returned as is, so relation keys may be
 * given either way.
 */
export function columnName(cls: Function, name: string): string {
  return nameMap(cls).toColumn.get(name) ?? name;
}

/** The property for a column of `cls`; names that aren't mapped are returned as is. */
export function propertyName(cls: Function, name: string): string {
  return nameMap(cls).toProperty.get(name) ?? name;
}

/** `values` keyed by column instead of property. */
export function toColumns(
  cls: Function,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const { toColumn } = nameMap(cls);
  if (toColumn.size === 0) return values;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    out[toColumn.get(key) ?? key] = value;
  }
  return out;
}

/** A database row keyed by property instead of column. */
export function toProperties(
  cls: Function,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const { toProperty } = nameMap(cls);
  if (toProperty.size === 0) return row;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[toProperty.get(key) ?? key] = value;
  }
  return out;
}
