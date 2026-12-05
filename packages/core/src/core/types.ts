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

// IRequest
// We Omit properties that might conflict with FastifyRequest augmentation
// specifically files and formData from @fastify/multipart
export interface IRequest extends Omit<
  FastifyRequest,
  "files" | "formData" | "file" | "saveRequestFiles"
> {
  params: any;
  query: any;
  body: any;
  headers: any;
  user?: any;

  // Multipart extensions overriding default fastify-multipart types
  // We treat them as optional properties for our framework logic
  formData?: any;
  file?: MultipartFile;
  files?: MultipartFile[];

  // saveRequestFiles comes from @fastify/multipart augmentation.
  // We declare it here to ensure it's available.
  // It returns Promise<SavedMultipartFile[]> usually.
  // We use 'any' or strict type if known.
  saveRequestFiles?: (options?: any) => Promise<MultipartFile[]>;

  // Add _argsCache definition to avoid casting to any in code
  _argsCache?: Map<string, any[]>;
}

// IResponse
export interface IResponse extends FastifyReply {}

export type StaticFileOptions = {
  path?: string;
  prefix?: string;
};
