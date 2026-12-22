import { BadRequestException } from "./core";
import { kysely } from "./engine";

/**
 * Query parts built from what a client sends: a sort column and a search
 * term. Shared by model queries and `DB.table()`.
 */

export interface SortTerm {
  column: string;
  direction: "asc" | "desc";
}

function sortTerms(sort: string): SortTerm[] {
  return sort
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) =>
      part.startsWith("-")
        ? { column: part.slice(1), direction: "desc" }
        : { column: part, direction: "asc" },
    );
}

/**
 * Read a `sort` query value: `price`, `-price` (descending) or
 * `-price,name`. A column outside `allowed` is a 400, so a client can't
 * order by a column it shouldn't know about, or cause a database error.
 */
export function parseSort(
  sort: unknown,
  allowed: readonly string[],
  fallback?: string,
): SortTerm[] {
  if (sort === undefined || sort === null || sort === "") {
    return fallback ? sortTerms(fallback) : [];
  }
  const terms = typeof sort === "string" ? sortTerms(sort) : undefined;
  const columns = terms?.map((t) => t.column) ?? [];
  if (
    !terms ||
    columns.some((c) => !allowed.includes(c)) ||
    new Set(columns).size !== columns.length
  ) {
    throw new BadRequestException(
      `Invalid sort. Sort by: ${allowed.join(", ")} (add "-" in front for descending).`,
    );
  }
  return terms;
}

/** `term` with LIKE's wildcards made literal. `[` is one on SQL Server. */
const escapeLike = (term: string) => term.replace(/[!%_[]/g, "!$&");

/** `column LIKE pattern` where only the wildcards added here are wildcards. */
export function likeTerm(
  column: string,
  term: string,
  where: "contains" | "startsWith",
) {
  const { sql } = kysely();
  const pattern = `${where === "contains" ? "%" : ""}${escapeLike(String(term))}%`;
  // "!" rather than "\": MySQL also reads "\" as an escape in the literal.
  return sql`${sql.ref(column)} like ${pattern} escape '!'`;
}
