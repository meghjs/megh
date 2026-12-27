import { internalLogger } from "../observability/internal-logger";

const warned = new Set<string>();

/**
 * Log once per process that the app uses an old name that still works.
 * Every name that calls this is removed in 1.0. @internal
 */
export function warnDeprecated(oldName: string, replacement: string): void {
  if (warned.has(oldName)) return;
  warned.add(oldName);
  internalLogger("deprecations").warn(
    `[Megh] ${oldName} is deprecated and will be removed in 1.0. Use ${replacement}.`,
  );
}

/** Forget what was logged, so tests can check each warning. @internal */
export function resetDeprecationWarnings(): void {
  warned.clear();
}
