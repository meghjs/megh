/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { FastifyRequest, FastifyReply } from "fastify";
import { MultipartFile } from "../http/multipart";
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

/**
 * The request that handlers, middleware and authentication receive: Fastify's
 * request, with loosely typed input and Megh's file fields.
 */
// We Omit properties that might conflict with FastifyRequest augmentation
// specifically files and formData from @fastify/multipart
export interface HttpRequest extends Omit<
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

/** The reply handlers and middleware receive: Fastify's reply. */
export interface HttpReply extends FastifyReply {}

/** @deprecated Use {@link HttpRequest}. Removed in 1.0. */
export interface IRequest extends HttpRequest {}

/** @deprecated Use {@link HttpReply}. Removed in 1.0. */
export interface IResponse extends HttpReply {}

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
