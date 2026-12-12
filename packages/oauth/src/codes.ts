/**
 * One-time codes for single-page apps: after the OAuth callback, the server
 * hands the browser app a short-lived code instead of a token, and the app
 * trades it for its session or JWT with a POST. Tokens never travel in a
 * URL, where they'd end up in history, logs and Referer headers.
 */
import { createHash } from "crypto";

/**
 * Where codes are kept. Keys are SHA-256 hashes of the codes, never the
 * codes themselves. `take` must read and delete in one step, so a code
 * works once even when two requests race.
 */
export interface OAuthCodeStore {
  set(key: string, value: string, ttlMs: number): Promise<void>;
  /** The value, deleted in the same step; `null` if missing or expired. */
  take(key: string): Promise<string | null>;
}

/**
 * Codes in this process's memory: the default. With several app instances
 * behind a load balancer, use a shared store such as {@link RedisCodeStore}.
 */
export class MemoryCodeStore implements OAuthCodeStore {
  private readonly entries = new Map<
    string,
    { value: string; expires: number }
  >();

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    const now = Date.now();
    // Drop expired codes now and then, so abandoned ones don't pile up.
    if (this.entries.size >= 1000) {
      for (const [k, entry] of this.entries) {
        if (entry.expires <= now) this.entries.delete(k);
      }
    }
    this.entries.set(key, { value, expires: now + ttlMs });
  }

  async take(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    this.entries.delete(key);
    if (!entry || entry.expires <= Date.now()) return null;
    return entry.value;
  }
}

/** The node-redis (v4+) client methods {@link RedisCodeStore} uses. */
export interface RedisCodeClient {
  set(key: string, value: string, options: { PX: number }): Promise<unknown>;
  /** Redis GETDEL (Redis 6.2+). */
  getDel(key: string): Promise<string | null>;
}

/**
 * Codes in Redis, shared by every app instance. Needs Redis 6.2+ (GETDEL).
 *
 * ```ts
 * import { createClient } from "@redis/client";
 * const redis = await createClient({ url: process.env.REDIS_URL }).connect();
 * app.useOAuth({ providers, codeStore: new RedisCodeStore(redis) });
 * ```
 */
export class RedisCodeStore implements OAuthCodeStore {
  constructor(
    private readonly client: RedisCodeClient,
    private readonly prefix = "megh:oauth:code:",
  ) {}

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    await this.client.set(this.prefix + key, value, { PX: Math.ceil(ttlMs) });
  }

  take(key: string): Promise<string | null> {
    return this.client.getDel(this.prefix + key);
  }
}

/** The store key for a code. */
export function codeKey(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}
