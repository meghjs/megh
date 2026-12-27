/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */

import {
  PARAM_META_KEY,
  QUERY_META_KEY,
  REQUEST_BODY_META_KEY,
  REQUEST_HEADER_META_KEY,
  REQUEST_USER_META_KEY,
  REQUEST_SESSION_META_KEY,
} from "../common/container";
import { getDataType, isClassValidatorClass } from "../common/helpers";
import { isMeghValidatorClass } from "../validator/metadata";
import {
  isStandardSchema,
  type StandardSchemaV1,
} from "../validator/standard-schema";

type ParameterOptions = {
  required?: boolean;
  validate?: boolean;
  /**
   * The parameter's type. Only needed when the compiler does not emit
   * decorator metadata (tsx, esbuild, SWC), e.g. `@Body({ type: CreateUserDto })`.
   */
  type?: any;
  /**
   * Schema-based validation: a Standard Schema (Zod, Valibot, ArkType, ...)
   * to validate the value with, instead of a DTO class. On `@Body()`,
   * `@Query()`, `@Param()` and `@Header()`, for the whole object or one key:
   * `@Body(schema)`, `@Body("email", schema)`, `@Param("id", schema)`.
   * The handler gets the schema's output; with a key, only that value.
   */
  schema?: StandardSchemaV1;
};

/** Where a parameter decorator accepts a schema (`@Body(schema)`). */
type KeyOrOptions = string | ParameterOptions | StandardSchemaV1;

/**
 * Best-effort parameter names from the function source. Only used for
 * diagnostics, so any failure yields an empty list.
 */
