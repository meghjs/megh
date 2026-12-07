/**
 * StringHelper: string utilities as a facade and as a chain.
 *
 *   StringHelper.snakeCase("UserProfile")                       // "user_profile"
 *   StringHelper("  Hello World ").trim().slug().asString()     // "hello-world"
 */
import { randomBytes, randomUUID } from "crypto";
import { isEmailDefault } from "../validator/is-email";

// ── Words and case ───────────────────────────────────────────────────────────

const WORD = /\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}+|\p{N}+/gu;

/** Split into words: `UserProfile`, `user_profile`, `user-profile` and `userProfile` all give `["user", "profile"]`. */
function splitWords(value: string): string[] {
  return (String(value).match(WORD) ?? []).map((w) => w.toLowerCase());
}

const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

function camelCase(value: string) {
  return lowerFirst(pascalCase(value));
}
function pascalCase(value: string) {
  return splitWords(value).map(upperFirst).join("");
}
function snakeCase(value: string) {
  return splitWords(value).join("_");
}
function kebabCase(value: string) {
  return splitWords(value).join("-");
}
/** Every word capitalized, the rest kept: `hello wORLD` → `Hello WORLD`. */
function titleCase(value: string) {
  return String(value).replace(/\p{L}[\p{L}\p{N}']*/gu, upperFirst);
}
/** Words from any casing, capitalized: `user_profile_id` → `User Profile Id`. */
function headline(value: string) {
  return splitWords(value).map(upperFirst).join(" ");
}

/** URL-safe: lowercase ASCII words joined by `separator`, accents removed. */
function slug(value: string, separator = "-") {
  return String(value)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(
      new RegExp(
        `^${escapeRegExp(separator)}+|${escapeRegExp(separator)}+$`,
        "g",
      ),
      "",
    );
}

// ── Shape ────────────────────────────────────────────────────────────────────

/** At most `length` characters, ending with `end` when cut. */
function limit(value: string, length: number, end = "…") {
  const chars = [...String(value)];
  return chars.length <= length
    ? String(value)
    : chars.slice(0, length).join("").trimEnd() + end;
}

/** At most `count` words, ending with `end` when cut. */
function words(value: string, count: number, end = "…") {
  const parts = String(value).trim().split(/\s+/);
  return parts.length <= count
    ? String(value).trim()
    : parts.slice(0, count).join(" ") + end;
}

/** Replace `length` characters from `start` with `char`: `mask("4111222233334444", "*", 0, 12)`. A negative start counts from the end. */
function mask(value: string, char = "*", start = 0, length?: number) {
  const chars = [...String(value)];
  const from =
    start < 0
      ? Math.max(chars.length + start, 0)
      : Math.min(start, chars.length);
  const to =
    length === undefined ? chars.length : Math.min(from + length, chars.length);
  for (let i = from; i < to; i++) chars[i] = char;
  return chars.join("");
}

/** Trim, and collapse every run of whitespace into one space. */
function squish(value: string) {
  return String(value).trim().replace(/\s+/g, " ");
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/** Text before the first `search` (the whole string when it's absent). */
function before(value: string, search: string) {
  const i = String(value).indexOf(search);
  return i === -1 ? String(value) : String(value).slice(0, i);
}
/** Text after the first `search` (the whole string when it's absent). */
function after(value: string, search: string) {
  const i = String(value).indexOf(search);
  return i === -1 ? String(value) : String(value).slice(i + search.length);
}
/** Text between the first `start` and the next `end` after it ("" when either is absent). */
function between(value: string, start: string, end: string) {
  const s = String(value);
  const i = s.indexOf(start);
  if (i === -1) return "";
  const j = s.indexOf(end, i + start.length);
  return j === -1 ? "" : s.slice(i + start.length, j);
}

function stripTags(value: string) {
  return String(value).replace(/<[^>]*>/g, "");
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "'": "&#39;",
  // The double quote, written this way to keep the linter and formatter apart.
  [String.fromCharCode(34)]: "&quot;",
};
function escapeHtml(value: string) {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Checks ───────────────────────────────────────────────────────────────────

/** True when `value` contains `search`, or any of them when given a list. */
function contains(
  value: string,
  search: string | string[],
  options: { ignoreCase?: boolean } = {},
) {
  const hay = options.ignoreCase ? String(value).toLowerCase() : String(value);
  return (Array.isArray(search) ? search : [search]).some((s) =>
    hay.includes(options.ignoreCase ? s.toLowerCase() : s),
  );
}
/** True for an empty or whitespace-only string. */
function isEmpty(value: string | null | undefined) {
  return value == null || String(value).trim() === "";
}
function isEmail(value: string) {
  return isEmailDefault(String(value));
}
/** True for an absolute http(s) URL. */
function isUrl(value: string, protocols: string[] = ["http", "https"]) {
  try {
    const url = new URL(String(value));
    return protocols.includes(url.protocol.slice(0, -1));
  } catch {
    return false;
  }
}
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isUuid(value: string) {
  return UUID.test(String(value));
}

// ── Makers ───────────────────────────────────────────────────────────────────

const ALPHANUMERIC =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A random alphanumeric string from a cryptographic source. */
function random(length = 16) {
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length)) {
      // 248 = 62 * 4: skip the bytes that would bias the result.
      if (byte < 248 && out.length < length) out += ALPHANUMERIC[byte % 62];
    }
  }
  return out;
}

function uuid() {
  return randomUUID();
}

const IRREGULAR: Record<string, string> = {
  person: "people",
  man: "men",
  woman: "women",
  child: "children",
  tooth: "teeth",
  foot: "feet",
  mouse: "mice",
  goose: "geese",
  ox: "oxen",
};
const UNCOUNTABLE = new Set([
  "equipment",
  "information",
  "rice",
  "money",
  "species",
  "series",
  "fish",
  "sheep",
  "deer",
  "news",
  "data",
]);
const SINGULAR_IRREGULAR = Object.fromEntries(
  Object.entries(IRREGULAR).map(([s, p]) => [p, s]),
);

/** Keep the casing of `like` on `word`: `Person` → `People`, `PERSON` → `PEOPLE`. */
function matchCase(word: string, like: string) {
  if (like === like.toUpperCase() && like.length > 1) return word.toUpperCase();
  if (like[0] === like[0].toUpperCase()) return upperFirst(word);
  return word;
}

/** English plural of `word`, or `word` itself when `count` is 1. */
function plural(word: string, count = 2) {
  if (Math.abs(count) === 1) return word;
  const lower = word.toLowerCase();
  if (UNCOUNTABLE.has(lower)) return word;
  if (IRREGULAR[lower]) return matchCase(IRREGULAR[lower], word);
  let out: string;
  if (/[^aeiou]y$/.test(lower)) out = word.slice(0, -1) + "ies";
  else if (/(s|x|z|ch|sh)$/.test(lower)) out = word + "es";
  else if (/(?:[^f]fe|[lr]f)$/.test(lower)) out = word.replace(/fe?$/i, "ves");
  else out = word + "s";
  return word === word.toUpperCase() && word.length > 1
    ? out.toUpperCase()
    : out;
}

/** English singular of `word`. */
function singular(word: string) {
  const lower = word.toLowerCase();
  if (UNCOUNTABLE.has(lower)) return word;
  if (SINGULAR_IRREGULAR[lower])
    return matchCase(SINGULAR_IRREGULAR[lower], word);
  if (/[^aeiou]ies$/.test(lower))
    return word.slice(0, -3) + (word.endsWith("IES") ? "Y" : "y");
  if (/(ss|x|z|ch|sh)es$/.test(lower)) return word.slice(0, -2);
  if (/([lr])ves$/.test(lower))
    return word.slice(0, -3) + (word.endsWith("VES") ? "F" : "f");
  if (/ives$/.test(lower))
    return word.slice(0, -3) + (word.endsWith("VES") ? "FE" : "fe");
  if (/[^s]s$/.test(lower)) return word.slice(0, -1);
  return word;
}

// ── Chain ────────────────────────────────────────────────────────────────────

/** A string in a chain. Each step returns a new `FluentString`; end with `asString()`. */
export class FluentString {
  constructor(private readonly value: string) {}

  private next(value: string) {
    return new FluentString(value);
  }

  camelCase() {
    return this.next(camelCase(this.value));
  }
  pascalCase() {
    return this.next(pascalCase(this.value));
  }
  snakeCase() {
    return this.next(snakeCase(this.value));
  }
  kebabCase() {
    return this.next(kebabCase(this.value));
  }
  titleCase() {
    return this.next(titleCase(this.value));
  }
  headline() {
    return this.next(headline(this.value));
  }
  upperCase() {
    return this.next(this.value.toUpperCase());
  }
  lowerCase() {
    return this.next(this.value.toLowerCase());
  }
  upperFirst() {
    return this.next(upperFirst(this.value));
  }
  lowerFirst() {
    return this.next(lowerFirst(this.value));
  }
  slug(separator?: string) {
    return this.next(slug(this.value, separator));
  }

  limit(length: number, end?: string) {
    return this.next(limit(this.value, length, end));
  }
  words(count: number, end?: string) {
    return this.next(words(this.value, count, end));
  }
  mask(char?: string, start?: number, length?: number) {
    return this.next(mask(this.value, char, start, length));
  }
  trim(chars?: string) {
    if (!chars) return this.next(this.value.trim());
    const c = escapeRegExp(chars);
    return this.next(
      this.value.replace(new RegExp(`^[${c}]+|[${c}]+$`, "g"), ""),
    );
  }
  squish() {
    return this.next(squish(this.value));
  }
  padStart(length: number, fill = " ") {
    return this.next(this.value.padStart(length, fill));
  }
  padEnd(length: number, fill = " ") {
    return this.next(this.value.padEnd(length, fill));
  }

  before(search: string) {
    return this.next(before(this.value, search));
  }
  after(search: string) {
    return this.next(after(this.value, search));
  }
  between(start: string, end: string) {
    return this.next(between(this.value, start, end));
  }
  replace(search: string | RegExp, replacement: string) {
    return this.next(
      typeof search === "string"
        ? this.value.split(search).join(replacement)
        : this.value.replace(search, replacement),
    );
  }
  prepend(...parts: string[]) {
    return this.next(parts.join("") + this.value);
  }
  append(...parts: string[]) {
    return this.next(this.value + parts.join(""));
  }
  stripTags() {
    return this.next(stripTags(this.value));
  }
  escapeHtml() {
    return this.next(escapeHtml(this.value));
  }
  plural(count?: number) {
    return this.next(plural(this.value, count));
  }
  singular() {
    return this.next(singular(this.value));
  }

  /** Run `fn` on the value; the chain goes on with what it returns. */
  pipe(fn: (value: string) => string) {
    return this.next(fn(this.value));
  }
  /** Apply `fn` only when `condition` is true. */
  when(condition: boolean, fn: (chain: FluentString) => FluentString) {
    return condition ? fn(this) : this;
  }

  contains(search: string | string[], options?: { ignoreCase?: boolean }) {
    return contains(this.value, search, options);
  }
  startsWith(search: string) {
    return this.value.startsWith(search);
  }
  endsWith(search: string) {
    return this.value.endsWith(search);
  }
  isEmpty() {
    return isEmpty(this.value);
  }
  isEmail() {
    return isEmail(this.value);
  }
  isUrl(protocols?: string[]) {
    return isUrl(this.value, protocols);
  }
  isUuid() {
    return isUuid(this.value);
  }
  get length() {
    return [...this.value].length;
  }

  asString() {
    return this.value;
  }
  toString() {
    return this.value;
  }
  valueOf() {
    return this.value;
  }
  toJSON() {
    return this.value;
  }
}

const facade = {
  camelCase,
  pascalCase,
  snakeCase,
  kebabCase,
  titleCase,
  headline,
  upperCase: (value: string) => String(value).toUpperCase(),
  lowerCase: (value: string) => String(value).toLowerCase(),
  upperFirst,
  lowerFirst,
  slug,
  limit,
  words,
  mask,
  squish,
  before,
  after,
  between,
  stripTags,
  escapeHtml,
  contains,
  startsWith: (value: string, search: string) =>
    String(value).startsWith(search),
  endsWith: (value: string, search: string) => String(value).endsWith(search),
  isEmpty,
  isEmail,
  isUrl,
  isUuid,
  random,
  uuid,
  plural,
  singular,
  /** The words of `value`, lowercased. */
  splitWords,
};

export type StringHelperType = ((value?: string | null) => FluentString) &
  typeof facade;

/**
 * String utilities. Call it with a string for a chain, or use its methods
 * directly:
 *
 *   StringHelper.kebabCase("UserProfile")                       // "user-profile"
 *   StringHelper(title).squish().limit(60).slug().asString()
 */
export const StringHelper: StringHelperType = Object.assign(
  (value?: string | null) =>
    new FluentString(value == null ? "" : String(value)),
  facade,
);
