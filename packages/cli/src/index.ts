/**
 * Library entry for `@meghjs/cli`. Importing it has no side effects; the
 * executable lives in `bin.ts`.
 */
export { runCli, createProgram, normalizeArgv } from "./program";
export type { RunOptions } from "./program";
export { CliError } from "./errors";
export { createApplication, MODULE_FORMATS } from "./commands/new";
export type { NewOptions, ModuleFormat } from "./commands/new";
export { isEsmProject, projectModuleFormat } from "./utils/module-format";
export { build } from "./commands/build";
export { serve } from "./commands/serve";
export { start } from "./commands/start";
export { doctor, runChecks } from "./commands/doctor";
export { routeList, scanRoutes } from "./commands/route-list";
export { appList, inspectApp } from "./commands/app-list";
export type { AppInventory, ListKind } from "./commands/app-list";
export {
  makeModel,
  makeController,
  makeService,
  makeConfig,
  makeMiddleware,
  makeDto,
  makeClass,
  makeTest,
} from "./generators/make";
export { resolveName, pascalCase, camelCase, kebabCase, snakeCase } from "./utils/names";
export { findProjectRoot } from "./utils/project";