function readParameterNames(fn: unknown): string[] {
  try {
    if (typeof fn !== "function") return [];
    const src = Function.prototype.toString.call(fn);
    const open = src.indexOf("(");
    if (open === -1) return [];
    let depth = 0;
    let close = -1;
    for (let i = open; i < src.length; i++) {
      const ch = src[i];
      if (ch === "(" || ch === "{" || ch === "[") depth++;
      else if (ch === ")" || ch === "}" || ch === "]") {
        depth--;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close === -1) return [];
    const names: string[] = [];
    let current = "";
    depth = 0;
    for (const ch of src.slice(open + 1, close)) {
      if (ch === "(" || ch === "{" || ch === "[") depth++;
      if (ch === ")" || ch === "}" || ch === "]") depth--;
      if (ch === "," && depth === 0) {
        names.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    if (current.trim() !== "") names.push(current);
    return names.map((n) => {
      const m = n
        .replace(/\/\*.*?\*\//gs, "")
        .trim()
        .match(/^(?:\.\.\.)?\s*([A-Za-z_$][\w$]*)/);
      return m ? m[1] : "";
    });
  } catch {
    return [];
  }
}

function createParamDecorator(
  type: string | symbol,
): (
  key?: KeyOrOptions,
  options?: ParameterOptions | StandardSchemaV1,
) => ParameterDecorator {
  return function (
    keyArg?: KeyOrOptions,
    optionsArg: ParameterOptions | StandardSchemaV1 = {},
  ): ParameterDecorator {
    let key: string | undefined;
    let options: ParameterOptions;
    if (isStandardSchema(keyArg)) {
      key = undefined;
      options = { schema: keyArg };
    } else if (keyArg !== null && typeof keyArg === "object") {
      key = undefined;
      options = keyArg as ParameterOptions;
    } else {
      key = keyArg as string | undefined;
      options = isStandardSchema(optionsArg)
        ? { schema: optionsArg }
        : (optionsArg as ParameterOptions);
    }
    const schema = options.schema;
    if (schema !== undefined) {
      if (!isStandardSchema(schema)) {
        throw new Error(
          "[Megh] The `schema` option needs a Standard Schema (Zod, Valibot, ArkType, ...).",
        );
      }
      if (
        type !== "route:body" &&
        type !== "route:query" &&
        type !== "route:param" &&
        type !== "route:header"
      ) {
        throw new Error(
          "[Megh] Schema-based validation is supported on @Body(), @Query(), @Param() and @Header().",
        );
      }
      if (options.type !== undefined) {
        throw new Error(
          "[Megh] Pass either `type` (a DTO class) or `schema`, not both.",
        );
      }
    }
    return function (target: any, propertyKey: any, parameterIndex: number) {
      let metaKey: string | symbol;
      switch (type) {
        case "route:param":
          metaKey = PARAM_META_KEY;
          break;
        case "route:query":
          metaKey = QUERY_META_KEY;
          break;
        case "route:body":
          metaKey = REQUEST_BODY_META_KEY;
          break;
        case "route:user":
          metaKey = REQUEST_USER_META_KEY;
          break;
        case "route:header":
          metaKey = REQUEST_HEADER_META_KEY;
          break;
        case "route:session":
          metaKey = REQUEST_SESSION_META_KEY;
          break;
        default:
          throw new Error(`Unknown param decorator type: ${String(type)}`);
      }

      const existingParams =
        Reflect.getMetadata(metaKey, target, propertyKey) || [];

      const paramNames = readParameterNames(
        propertyKey !== undefined ? target?.[propertyKey] : target,
      );
      // design:paramtypes is missing under tsx / esbuild / SWC without
      // decorator metadata. The router fails at boot for a @Body() or
      // @Query() that needs it (see assertParamTypes).
      const hasParamTypes = Reflect.hasMetadata(
        "design:paramtypes",
        target,
        propertyKey,
      );
      const parameterTypes: unknown[] =
        Reflect.getMetadata("design:paramtypes", target, propertyKey) || [];
      if (schema !== undefined) {
        // Schema-based: the schema validates and decides what's required.
        existingParams.push({
          index: parameterIndex,
          key: typeof key === "string" ? key : "all",
          name: paramNames[parameterIndex],
          required: options.required ?? false,
          validate: true,
          dataType: schema,
          validatorClass: true,
          standardSchema: true,
          schema: null,
          type,
          missingType: false,
        });
        Reflect.defineMetadata(metaKey, existingParams, target, propertyKey);
        return;
      }
      const paramDataType = options.type ?? parameterTypes[parameterIndex];
      const validatorClass =
        isClassValidatorClass(paramDataType as any) ||
        isMeghValidatorClass(paramDataType);
      existingParams.push({
        index: parameterIndex,
        key: typeof key === "string" ? key : "all",
        name: paramNames[parameterIndex],
        required: options.required ?? true,
        validate: options.validate ?? true,
        dataType: getDataType(paramDataType),
        validatorClass,
        // Filled in by the router when the route is registered, once every
        // nested DTO class is defined.
        schema: null,
        type,
        missingType: options.type === undefined && !hasParamTypes,
      });
      Reflect.defineMetadata(metaKey, existingParams, target, propertyKey);
    };
  };
}

export const Param = createParamDecorator("route:param");
export const Query = createParamDecorator("route:query");
export const Body = createParamDecorator("route:body");
export const Header = createParamDecorator("route:header");
export const AuthUser = createParamDecorator("route:user");
/**
 * The visitor's {@link MeghSession}. Needs `app.useSession()`.
 *
 *   @Post("/login")
 *   login(@Body() form: LoginForm, @Session() session: MeghSession) { ... }
 */
export const Session = createParamDecorator("route:session");

/**
 * Fail at boot when a route's `@Body()` or `@Query()` parameter has no type
 * because the compiler didn't emit decorator metadata. Without it the DTO
 * would silently go unvalidated.
 *
 * @internal
 */
export function assertParamTypes(
  prototype: object,
  method: string,
  className: string,
): void {
  for (const metaKey of [REQUEST_BODY_META_KEY, QUERY_META_KEY]) {
    const params: {
      missingType?: boolean;
      index: number;
      key: string;
      validate: boolean;
    }[] = Reflect.getMetadata(metaKey, prototype, method) || [];
    // A whole-body/query parameter that should be validated. Keyed ones
    // (`@Body("name")`) and `{ validate: false }` don't need a DTO class.
    const missing = params.find(
      (p) => p.missingType && p.key === "all" && p.validate !== false,
    );
    if (!missing) continue;
    const decorator =
      metaKey === REQUEST_BODY_META_KEY ? "@Body()" : "@Query()";
    throw new Error(
      `[Megh] ${className}.${method}: ${decorator} (parameter ${missing.index}) has no type, ` +
        "because decorator metadata wasn't emitted. Megh reads the DTO class from it to validate the request. " +
        "Enable \"emitDecoratorMetadata\" (with \"experimentalDecorators\") in tsconfig.json and compile with tsc, " +
        "megh serve or megh build; with SWC set jsc.transform.decoratorMetadata: true. tsx and esbuild can't emit it: " +
        `pass the type instead, e.g. ${decorator.replace("()", "({ type: MyDto })")}, ` +
        "or { validate: false } for an unvalidated value.",
    );
  }
}
