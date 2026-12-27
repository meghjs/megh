import type { Codemod } from "./codemod";
import { codemods080, dependencies080 } from "./codemods/v0.8.0";
import { codemods090 } from "./codemods/v0.9.0";
import { codemods0100, dependencies0100 } from "./codemods/v0.10.0";
import { codemods0110 } from "./codemods/v0.11.0";
import { baseVersion, compareVersions } from "../utils/semver";

/**
 * Every release's codemods and dependency changes. A release that breaks
 * something adds its entry here, together with its upgrade-guide section.
 */

export type DependencyChange = {
  version: string;
  /** Packages to remove, unless the project's own code (src/) imports them. */
  remove?: string[];
  /** Packages to add: name → version range. */
  add?: Record<string, string>;
  /** Packages to add at the version being upgraded to (released with core). */
  addAtTarget?: string[];
  /** Whether the project needs `add` / `addAtTarget`, from its source texts. Defaults to yes. */
  when?: (srcTexts: string[]) => boolean;
  guide: string;
};

export const CODEMODS: Codemod[] = [...codemods080, ...codemods090, ...codemods0100, ...codemods0110];

export const DEPENDENCY_CHANGES: DependencyChange[] = [dependencies080, dependencies0100];

/**
 * True when moving from `current` to `target` crosses `version`: it is newer
 * than `current` and not newer than the release `target` belongs to. So a
 * prerelease of 0.8.0 (0.8.0-next.2) still gets 0.8.0's codemods, both as the
 * version you come from and the one you go to; they are idempotent.
 */
export function crosses(version: string, current: string, target: string): boolean {
  return compareVersions(version, current) > 0 && compareVersions(version, baseVersion(target)) <= 0;
}

/** The codemods to run from `current` to `target`, oldest release first. */
export function codemodsBetween(current: string, target: string, all: Codemod[] = CODEMODS): Codemod[] {
  return all
    .map((mod, i) => ({ mod, i }))
    .filter(({ mod }) => crosses(mod.version, current, target))
    .sort((a, b) => compareVersions(a.mod.version, b.mod.version) || a.i - b.i)
    .map(({ mod }) => mod);
}

export function dependencyChangesBetween(
  current: string,
  target: string,
  all: DependencyChange[] = DEPENDENCY_CHANGES,
): DependencyChange[] {
  return all
    .filter((c) => crosses(c.version, current, target))
    .sort((a, b) => compareVersions(a.version, b.version));
}
