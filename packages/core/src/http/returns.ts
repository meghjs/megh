/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 *
 * `@Returns(Dto)`: send only the fields a response DTO declares.
 *
 * The DTO is read once, when the route is registered, into a list of fields
 * ({@link compileReturns}). A request then copies those fields and nothing
 * else, so a field nobody declared can't reach the client. The decorators may
 * be Megh's or class-validator's and class-transformer's.
 */
import type { PaginatedType } from "../openapi/responses";
import type { SchemaClass } from "../openapi/openapi";
import { PAGINATED_ITEM } from "../collection/pagination";
import { SystemUseError } from "../common/exceptions/system-exception";
import { InertiaResult } from "../inertia/result";
import { internalLogger } from "../observability/internal-logger";
import {
  getRegisteredSchemaProperties,
  getTransformerProperties,
  getTransformerStorage,
} from "../openapi/schema-properties";
import {
  findExposeRule,
  findTransformRules,
  findTypeRule,
  getExcludedProperties,
  getExposedProperties,
  getStrategy,
  getTransformedProperties,
  getValidationRules,
  TransformationType,
  type Discriminator,
  type ExposeOptions,
  type TransformRule,
  type TypeRule,
} from "../validator/metadata";
import { classValidatorRules } from "../validator/optional-libs";
import { ViewResult } from "../view/result";
import {
  Accepted,
  ContentResult,
  Created,
  FileResult,
  HTTP_STATUS_KEY,
  HttpResult,
  JsonResult,
  Ok,
  OkStream,
  withStatus,
} from "./results";

const log = internalLogger("router");

const RETURNS_META_KEY = Symbol.for("megh:returns");
const TO_PLAIN = TransformationType.CLASS_TO_PLAIN;

/** What `@Returns` accepts: a DTO class, `[Class]` or `Paginated(Class)`. */
export type ReturnsType = SchemaClass | readonly [SchemaClass] | PaginatedType;

/**
 * Send only the fields `type` declares, and document it as the route's
 * success response. Pass a DTO class, `[Dto]` for an array or
 * `Paginated(Dto)` for a page.
 *
 * ```ts
 * class UserDto {
 *   @Expose() id!: number;
 *   @Expose() name!: string;
 *   @Type(() => PostDto) posts!: PostDto[];
 * }
 *
 * @Get('/:id')
 * @Returns(UserDto)
 * show(@Param('id') id: number) {
 *   return this.users.findOrFail(id); // password_hash is not sent
 * }
 * ```
 *
 * A field is declared by `@Expose()`, `@Type()`, `@Transform()`,
 * `@OpenApiProperty()` or a validation decorator; `@Exclude()` wins over all
 * of them. Values are filtered, not validated. Errors, views, files, streams
 * and redirects are sent as they are.
 *
 * A nested object needs `@Type(() => Dto)`. Use `@Type(() => Object)` to send
 * one whole, such as a JSON column.
 */
export function Returns(type: ReturnsType): MethodDecorator {
  return (target, propertyKey) => {
    // Wrapped, so that an undefined class (a circular import) is reported.
    Reflect.defineMetadata(RETURNS_META_KEY, { type }, target, propertyKey);
  };
}

/** The `@Returns` type of a controller method, if it has one. */
export function declaredReturns(
  prototype: object,
  method: string,
): { type: ReturnsType } | undefined {
  return Reflect.getMetadata(RETURNS_META_KEY, prototype, method);
}

// ---------------------------------------------------------------------------
// Reading the DTO
// ---------------------------------------------------------------------------

/** How a field's value is sent. */
type FieldType =
  /** No class known: scalars and arrays of them; an object is refused. */
  | { kind: "untyped" }
  /** `@Type(() => Object)`: anything, as it is. */
  | { kind: "open" }
  | { kind: "scalar"; convert: (value: unknown) => unknown }
  | { kind: "class"; shape: ClassShape }
  | {
      kind: "discriminated";
      property: string;
      shapes: Map<unknown, ClassShape>;
      fallback: FieldType;
    };

type Field = {
  property: string;
  /** The key in the response: `@Expose({ name })`, else the property. */
  key: string;
  /** A getter on the DTO computes it. */
  getter: boolean;
  transforms: Pick<TransformRule, "transformFn">[];
  type: FieldType;
};

type ClassShape = { cls: Function; fields: Field[] };

