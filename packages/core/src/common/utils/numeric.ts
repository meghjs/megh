/** Plain decimal numbers: `7`, `-7`, `1.5`. Not `0x10`, `1e3`, `+7` or ` 7`. */
const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * The number a path or query string spells, or `NaN`. Only plain decimals
 * count: `Number()` also takes hex, exponents and spaces, which would give
 * one resource several URLs.
 */
export function parseDecimal(value: string): number {
  return DECIMAL.test(value) ? Number(value) : NaN;
}
