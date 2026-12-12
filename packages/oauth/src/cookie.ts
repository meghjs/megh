/** Reading and writing the state cookie. */

/** The value of cookie `name` in a `Cookie` header, or `undefined`. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export interface CookieAttributes {
  /** Seconds; 0 deletes the cookie. */
  maxAge: number;
  secure: boolean;
  sameSite: "lax" | "none";
  path?: string;
}

/** A `Set-Cookie` value. The cookie is always `HttpOnly`. */
export function serializeCookie(
  name: string,
  value: string,
  attributes: CookieAttributes,
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${attributes.path ?? "/"}`,
    `Max-Age=${Math.max(0, Math.floor(attributes.maxAge))}`,
    "HttpOnly",
    `SameSite=${attributes.sameSite === "none" ? "None" : "Lax"}`,
  ];
  if (attributes.maxAge <= 0)
    parts.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  // Browsers drop SameSite=None cookies that aren't Secure.
  if (attributes.secure || attributes.sameSite === "none") parts.push("Secure");
  return parts.join("; ");
}