const UNTYPED: FieldType = { kind: "untyped" };
const isGrouped = (rule: ExposeOptions | undefined) => !!rule?.groups?.length;

/** The rules on `cls`, from Megh's decorators and class-transformer's. */
function rulesOf(cls: Function) {
  const ct = getTransformerStorage();
  return {
    exposed: new Set<string>([
      ...getExposedProperties(cls, TO_PLAIN),
      ...(ct?.getExposedProperties(cls, TO_PLAIN) ?? []),
    ]),
    excluded: new Set<string>([
      ...getExcludedProperties(cls, TO_PLAIN),
      ...(ct?.getExcludedProperties(cls, TO_PLAIN) ?? []),
    ]),
    onlyExposed:
      getStrategy(cls) === "excludeAll" ||
      ct?.getStrategy(cls) === "excludeAll",
    expose: (property: string): ExposeOptions | undefined =>
      findExposeRule(cls, property) ??
      ct?.findExposeMetadata(cls, property)?.options,
    type: (property: string): TypeRule | undefined =>
      findTypeRule(cls, property) ?? ct?.findTypeMetadata(cls, property),
    transforms: (property: string): Pick<TransformRule, "transformFn">[] => [
      ...findTransformRules(cls, property, TO_PLAIN),
      ...(ct?.findTransformMetadatas(cls, property, TO_PLAIN) ?? []).filter(
        (rule: TransformRule) => !rule.options?.groups?.length,
      ),
    ],
  };
}

/** The properties of `cls` a response may contain. */
function declaredProperties(
  cls: Function,
  rules: ReturnType<typeof rulesOf>,
): string[] {
  const openApi = (property: string) =>
    Reflect.getMetadata("property:openapi", cls.prototype, property);
  const names = new Set<string>(rules.exposed);
  if (!rules.onlyExposed) {
    for (const rule of [
      ...getValidationRules(cls),
      ...classValidatorRules(cls),
    ])
      if (typeof rule.propertyName === "string") names.add(rule.propertyName);
    for (const name of [
      ...getTransformedProperties(cls),
      ...getTransformerProperties(cls),
    ])
      if (rules.type(name) || rules.transforms(name).length) names.add(name);
    for (const name of getRegisteredSchemaProperties(cls))
      if (!openApi(name)?.exclude) names.add(name);
  }
  return [...names].filter((name) => {
    if (rules.excluded.has(name) || openApi(name)?.writeOnly) return false;
    // `toClassOnly` is for requests, and Megh has no groups to match.
    const expose = rules.expose(name);
    return !expose || (rules.exposed.has(name) && !isGrouped(expose));
  });
}

/** Built-in types: a value of one is sent as JSON does, or needs `@Type`. */
const BUILT_INS = new Set<unknown>([
  Object,
  Array,
  Map,
  Set,
  Date,
  Promise,
  Symbol,
  BigInt,
  Function,
  ArrayBuffer,
]);
const isBinaryType = (type: Function) =>
  type.prototype instanceof Object.getPrototypeOf(Uint8Array);

/** Convert what `@Type(() => Number)` and the like name; dates stay dates. */
const converter =
  (to: (value: unknown) => unknown) =>
  (value: unknown): unknown =>
    typeof value === "object" ? value : to(value);
const CONVERTERS = new Map<unknown, FieldType>(
  [String, Number, Boolean].map((to) => [
    to,
    { kind: "scalar", convert: converter(to) },
  ]),
);

function accessorOf(cls: Function, property: string): boolean {
  for (
    let proto = cls.prototype;
    proto && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto)
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, property);
    if (descriptor) return !!descriptor.get;
  }
  return false;
}

/** `where` names the route, and `label` how the DTO is reached from it. */
function compileClass(
  cls: Function,
  where: string,
  label: string,
  seen: Map<Function, ClassShape>,
): ClassShape {
  const known = seen.get(cls);
  if (known) return known;
  const shape: ClassShape = { cls, fields: [] };
  seen.set(cls, shape); // before its fields: a DTO may contain itself

  const rules = rulesOf(cls);
  const properties = declaredProperties(cls, rules);
  if (properties.length === 0) {
    throw new SystemUseError(
      `[Megh] ${where}: ${label} has no declared fields, so the response would be empty. ` +
        "Add @Expose() (or a validation decorator such as @IsString()) to each field to send. " +
        "For a model, write a response DTO.",
    );
  }
  for (const property of properties) {
    shape.fields.push({
      property,
      key: rules.expose(property)?.name ?? property,
      getter: accessorOf(cls, property),
      transforms: rules.transforms(property),
      type: fieldType(cls, property, rules.type(property), where, seen),
    });
  }
  return shape;
}

