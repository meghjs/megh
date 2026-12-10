/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 *
 * Internal: documenting `@Query()` parameters as OpenAPI query parameters.
 *
 * Megh validates query DTOs itself, so routes get no Fastify `querystring`
 * schema (that would add a second validator with different errors). The
 * parameters ride on the route schema under {@link QUERY_PARAMS_EXTENSION}
 * and {@link applyQueryParamExtensions} moves them into place once the
 * document is generated.
 */
import type { ParameterObject } from "./openapi";
import { generateClassSchema } from "./swagger-schema";
import { schemaToJsonSchema } from "../validator/standard-schema";

export const QUERY_PARAMS_EXTENSION = "x-megh-query-parameters";

type QueryMeta = {
  index: number;
  key: string;
  required?: boolean;
  dataType?: unknown;
  validatorClass?: boolean;
  standardSchema?: boolean;
};

const PRIMITIVES = new Set(["string", "number", "integer", "boolean"]);

function isClass(value: unknown): value is Function {
  return typeof value === "function" && !!(value as Function).prototype;
}

/** A property schema as a Parameter Object; `description`/`example` move up a level. */
function toParameter(
  name: string,
  schema: any,
  required: boolean,
  location = "query",
): ParameterObject {
  const { description, example, ...rest } = schema ?? {};
  const param: ParameterObject = {
    name,
    in: location,
    // Path parameters are always required (OpenAPI).
    required: location === "path" ? true : required,
    schema: rest,
  };
  if (description !== undefined) param.description = description;
  if (example !== undefined) param.example = example;
  return param;
}

/**
 * Query parameters for a route's `@Query()` metadata: a whole-query DTO
 * (`@Query() q: Dto`) becomes one parameter per property, `@Query('key')`
 * one parameter.
 */
export function buildQueryParameters(query: QueryMeta[]): ParameterObject[] {
  const out: ParameterObject[] = [];
  const seen = new Set<string>();
  const add = (p: ParameterObject) => {
    if (seen.has(p.name)) return;
    seen.add(p.name);
    out.push(p);
  };

  // Parameter decorators run last to first; list them in signature order.
  const ordered = [...query].sort((a, b) => a.index - b.index);
  for (const q of ordered) {
    const type = q.dataType;
    if (q.standardSchema) {
      // Schema-based: documented from the schema's JSON schema, if any.
      const json = schemaToJsonSchema(type as any);
      if (q.key === "all") {
        const required: string[] = json?.required ?? [];
        for (const [name, prop] of Object.entries<any>(json?.properties ?? {}))
          add(toParameter(name, prop, required.includes(name)));
      } else {
        add(toParameter(q.key, json ?? { type: "string" }, !!q.required));
      }
      continue;
    }
    if (q.key === "all") {
      if (!q.validatorClass || !isClass(type)) continue;
      const schema = generateClassSchema(type, { inline: true });
      const required: string[] = schema.required ?? [];
      for (const [name, prop] of Object.entries<any>(schema.properties ?? {}))
        add(toParameter(name, prop, required.includes(name)));
      continue;
    }

    let schema: any;
    if (typeof type === "string" && PRIMITIVES.has(type)) schema = { type };
    else if (type === "array")
      schema = { type: "array", items: { type: "string" } };
    else if (q.validatorClass && isClass(type))
      schema = generateClassSchema(type, { inline: true });
    else schema = { type: "string" };

    const param = toParameter(q.key, schema, q.required ?? true);
    if (schema.type === "object") {
      param.style = "deepObject";
      param.explode = true;
    }
    add(param);
  }
  return out;
}

/**
 * Parameters for schema-based `@Param()` / `@Header()` metadata: a whole-object
 * schema gives one parameter per property, a keyed one that parameter. Only
 * schemas the library can turn into JSON Schema are documented.
 */
export function buildSchemaParameters(
  metas: QueryMeta[],
  location: "path" | "header",
): ParameterObject[] {
  const out: ParameterObject[] = [];
  const ordered = metas
    .filter((m) => m.standardSchema)
    .sort((a, b) => a.index - b.index);
  for (const m of ordered) {
    const json = schemaToJsonSchema(m.dataType as any);
    if (!json) continue;
    if (m.key === "all") {
      const required: string[] = json.required ?? [];
      for (const [name, prop] of Object.entries<any>(json.properties ?? {}))
        out.push(toParameter(name, prop, required.includes(name), location));
    } else {
      out.push(toParameter(m.key, json, !!m.required, location));
    }
  }
  return out;
}

/**
 * `@fastify/swagger` `transformObject` hook: add every route's
 * {@link QUERY_PARAMS_EXTENSION} to the operation's `parameters`. A query
 * parameter already documented (e.g. through `@OpenApi({ query })`) wins.
 */
function isGuessedPathParam(p: any): boolean {
  const schema = p?.schema ?? {};
  const keys = Object.keys(schema);
  return keys.length === 0 || (keys.length === 1 && schema.type === "string");
}

export function applyQueryParamExtensions<T = any>(document: T): T {
  const paths = (document as any)?.paths;
  if (!paths || typeof paths !== "object") return document;

  for (const pathItem of Object.values<any>(paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;
    for (const operation of Object.values<any>(pathItem)) {
      if (!operation || typeof operation !== "object") continue;
      const ext: ParameterObject[] | undefined =
        operation[QUERY_PARAMS_EXTENSION];
      if (!ext) continue;
      delete operation[QUERY_PARAMS_EXTENSION];

      const params: any[] = (operation.parameters ??= []);
      for (const p of ext) {
        const at = params.findIndex(
          (x) => x?.in === p.in && x?.name === p.name,
        );
        if (at === -1) params.push(structuredClone(p));
        // A path parameter @fastify/swagger only guessed from the URL
        // (plain string) takes the schema's shape.
        else if (p.in === "path" && isGuessedPathParam(params[at]))
          params[at] = structuredClone(p);
      }
    }
  }
  return document;
}
