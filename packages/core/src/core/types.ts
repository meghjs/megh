/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import type { RouteRateLimitOptions } from "../security/rate-limit";
import { FastifyRequest, FastifyReply } from "fastify";
import { MultipartFile } from "../http/multipart";
import { OpenApiUiOptions } from "../openapi/openapi";
import type {
  IMeghApplication,
  MeghApplicationOptions,
  CorsOptions,
  GlobalOptions,
  AutoControllerOptions,
  SchedulerScanOptions,
  CompressionOptions,
  TestApplication,
  TestResponse,
} from "./interfaces";

// Re-export types imported from interfaces
export {
  IMeghApplication,
  MeghApplicationOptions,
  CorsOptions,
  GlobalOptions,
  AutoControllerOptions,
  SchedulerScanOptions,
  CompressionOptions,
  TestApplication,
  TestResponse,
};

// IRequest
// We Omit properties that might conflict with FastifyRequest augmentation
// specifically files and formData from @fastify/multipart
export interface IRequest extends Omit<
  FastifyRequest,
  "files" | "formData" | "file" | "saveRequestFiles"
> {
  // Request data straight off the wire. These stay loose on purpose: handlers
  // and middleware read them freely (`req.body.name`, `req.user.role`), and
  // typed access goes through @Body(), @Query(), @Param() DTOs and @User().
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  headers: any;
  /** Set by the authentication handler (`useAuthentication`). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user?: any;

  // @fastify/multipart's request helpers, typed loosely here so the package
  // stays an optional dependency.
  formData?: () => Promise<FormData>;
  file?: MultipartFile;
  files?: MultipartFile[];
  saveRequestFiles?: (
    options?: Record<string, unknown>,
  ) => Promise<MultipartFile[]>;

  /** Resolved handler arguments, cached per request. Internal. */
  _argsCache?: Map<string, unknown[]>;
}

// IResponse
export interface IResponse extends FastifyReply {}

// ParamMetaOptions
export interface ParamMetaOptions {
  index: number;
  key: string;
  name: string;
  required: boolean;
  validate: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  dataType: any;
  validatorClass: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  schema?: any;
  type:
    | "route:param"
    | "route:query"
    | "route:body"
    | "route:header"
    | "route:user"
    | "route:session"
    | "route:file"
    | "route:files";
}

export interface ParamMetaFilesOptions {
  index: number;
  type: "route:files";
  files: MultipartFile[];
  fieldName: string;
}

// Method Param Meta options
export interface MethodParamMeta {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  request: any[];
  params: ParamMetaOptions[];
  query: ParamMetaOptions[];
  body: ParamMetaOptions[];
  headers: ParamMetaOptions[];
  currentUser: ParamMetaOptions[];
  session?: ParamMetaOptions[];
  swagger?: OpenApiUiOptions;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  file?: any[];
  files?: ParamMetaFilesOptions[];
}

export interface IRoute {
  url: string;
  method: string;
  controller: string;
}

export type FuncRoute = {
  handler: Function;
  /** Middleware classes or instances, resolved when routes are mapped. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  middlewares: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- internal router metadata
  schema: any;
  /** Set by `.authorized()`: the `@Authorized` options for this route. */
  authorize?: { name?: string; [key: string]: unknown };
  /** Set by `.public()`: skip the `useAuthorization` default. */
  public?: boolean;
  /** Set by `.rateLimit()`: this route's own limit, or `false` for none. */
  rateLimit?: RouteRateLimitOptions | false;
};

/**
 * Options for `useStaticFiles()`, passed to `@fastify/static`. The common ones
 * are typed; see its README for the rest.
 */
export type StaticFileOptions = {
  /** Folder (or folders) to serve. Absolute, or relative to the working directory. */
  root: string | string[];
  /** URL prefix, e.g. `"/static/"`. Defaults to `"/"`. */
  prefix?: string;
  [option: string]: unknown;
};