function fieldType(
  cls: Function,
  property: string,
  rule: TypeRule | undefined,
  where: string,
  seen: Map<Function, ClassShape>,
): FieldType {
  const label = `${cls.name}.${property}`;
  const nested = (type: Function): FieldType => {
    if (BUILT_INS.has(type) || isBinaryType(type)) return UNTYPED;
    // A value class such as Decimal sends what its toJSON() returns.
    if (typeof type.prototype?.toJSON === "function") {
      const rules = rulesOf(type);
      if (declaredProperties(type, rules).length === 0) return UNTYPED;
    }
    return {
      kind: "class",
      shape: compileClass(type, where, `${label} is ${type.name}, which`, seen),
    };
  };

  let explicit: unknown;
  try {
    explicit = rule?.typeFunction?.({ newObject: {}, object: {}, property });
  } catch {
    // It depends on the value; an object in this field is then refused.
  }
  const type =
    typeof explicit === "function"
      ? explicit
      : Reflect.getMetadata("design:type", cls.prototype, property);

  let result: FieldType = UNTYPED;
  if (explicit === Object) result = { kind: "open" };
  else if (CONVERTERS.has(type)) {
    // Only an explicit @Type converts; a plain annotation describes.
    result = type === explicit ? CONVERTERS.get(type)! : UNTYPED;
  } else if (typeof type === "function") result = nested(type);

  const discriminator: Discriminator | undefined = rule?.options?.discriminator;
  if (!discriminator?.property || !discriminator.subTypes) return result;
  return {
    kind: "discriminated",
    property: discriminator.property,
    shapes: new Map(
      discriminator.subTypes.map(({ name, value }) => [
        name,
        compileClass(value, where, `${label} is ${value.name}, which`, seen),
      ]),
    ),
    fallback: result,
  };
}

// ---------------------------------------------------------------------------
// Filtering a value
// ---------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object";

/** Dates and binary data: sent as JSON sends them, with no fields to drop. */
const isAtomic = (value: object) =>
  value instanceof Date || ArrayBuffer.isView(value);

/** The value as JSON sees it, so a model's `hidden` still applies. */
function jsonValue(value: unknown): unknown {
  if (!isObject(value) || isAtomic(value)) return value;
  return typeof value.toJSON === "function" ? value.toJSON() : value;
}

function filterValue(input: unknown, type: FieldType, label: string): unknown {
  if (type.kind === "open") return input;
  const value = jsonValue(input);
  if (typeof value === "function") return undefined;
  if (value === null || value === undefined) return value;
  if (Array.isArray(value) || value instanceof Set)
    return Array.from(value, (item) => filterValue(item, type, label));
  if (type.kind === "scalar") {
    if (!isObject(value) || isAtomic(value)) return type.convert(value);
  }
  if (!isObject(value) || isAtomic(value)) return value;
  if (value instanceof Map) {
    return Object.fromEntries(
      Array.from(value, ([k, v]) => [k, filterValue(v, type, label)]),
    );
  }
  if (type.kind === "class") return filterObject(value, type.shape);
  if (type.kind === "discriminated") {
    const name = value[type.property];
    const shape = type.shapes.get(name);
    if (!shape) return filterValue(value, type.fallback, label);
    return { [type.property]: name, ...filterObject(value, shape) };
  }
  throw new SystemUseError(
    `[Megh] ${label} holds an object, but @Returns doesn't know which of its fields to send. ` +
      `Add @Type(() => SomeDto) to ${label}, or @Type(() => Object) to send it whole.`,
  );
}

function filterObject(
  source: Record<string, unknown>,
  { cls, fields }: ClassShape,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let self: object | undefined;
  for (const field of fields) {
    let value: unknown;
    if (field.getter) {
      self ??= source instanceof cls ? source : instanceFor(cls, source);
      value = (self as Record<string, unknown>)[field.property];
    } else {
      value = source[field.property];
      if (value === undefined && field.key !== field.property)
        value = source[field.key];
    }
    for (const { transformFn } of field.transforms) {
      value = transformFn({
        value,
        key: field.property,
        obj: source,
        type: TO_PLAIN,
        options: {},
      });
    }
    const sent = filterValue(
      value,
      field.type,
      `${cls.name}.${field.property}`,
    );
    if (sent !== undefined) out[field.key] = sent;
  }
  return out;
}

