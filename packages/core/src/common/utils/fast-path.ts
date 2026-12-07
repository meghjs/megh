/**
 * Switch for Megh's fast paths: generated route handlers (core/fast-handler)
 * and the flat DTO conversion (validator/transform). On by default;
 * `MEGH_FAST_HANDLER=0` turns both off. Read when routes are registered and
 * per conversion, so tests can compare both paths in one process.
 *
 * Internal: not exported from the package.
 */
export const fastPath: {
  enabled: boolean;
  /** Test hook: told, per controller route, whether it got a generated handler. */
  onRoute?: (route: string, generated: boolean) => void;
} = {
  enabled: process.env.MEGH_FAST_HANDLER !== "0",
};
