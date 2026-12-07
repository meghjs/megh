/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import "reflect-metadata";
import * as sw from "./openapi/swagger-schema";

// ─── Core ────────────────────────────────────────────────────────────────────
export * from "./core/application";
export * from "./helpers";
export * from "./core/feature";
export * from "./core/interfaces";
export * from "./core/types";
export * from "./core/testing";

// ─── HTTP ────────────────────────────────────────────────────────────────────
export * from "./http";

// ─── Validation (class-validator / class-transformer compatible) ─────────────
export * from "./validator";

// ─── Views ───────────────────────────────────────────────────────────────────
export * from "./view";

// ─── Inertia ─────────────────────────────────────────────────────────────────
export * from "./inertia";

// ─── Vite ────────────────────────────────────────────────────────────────────
export * from "./vite";

// ─── OpenAPI ─────────────────────────────────────────────────────────────────
export * from "./openapi";

// ─── Collections and pagination ──────────────────────────────────────────────
export * from "./collection";

// ─── ORM ─────────────────────────────────────────────────────────────────────
export * from "./orm";

// ─── Config ──────────────────────────────────────────────────────────────────
export * from "./config";

// ─── Events ──────────────────────────────────────────────────────────────────
export * from "./events";

// ─── Queue ───────────────────────────────────────────────────────────────────
export * from "./queue";
// `export *` does not forward type-only re-exports, so surface the job
// types explicitly for consumers writing handler signatures.
export type { Job, JobOptions, JobState } from "./queue/queue";

// ─── Messaging ───────────────────────────────────────────────────────────────
export * from "./messaging";

// ─── Mail ────────────────────────────────────────────────────────────────────
export * from "./mail";

// ─── Hashing ─────────────────────────────────────────────────────────────────
export * from "./hashing";

// ─── Notifications ───────────────────────────────────────────────────────────
export * from "./notifications";

// ─── Scheduler ───────────────────────────────────────────────────────────────
export * from "./scheduler/schedule-decorator";
export { MeghScheduler } from "./scheduler/scheduler";
export type {
  BaseJobOptions,
  CronOptions,
} from "./scheduler/schedule-registry";

// ─── Security ────────────────────────────────────────────────────────────────
export * from "./security";

// ─── Storage / Realtime / Observability ──────────────────────────────────────
export * from "./storage";
export * from "./realtime";
export * from "./observability";

// ─── Errors ─────────────────────────────────────────────────────────────────
export * from "./errors";

// ─── Common ──────────────────────────────────────────────────────────────────
export { AppService } from "./common/decorators";
// `loadPackageFromClient` and `Constructor` are used by @meghjs/data and by
// plugins that load an optional dependency from the app's node_modules.
export { loadPackageFromClient } from "./common/utils/common-utils";
export type { Constructor, PackageLoader } from "./common/utils/common-utils";
export { transformAndValidate } from "./common/utils/validation-utils";
export type {
  RequestValidationIssue,
  RequestValidationResult,
} from "./common/utils/validation-utils";
export { DEFAULT_ALLOWED_UPLOAD_EXTENSIONS } from "./common/utils/path-utils";

// ─── Convenience aliases ─────────────────────────────────────────────────────
/** @deprecated Use `OpenApiResponse(200, model, "Success")`. */
export const OpenApiOk = (args1: any) => {
  return sw.OpenApiResponse(200, args1, "Success");
};

// ─── Plugins ──────────────────────────────────────────────────────────────────
export * from "./plugins";

// ─── Dependency injection ────────────────────────────────────────────────────
export {
  Container as MeghContainer,
  ContainerError,
  Token,
  Injectable,
  Inject,
  Optional,
  createInjectDecorator,
  inject,
} from "./di";
export type {
  ContainerApi,
  ContainerResetOptions,
  Constructable,
  InjectOptions,
  ServiceIdentifier,
} from "./di";
