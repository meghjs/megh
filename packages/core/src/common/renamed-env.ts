import { internalLogger } from "../observability/internal-logger";
import { warnDeprecated } from "./deprecated";

type EnvReader = (key: string) => string | undefined;

const conflicts = new Set<string>();

/**
 * Read an environment variable that was renamed in 0.11: the old name until
 * 1.0, then the new one. The old name wins when both are set, because an app
 * may already use the new, common name for something else.
 *
 * `warnAs` groups the deprecation warnings of related variables into one.
 * Values are never logged. @internal
 */
export function renamedEnv(
  name: string,
  oldName: string,
  get: EnvReader = (key) => process.env[key],
  warnAs?: { old: string; replacement: string },
): { value: string | undefined; name: string } {
  const read = (key: string) => {
    const value = get(key);
    return value === undefined || value === "" ? undefined : String(value);
  };
  const value = read(name);
  const old = read(oldName);
  if (old === undefined) return { value, name };
  if (value !== undefined && value !== old && !conflicts.has(oldName)) {
    conflicts.add(oldName);
    internalLogger("config").warn(
      `[Megh] ${oldName} and ${name} are both set, to different values. Megh uses ${oldName} until 1.0. Remove it to use ${name}.`,
    );
  }
  warnDeprecated(warnAs?.old ?? oldName, warnAs?.replacement ?? name);
  return { value: old, name: oldName };
}

/** Forget which conflicts were logged, for tests. @internal */
export function resetEnvConflicts(): void {
  conflicts.clear();
}
