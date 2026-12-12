/**
 * The cryptography behind a sign-in: random values, PKCE, and the sealed
 * cookie that carries a sign-in's state between the redirect and the
 * callback.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "crypto";

/** A random, URL-safe value: 32 bytes (256 bits) by default. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** The PKCE `S256` challenge for a verifier (RFC 7636). */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/** Compare two strings in constant time. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const VERSION = "v1";
const keys = new Map<string, Buffer>();

/** An AES-256 key of its own for the state cookie, derived from the secret. */
function keyFor(secret: string): Buffer {
  let key = keys.get(secret);
  if (!key) {
    key = Buffer.from(hkdfSync("sha256", secret, "megh-oauth", "state", 32));
    keys.set(secret, key);
  }
  return key;
}

/**
 * Encrypt and authenticate `data` with AES-256-GCM. `context` (the provider
 * name) is bound in as associated data, so a cookie made for one provider
 * can't be used for another.
 */
export function seal(data: unknown, secret: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(secret), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]);
  return `${VERSION}.${sealed.toString("base64url")}`;
}

/**
 * Open a value made by {@link seal}, trying each secret in turn (the first is
 * the current one, the rest are being rotated out). `null` when it was
 * tampered with, made for another context, or sealed with an unknown secret.
 */
export function unseal<T>(
  value: string,
  secrets: readonly string[],
  context: string,
): T | null {
  const dot = value.indexOf(".");
  if (dot < 0 || value.slice(0, dot) !== VERSION) return null;
  const sealed = Buffer.from(value.slice(dot + 1), "base64url");
  if (sealed.length < 12 + 16 + 1) return null;
  const iv = sealed.subarray(0, 12);
  const tag = sealed.subarray(12, 28);
  const body = sealed.subarray(28);
  for (const secret of secrets) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", keyFor(secret), iv);
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(tag);
      const text = Buffer.concat([decipher.update(body), decipher.final()]);
      return JSON.parse(text.toString("utf8")) as T;
    } catch {
      // Wrong secret, or not authentic: try the next secret.
    }
  }
  return null;
}
