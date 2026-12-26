/**
 * Check functions shared by the validation decorators and the code that
 * `compiler.ts` generates (`H.*`). Internal: not exported from the package.
 */

export type IsNumberOptions = {
  allowNaN?: boolean;
  allowInfinity?: boolean;
  maxDecimalPlaces?: number;
};

export function isNumber(value: any, options: IsNumberOptions = {}): boolean {
  if (typeof value !== "number") return false;
  if (value === Infinity || value === -Infinity) return !!options.allowInfinity;
  if (Number.isNaN(value)) return !!options.allowNaN;
  if (options.maxDecimalPlaces !== undefined) {
    let decimalPlaces = 0;
    if (value % 1 !== 0) decimalPlaces = value.toString().split(".")[1].length;
    if (decimalPlaces > options.maxDecimalPlaces) return false;
  }
  return Number.isFinite(value);
}

/**
 * Length as the `validator` package's `isLength` counts it: a surrogate pair
 * or a character followed by a variation selector is one character.
 */
export function stringLength(str: string): number {
  // Both patterns need one of these code units; skip the regexes otherwise.
  if (!/[\uD800-\uDBFF︎️]/.test(str)) return str.length;
  const presentationSequences = str.match(/[^️︎][️︎]/g) || [];
  const surrogatePairs = str.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || [];
  return str.length - presentationSequences.length - surrogatePairs.length;
}

/** `validator`'s `isLength(str, { min, max })`. */
export function isLength(str: string, min: any, max: any): boolean {
  const len = stringLength(str);
  const lower = min || 0;
  return len >= lower && (typeof max === "undefined" || len <= max);
}

/** `validator`'s `matches`. */
export function matchesPattern(
  str: string,
  pattern: any,
  modifiers?: string,
): boolean {
  if (Object.prototype.toString.call(pattern) !== "[object RegExp]") {
    pattern = new RegExp(pattern, modifiers);
  }
  return !!str.match(pattern);
}

/** Helpers the compiled code calls (`H.*`). */
export const checkHelpers = {
  isNumber,
  isLength,
  matches: matchesPattern,
  isTooLong: (value: unknown, max: number) =>
    typeof value === "string" && !isLength(value, 0, max),
};
