/**
 * NumberHelper: number utilities as a facade and as a chain.
 *
 *   NumberHelper.fileSize(1536)                                 // "1.5 KB"
 *   NumberHelper(19.987).round(2).currency("USD").asString()    // "$19.99"
 */
import { randomInt } from "crypto";

export type NumberFormatOptions = {
  locale?: string;
  /** Exact number of decimals. */
  decimals?: number;
  /** At most this many decimals. Ignored when `decimals` is set. */
  maxDecimals?: number;
};

function round(value: number, precision = 0) {
  const f = 10 ** precision;
  // EPSILON fixes cases like 1.005 → 1.01.
  return Math.round((value + Number.EPSILON * Math.sign(value)) * f) / f;
}
function floor(value: number, precision = 0) {
  const f = 10 ** precision;
  return Math.floor(value * f) / f;
}
function ceil(value: number, precision = 0) {
  const f = 10 ** precision;
  return Math.ceil(value * f) / f;
}
function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function intlOptions(options: NumberFormatOptions): Intl.NumberFormatOptions {
  if (options.decimals !== undefined) {
    return {
      minimumFractionDigits: options.decimals,
      maximumFractionDigits: options.decimals,
    };
  }
  return options.maxDecimals !== undefined
    ? { maximumFractionDigits: options.maxDecimals }
    : {};
}

/** `1234.5` → `"1,234.5"` (locale-aware). */
function format(value: number, options: NumberFormatOptions = {}) {
  return new Intl.NumberFormat(options.locale, intlOptions(options)).format(
    value,
  );
}

/** `19.99` → `"$19.99"`. */
function currency(
  value: number,
  code = "USD",
  options: Omit<NumberFormatOptions, "maxDecimals"> = {},
) {
  return new Intl.NumberFormat(options.locale, {
    style: "currency",
    currency: code,
    ...intlOptions(options),
  }).format(value);
}

