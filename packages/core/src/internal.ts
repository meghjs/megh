/**
 * `@meghjs/core/internal`: core internals that Megh's own packages
 * (`@meghjs/orm`) need. Not public API and not covered by semver: anything
 * here may change in any release. Apps should import from `@meghjs/core`.
 */
export { SystemUseError } from "./common/exceptions/system-exception";
export { loadUserModule } from "./common/utils/module-loader";
