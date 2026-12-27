/**
 * Development only: notice a query that runs over and over in one request,
 * the usual sign of loading relations in a loop (N+1).
 *
 * The ORM never loads a relation by itself, so an N+1 is always a query in
 * the app's own loop. What repeats is the SQL: the same statement with other
 * parameters.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { LogEvent } from "kysely";
import { createContextKey, requestContext } from "./core";

/** Runs of one statement in one request before it is reported. */
export const REPEATED_QUERY_LIMIT = 10;

const COUNTS = createContextKey<Map<string, number>>("megh:orm:queries");
const MAX_SQL = 300;
// Stack traces use either slash on Windows.
const slashes = (file: string) => file.replace(/\\/g, "/");
const OWN_FOLDER = `${slashes(__dirname)}/`;

const paging = new AsyncLocalStorage<true>();

/** Run `fn` without counting its queries: `chunk()` repeats one on purpose. */
export function withoutCounting<T>(fn: () => Promise<T>): Promise<T> {
  return paging.run(true, fn);
}

/** The app's own line in a stack trace: not a package, Node or this package. */
export function callSite(stack: string | undefined): string | undefined {
  for (const line of (stack ?? "").split("\n").slice(1)) {
    const frame = slashes(line.trim());
    if (!frame.startsWith("at ") || frame.includes("(<anonymous>)")) continue;
    if (/node:|\/node_modules\//.test(frame)) continue;
    if (frame.includes(OWN_FOLDER)) continue;
    return frame.slice(3).replace(/^async /, "");
  }
  return undefined;
}

/** A stack long enough to get past Kysely's frames to the app's. */
function longStack(): string | undefined {
  const { stackTraceLimit } = Error;
  Error.stackTraceLimit = 50;
  try {
    return new Error().stack;
  } finally {
    Error.stackTraceLimit = stackTraceLimit;
  }
}

/**
 * A Kysely `log` function that warns once per statement, when it has run
 * `limit` times in one request.
 */
export function repeatedQueryLog(
  warn: (message: string) => void,
  limit = REPEATED_QUERY_LIMIT,
): (event: LogEvent) => void {
  const reported = new Set<string>();
  return (event) => {
    if (event.level !== "query" || !requestContext.active) return;
    if (paging.getStore()) return;
    const { sql } = event.query;
    if (!/^\s*select\b/i.test(sql) || reported.has(sql)) return;

    let counts = requestContext.get(COUNTS);
    if (!counts) requestContext.set(COUNTS, (counts = new Map()));
    const count = (counts.get(sql) ?? 0) + 1;
    counts.set(sql, count);
    if (count < limit) return;

    reported.add(sql);
    const where = callSite(longStack());
    const text = sql.length > MAX_SQL ? `${sql.slice(0, MAX_SQL)}…` : sql;
    warn(
      `[Megh ORM] The same query ran ${count} times in one request${where ? `, last from ${where}` : ""}: ${text}\n` +
        "If it runs in a loop, load the rows at once: with('relation') on the first query, or whereIn(). " +
        "This warning shows in development only; useMeghORM({ warnRepeatedQueries: false }) turns it off.",
    );
  };
}
