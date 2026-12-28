/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 *
 * Schema-based validation: any library that implements Standard Schema
 * (https://standardschema.dev): Zod, Valibot, ArkType and others. It is the
 * alternative to class-based DTOs: `@Body(CreateUser)` with a schema object
 * instead of a class. Megh doesn't depend on any of these libraries.
 */
import type {
  RequestValidationIssue,
  RequestValidationResult,
} from "../common/utils/validation-utils";

/** The Standard Schema v1 interface (copied from `@standard-schema/spec`). */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaV1.Props<Input, Output>;
}

export declare namespace StandardSchemaV1 {
  export interface Props<Input = unknown, Output = Input> {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => Result<Output> | Promise<Result<Output>>;
    readonly types?: Types<Input, Output> | undefined;
  }
  export type Result<Output> = SuccessResult<Output> | FailureResult;
  export interface SuccessResult<Output> {
    readonly value: Output;
    readonly issues?: undefined;
  }
  export interface FailureResult {
    readonly issues: ReadonlyArray<Issue>;
  }
  export interface Issue {
    readonly message: string;
    readonly path?: ReadonlyArray<PropertyKey | PathSegment> | undefined;
  }
  export interface PathSegment {
    readonly key: PropertyKey;
  }
  export interface Types<Input = unknown, Output = Input> {
    readonly input: Input;
    readonly output: Output;
  }
  export type InferInput<Schema extends StandardSchemaV1> = NonNullable<
    Schema["~standard"]["types"]
  >["input"];
  export type InferOutput<Schema extends StandardSchemaV1> = NonNullable<
    Schema["~standard"]["types"]
  >["output"];
}

/** Is `value` a Standard Schema (a Zod, Valibot or ArkType schema, ...)? */
export function isStandardSchema(value: unknown): value is StandardSchemaV1 {
  if (value === null) return false;
  if (typeof value !== "object" && typeof value !== "function") return false;
  const props = (value as any)["~standard"];
  return (
    props !== null &&
    typeof props === "object" &&
    props.version === 1 &&
    typeof props.validate === "function"
  );
}

function segmentKey(segment: PropertyKey | StandardSchemaV1.PathSegment) {
  return typeof segment === "object" && segment !== null
    ? segment.key
    : segment;
}

/**
 * Standard Schema issues in Megh's validation error shape: one entry per
 * path (dotted, `items.0.email`; `""` for the value itself) whose
 * `constraints` map the issue code (Zod's `code`, else `schema`) to its
 * message.
 *
 * @internal
 */
export function toValidationIssues(
  issues: ReadonlyArray<StandardSchemaV1.Issue>,
): RequestValidationIssue[] {
  const byPath = new Map<string, Record<string, string>>();
  for (const issue of issues) {
    const path = (issue.path ?? []).map((s) => String(segmentKey(s))).join(".");
    let constraints = byPath.get(path);
    if (!constraints) {
      constraints = {};
      byPath.set(path, constraints);
    }
    const code =
      typeof (issue as any).code === "string" ? (issue as any).code : "schema";
    let key = code;
    for (let n = 2; key in constraints; n++) key = `${code}_${n}`;
    constraints[key] = issue.message;
  }
  return [...byPath].map(([path, constraints]) => ({ path, constraints }));
}

function toResult<T>(
  result: StandardSchemaV1.Result<T>,
  input: unknown,
): RequestValidationResult<T> {
  if (result.issues) {
    return { value: input as T, errors: toValidationIssues(result.issues) };
  }
  return { value: result.value, errors: null };
}

/**
 * Validate `value` with a Standard Schema. On success `value` is the schema's
 * output (parsed, coerced, defaults applied); on failure `errors` lists every
 * issue in Megh's validation error shape. Returns synchronously unless the
 * schema validates asynchronously (async refinements).
 */
export function runSchemaValidation<S extends StandardSchemaV1>(
  schema: S,
  value: unknown,
):
  | RequestValidationResult<StandardSchemaV1.InferOutput<S>>
  | Promise<RequestValidationResult<StandardSchemaV1.InferOutput<S>>> {
  const result = schema["~standard"].validate(value);
  if (typeof (result as any)?.then === "function") {
    return (result as Promise<StandardSchemaV1.Result<any>>).then((r) =>
      toResult(r, value),
    );
  }
  return toResult(result as StandardSchemaV1.Result<any>, value);
}

/**
 * Validate `value` with a Standard Schema (Zod, Valibot, ArkType, ...),
 * outside a route:
 *
 *   const { value, errors } = await validateSchema(CreateUser, input);
 */
export async function validateSchema<S extends StandardSchemaV1>(
  schema: S,
  value: unknown,
): Promise<RequestValidationResult<StandardSchemaV1.InferOutput<S>>> {
  return runSchemaValidation(schema, value);
}

/** {@link runSchemaValidation}, for code that can't wait (config). Throws on an async schema. */
export function runSchemaValidationSync<S extends StandardSchemaV1>(
  schema: S,
  value: unknown,
  what: string,
): RequestValidationResult<StandardSchemaV1.InferOutput<S>> {
  const result = runSchemaValidation(schema, value);
  if (typeof (result as any).then === "function") {
    throw new Error(
      `[Megh] The schema for ${what} validates asynchronously; it must be synchronous here.`,
    );
  }
  return result as RequestValidationResult<StandardSchemaV1.InferOutput<S>>;
}

const jsonSchemas = new WeakMap<object, Record<string, any> | null>();

/**
 * The schema's input as an OpenAPI 3.0 JSON schema, for documentation, or
 * `undefined` when the library doesn't offer one (Standard JSON Schema:
 * `~standard.jsonSchema`, as Zod 4.2+ and ArkType do) or the schema can't be
 * represented (e.g. `z.custom()`).
 */
export function schemaToJsonSchema(
  schema: StandardSchemaV1,
): Record<string, any> | undefined {
  let cached: Record<string, any> | null | undefined = jsonSchemas.get(schema);
  if (cached === undefined) {
    cached = null;
    const converter = (schema["~standard"] as any).jsonSchema;
    if (converter && typeof converter.input === "function") {
      for (const target of ["openapi-3.0", "draft-07"]) {
        try {
          const json = converter.input({ target });
          if (json && typeof json === "object") {
            const { $schema: _ignored, ...rest } = json;
            cached = rest;
            break;
          }
        } catch {
          // Unsupported target or unrepresentable schema: try the next one.
        }
      }
    }
    jsonSchemas.set(schema, cached ?? null);
  }
  return cached ?? undefined;
}
