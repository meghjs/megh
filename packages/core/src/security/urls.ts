/**
 * URL checks for the two places an untrusted URL does harm: a redirect, and
 * an `href` or `src` in a page.
 */

/** A scheme, such as `https:`, as browsers read it. */
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** C0 control characters and DEL: browsers drop some of them from URLs. */
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * Can `url` only lead to this site? True for paths (`/a`) and relative URLs
 * (`edit`, `?page=2`).
 */
function staysOnSite(url: string): boolean {
  return (
    url !== "" &&
    !CONTROL.test(url) &&
    // Browsers trim spaces, so " //host" is another site.
    !/^\s/.test(url) &&
    // Browsers read "\" as "/", so "/\host" is another site.
    !url.includes("\\") &&
    !url.startsWith("//") &&
    !SCHEME.test(url)
  );
}

/**
 * `value` if it's a path on this site, such as `/orders?page=2`, else
 * `undefined`. Use it on a URL that came from the request:
 *
 *   return Results.Redirect(sameSitePath(next) ?? "/");
 *
 * Rejects other sites (`https://…`, `//host`, `/\host`), relative URLs,
 * control characters, and anything over 2048 characters.
 */
export function sameSitePath(value: unknown): string | undefined {
  return typeof value === "string" &&
    value.length <= 2048 &&
    value.startsWith("/") &&
    staysOnSite(value)
    ? value
    : undefined;
}

/** @internal Throw unless `url` stays on this site. `source` names the caller. */
export function assertSameSite(url: unknown, source: string): void {
  if (typeof url === "string" && staysOnSite(url)) return;
  // The query and fragment may hold a token, and this message is logged.
  const shown =
    typeof url === "string"
      ? JSON.stringify(url.split(/[?#]/)[0].slice(0, 200))
      : String(url);
  throw new Error(
    `[Megh] ${source} only redirects within this site, got ${shown}. ` +
      "For a URL from the request, use sameSitePath(url) ?? \"/\". " +
      "To send users to another site you trust, pass { allowExternal: true }.",
  );
}

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/** Bitmap images only: an SVG can hold scripts. */
const DATA_IMAGE = /^data:image\/(?:png|gif|jpe?g|webp|avif)[;,]/i;

/**
 * @internal `value` for an `href` or `src` (`@url`), or `#` when its scheme
 * could run code. Not escaped. `null`, `undefined` and `false` give "".
 */
export function safeUrl(value: unknown): string {
  if (value == null || value === false) return "";
  const url = String(value);
  // As browsers read it: leading spaces and controls are trimmed, and tabs
  // and newlines are dropped anywhere, so "java\nscript:" is "javascript:".
  const read = url.replace(/^[\u0000-\u0020]+/, "").replace(/[\t\n\r]/g, "");
  const scheme = SCHEME.exec(read)?.[1].toLowerCase();
  if (scheme === undefined || SAFE_SCHEMES.has(scheme)) return url;
  return DATA_IMAGE.test(read) ? url : "#";
}