/** `0.256` → `"25.6%"`. Pass `{ fraction: false }` when the value is already a percentage (`25.6`). */
function percent(
  value: number,
  options: NumberFormatOptions & { fraction?: boolean } = {},
) {
  const ratio = options.fraction === false ? value / 100 : value;
  return new Intl.NumberFormat(options.locale, {
    style: "percent",
    maximumFractionDigits: 1,
    ...intlOptions(options),
  }).format(ratio);
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

/** `1536` → `"1.5 KB"`. Binary units (1 KB = 1024 B). */
function fileSize(bytes: number, precision = 1) {
  let unit = 0;
  let size = Math.abs(bytes);
  while (size >= 1024 && unit < BYTE_UNITS.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${Math.sign(bytes) < 0 ? "-" : ""}${round(size, unit === 0 ? 0 : precision)} ${BYTE_UNITS[unit]}`;
}

/** `1200` → `"1.2K"`, `3400000` → `"3.4M"`. */
function abbreviate(
  value: number,
  options: { locale?: string; precision?: number } = {},
) {
  return new Intl.NumberFormat(options.locale ?? "en", {
    notation: "compact",
    maximumFractionDigits: options.precision ?? 1,
  }).format(value);
}

/** `1` → `"1st"`, `22` → `"22nd"` (English). */
function ordinal(value: number) {
  const n = Math.trunc(value);
  const rule = new Intl.PluralRules("en", { type: "ordinal" }).select(n);
  const suffix =
    { one: "st", two: "nd", few: "rd", other: "th" }[
      rule as "one" | "two" | "few" | "other"
    ] ?? "th";
  return `${n}${suffix}`;
}

/** Inclusive on both ends. */
function isBetween(value: number, min: number, max: number) {
  return value >= min && value <= max;
}

/**
 * A number from text: `"1,234.5"` → `1234.5`. Pass `locale` for other
 * separators (`parse("1.234,5", "de")`). `NaN` when it isn't a number.
 */
function parse(text: string | number, locale?: string) {
  if (typeof text === "number") return text;
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const group = parts.find((p) => p.type === "group")?.value ?? ",";
  const decimal = parts.find((p) => p.type === "decimal")?.value ?? ".";
  const cleaned = String(text)
    .trim()
    .split(group)
    .join("")
    .replace(/ | /g, "")
    .split(decimal)
    .join(".");
  return cleaned === "" ||
    !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(cleaned)
    ? NaN
    : Number(cleaned);
}

/** A random integer from `min` to `max`, both included. */
function random(min = 0, max = Number.MAX_SAFE_INTEGER - 1) {
  return randomInt(min, max + 1);
}

/** A number in a chain. Each step returns a new `FluentNumber`; end with `asNumber()` or a format method. */
export class FluentNumber {
  constructor(private readonly value: number) {}

  private next(value: number) {
    return new FluentNumber(value);
  }

  round(precision?: number) {
    return this.next(round(this.value, precision));
  }
  floor(precision?: number) {
    return this.next(floor(this.value, precision));
  }
  ceil(precision?: number) {
    return this.next(ceil(this.value, precision));
  }
  abs() {
    return this.next(Math.abs(this.value));
  }
  clamp(min: number, max: number) {
    return this.next(clamp(this.value, min, max));
  }
  add(n: number) {
    return this.next(this.value + n);
  }
  subtract(n: number) {
    return this.next(this.value - n);
  }
  multiply(n: number) {
    return this.next(this.value * n);
  }
  divide(n: number) {
    return this.next(this.value / n);
  }
  /** Run `fn` on the value; the chain goes on with what it returns. */
  pipe(fn: (value: number) => number) {
    return this.next(fn(this.value));
  }

  format(options?: NumberFormatOptions) {
    return new FormattedNumber(format(this.value, options));
  }
  currency(code?: string, options?: Omit<NumberFormatOptions, "maxDecimals">) {
    return new FormattedNumber(currency(this.value, code, options));
  }
  percent(options?: NumberFormatOptions & { fraction?: boolean }) {
    return new FormattedNumber(percent(this.value, options));
  }
  fileSize(precision?: number) {
    return new FormattedNumber(fileSize(this.value, precision));
  }
  abbreviate(options?: { locale?: string; precision?: number }) {
    return new FormattedNumber(abbreviate(this.value, options));
  }
  ordinal() {
    return new FormattedNumber(ordinal(this.value));
  }

  isBetween(min: number, max: number) {
    return isBetween(this.value, min, max);
  }
  isInteger() {
    return Number.isInteger(this.value);
  }
  isPositive() {
    return this.value > 0;
  }
  isNegative() {
    return this.value < 0;
  }

  asNumber() {
    return this.value;
  }
  asString() {
    return String(this.value);
  }
  toString() {
    return String(this.value);
  }
  valueOf() {
    return this.value;
  }
  toJSON() {
    return this.value;
  }
}

/** The text a format method produced; end with `asString()`. */
export class FormattedNumber {
  constructor(private readonly text: string) {}
  asString() {
    return this.text;
  }
  toString() {
    return this.text;
  }
  toJSON() {
    return this.text;
  }
}

const facade = {
  round,
  floor,
  ceil,
  clamp,
  format,
  currency,
  percent,
  fileSize,
  abbreviate,
  ordinal,
  isBetween,
  parse,
  random,
};

export type NumberHelperType = ((value: number | string) => FluentNumber) &
  typeof facade;

/**
 * Number utilities. Call it with a number (or numeric text) for a chain, or
 * use its methods directly:
 *
 *   NumberHelper.ordinal(3)                                     // "3rd"
 *   NumberHelper(price).multiply(1.15).round(2).asNumber()
 */
export const NumberHelper: NumberHelperType = Object.assign(
  (value: number | string) =>
    new FluentNumber(typeof value === "number" ? value : parse(value)),
  facade,
);
