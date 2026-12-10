/**
 * Router metadata shapes. Internal: not exported from the package.
 */
import type { RouteRateLimitOptions } from "../security/rate-limit";
import type { MultipartFile } from "../http/multipart";
import type { OpenApiUiOptions } from "../openapi/openapi";

// ParamMetaOptions
export interface ParamMetaOptions {
  index: number;
  key: string;
  name: string;
  required: boolean;
  validate: boolean;
  dataType: any;
  validatorClass: boolean;
  /** Schema-based validation: `dataType` is a Standard Schema, not a class. */
  standardSchema?: boolean;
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
  request: any[];
  params: ParamMetaOptions[];
  query: ParamMetaOptions[];
  body: ParamMetaOptions[];
  headers: ParamMetaOptions[];
  currentUser: ParamMetaOptions[];
  session?: ParamMetaOptions[];
  swagger?: OpenApiUiOptions;
  file?: any[];
  files?: ParamMetaFilesOptions[];
}

export type FuncRoute = {
  handler: Function;
  /** Middleware classes or instances, resolved when routes are mapped. */
  middlewares: any[];
  schema: any;
  /** Set by `.authorized()`: the `@Authorized` options for this route. */
  authorize?: { name?: string; [key: string]: unknown };
  /** Set by `.public()`: skip the `useAuthorization` default. */
  public?: boolean;
  /** Set by `.rateLimit()`: this route's own limit, or `false` for none. */
  rateLimit?: RouteRateLimitOptions | false;
};