/** What a DTO's getters see as `this`: the returned object's fields. */
function instanceFor(cls: Function, source: Record<string, unknown>): object {
  const self = Object.create(cls.prototype);
  for (const key of Object.keys(source)) {
    if (accessorOf(cls, key)) continue;
    Object.defineProperty(self, key, {
      value: source[key],
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return self;
}

// ---------------------------------------------------------------------------
// Filtering a route's result
// ---------------------------------------------------------------------------

/** A result with its body filtered; status and headers are the original's. */
class FilteredResult extends HttpResult {
  constructor(
    readonly statusCode: number,
    headers: Record<string, string>,
    readonly body: unknown,
  ) {
    super();
    Object.assign(this.headers, headers);
  }
}

const isError = (status: number) => status >= 400;

/** Streams, downloads and web responses: the router sends them itself. */
const isRaw = (value: Record<string, unknown>) =>
  isAtomic(value) ||
  !!value.download ||
  !!value.pipe ||
  typeof value.getReader === "function" ||
  (typeof Response !== "undefined" && value instanceof Response);

/**
 * Read a `@Returns` type into the function that filters what the route
 * returns. Throws when the type has no declared fields; `where` names the
 * route in that error. `status` is the status the reply has so far.
 */
export function compileReturns(
  type: ReturnsType,
  where: string,
): (result: unknown, status: number) => unknown {
  const paginated = isObject(type) && PAGINATED_ITEM in type;
  const item = Array.isArray(type)
    ? type[0]
    : paginated
      ? (type as PaginatedType)[PAGINATED_ITEM]
      : type;
  if (typeof item !== "function" || !item.prototype) {
    throw new SystemUseError(
      `[Megh] ${where}: @Returns expects a DTO class, [Class] or Paginated(Class), got ${item === undefined ? "undefined. Check for a circular import" : typeof item}.`,
    );
  }
  const shape = compileClass(item, where, `@Returns(${item.name})`, new Map());
  const itemType: FieldType = { kind: "class", shape };

  let warned = false;
  const filter = (input: unknown): unknown => {
    const value = jsonValue(input);
    if (paginated && isObject(value) && !Array.isArray(value)) {
      if (isObject(value.data)) {
        const page: Record<string, unknown> = {
          data: filterValue(value.data, itemType, item.name),
        };
        if (value.meta !== undefined) page.meta = value.meta;
        return page;
      }
    }
    const sent = filterValue(value, itemType, item.name);
    if (
      !warned &&
      isObject(sent) &&
      !Array.isArray(sent) &&
      Object.keys(sent).length === 0
    ) {
      warned = true;
      log.warn(
        `${where} returned an object with none of the fields of ${item.name}, so an empty object was sent. ` +
          "Return the value itself or Results.Ok(value), and use Paginated(Dto) for a page.",
      );
    }
    return sent;
  };

  return (result, status) => {
    if (!isObject(result)) return result;
    if (result instanceof ViewResult || result instanceof InertiaResult)
      return result;

    if (result instanceof HttpResult) {
      if (isError(result.statusCode)) return result;
      if (
        result instanceof FileResult ||
        result instanceof OkStream ||
        result instanceof ContentResult
      )
        return result;
      let body: unknown;
      if (result instanceof JsonResult)
        body = JSON.stringify(filter(result.value));
      else if (
        result instanceof Ok ||
        result instanceof Created ||
        result instanceof Accepted
      ) {
        if (result.data === undefined) return result;
        body = { data: filter(result.data) };
      } else {
        // An HttpResult class of the app's own.
        body = result.body;
        if (!isObject(body) || isRaw(body)) return result;
        body = filter(body);
      }
      return new FilteredResult(result.statusCode, result.headers, body);
    }

    if (isRaw(result)) return result;
    const own = (result as { [HTTP_STATUS_KEY]?: number })[HTTP_STATUS_KEY];
    if (isError(own ?? status) || own === 204) return result;
    const sent = filter(result);
    // An object whose toJSON() gives a scalar has no fields to drop.
    if (!isObject(sent)) return result;
    return own === undefined ? sent : withStatus(sent, own);
  };
}
