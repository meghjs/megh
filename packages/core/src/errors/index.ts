export * from "./http-exceptions";
export {
  /** @deprecated Use {@link ValidationException}, the same class. Removed in 1.0. */
  ValidationException as ValidationErrorException,
  /** @deprecated Use {@link InternalServerErrorException}, the same class. Removed in 1.0. */
  InternalServerErrorException as InternalErrorException,
} from "./http-exceptions";
export { Catch, UseFilters } from "./exception-filter";
export type {
  ErrorResponse,
  ErrorResponseBody,
  ErrorContext,
  ExceptionFilter,
  ErrorHandlerFunction,
  ExceptionFilterLike,
} from "./exception-filter";
export {
  MeghErrorHandler,
  defaultErrorResponse,
  defaultErrorLogger,
} from "./error-handler";
export type { ErrorLogger, ErrorHandlerOptions } from "./error-handler";
