/**
 * Plugins that ship inside @meghjs/core. None today: the ORM, the first one,
 * moved to its own package, `@meghjs/orm`, in 0.10. An installed package
 * with the same name as a built-in plugin replaces it.
 */
import type { MeghPlugin } from "./plugin";

export const BUILTIN_PLUGINS: readonly MeghPlugin[] = [];
