export {
  MeghConfig,
  AppConfig,
  GetConfig,
  ConfigValidationError,
  validateEnv,
} from "./config";
export type { MeghConfigClass, AppConfigOptions } from "./config";
export * from "./environment-variables";
export {
  EnvironmentVariableError,
  /** @deprecated Use {@link EnvironmentVariableError}, the same class. Removed in 1.0. */
  EnvironmentVariableError as EnvironmentVariableNotFound,
} from "../common/exceptions/system-exception";
