/**
 * Router metadata shapes. Internal: not exported from the package.
 */
import type { InterceptorLike } from "../http/interceptor";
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
  /** Middleware classes or instances running before authentication. */
  beforeAuthMiddlewares?: any[];
  /** Middleware classes or instances running after authentication. */
  middlewares: any[];
  /** Interceptor classes or instances, outermost first. */
  interceptors?: InterceptorLike[];
  schema: any;
  /** Set by `.authenticate()`: named authentication scheme(s) to try. */
  authenticate?: string[];
  /** Set by `.authorized()`: the `@Authorized` options for this route. */
  authorize?: { name?: string; [key: string]: unknown };
  /** Set by `.public()`: opt out of default authorization (and optionally authn). */
  public?: boolean | { skipAuth?: boolean };
  /** Set by `.rateLimit()`: this route's own limit, or `false` for none. */
  rateLimit?: RouteRateLimitOptions | false;
};
