import { AppService } from '@meghjs/core';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60_000;

/**
 * Locks an email + IP pair out for a minute after five failed logins, so a
 * password can't be guessed by brute force. In memory: one process only.
 */
@AppService
export class LoginThrottle {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  /** Seconds until `key` may try again, or 0 when it may now. */
  lockedFor(key: string): number {
    const hit = this.hits.get(key);
    if (!hit || hit.resetAt <= Date.now()) return 0;
    return hit.count >= MAX_ATTEMPTS ? Math.ceil((hit.resetAt - Date.now()) / 1000) : 0;
  }

  fail(key: string) {
    const now = Date.now();
    const hit = this.hits.get(key);
    if (!hit || hit.resetAt <= now) this.hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    else hit.count++;
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}
