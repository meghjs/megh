/**
 * PROTOTYPE: a route handler generated at boot for routes that use none of
 * the per-request features (middleware, authentication, authorization, DTO
 * validation, files, sessions, @Redirect, @ResponseHeader).
 *
 * The generic handler in router.ts is one `async` function that checks every
 * feature flag on every request. The generated one contains only the steps
 * the route needs: no flag checks, no `async` wrapper (so no promise when the
 * controller method is synchronous), no `apply`, and a direct `reply.send`
 * for plain objects.
 *
 * Returns `null` when the route is not eligible; the caller keeps the
 * generic handler. `MEGH_FAST_HANDLER=0` turns the fast path off.
 */
import { autoCast, scalarHint } from "../common/utils/object-utils";
import { validateOrThrow } from "../http/validation";
import { BadRequestException } from "../common/exceptions";
import { isMeghValidatorClass } from "../validator/metadata";
import type { MethodParamMeta } from "./route-types";

export type FastHandlerInput = {
  ctrl: any;
  method: string;
  meta: MethodParamMeta;
  /** True when anything outside this prototype's scope applies. */
  needsGeneric: boolean;
  httpCode?: number;
  sendResult: (res: any, result: any, httpCode?: number) => any;
  /** The router's validators, one per `meta.body` entry (undefined = none). */
  bodyValidators: (((value: unknown) => any) | undefined)[];
  /** Turns validator issues into the 400 the router throws. */
  validationError: (errors: any) => Error;
};

export const FAST_HANDLER_ENABLED = process.env.MEGH_FAST_HANDLER !== "0";

export function buildFastHandler(
  input: FastHandlerInput,
): ((req: any, res: any) => any) | null {
  const { ctrl, method, meta, needsGeneric, httpCode, sendResult } = input;
  const m = meta as any;
  if (!FAST_HANDLER_ENABLED || needsGeneric) return null;
  if (
    m._needsFiles ||
    meta.query.some((q: any) => q.validatorClass) ||
    (meta.session?.length ?? 0) > 0
  ) {
    return null;
  }
  // One validated body parameter, checked by Megh's own validator. A
  // class-validator DTO (async transformAndValidate) keeps the generic path.
  const validated = meta.body
    .map((b, i) => ({ b, validate: input.bodyValidators[i] }))
    .filter(({ b }) => b.validatorClass);
  if (
    validated.length > 1 ||
    (validated.length === 1 &&
      !(validated[0].validate && isMeghValidatorClass(validated[0].b.dataType)))
  ) {
    return null;
  }

  // Everything the generated code refers to, passed in as `env`.
  const env: Record<string, any> = {
    ctrl,
    fn: ctrl[method],
    autoCast,
    validateOrThrow,
    validationError: input.validationError,
    // The same 400s validateOrThrow gives for a string rule.
    missing: (key: string, location: string) =>
      new BadRequestException([
        {
          path: key,
          location,
          constraints: [
            { constraint: "required", message: `${key} is required` },
          ],
        },
      ]),
    notString: (key: string, location: string) =>
      new BadRequestException([
        {
          path: key,
          location,
          constraints: [
            { constraint: "type", message: `${key} must be type string` },
          ],
        },
      ]),
    sendResult,
    httpCode,
  };
  const args: string[] = new Array(m._argCount).fill("undefined");
  const lines: string[] = [];
  let k = 0;
  const ref = (value: any) => {
    const name = `c${k++}`;
    env[name] = value;
    return `env.${name}`;
  };

  for (const p of meta.params) {
    const v = `a${p.index}`;
    if (p.key !== "all" && scalarHint(p.dataType) === "string") {
      // autoCast with a string hint returns the string unchanged.
      lines.push(`const ${v} = req.params[${JSON.stringify(p.key)}] ?? null;`);
      if ((p as any).required) {
        lines.push(
          `if (${v} === null || ${v} === "") throw env.missing(${JSON.stringify(p.key)}, "param");`,
        );
      }
    } else {
      const raw =
        p.key === "all"
          ? "{ ...req.params }"
          : `(req.params[${JSON.stringify(p.key)}] ?? null)`;
      lines.push(
        `const ${v} = env.autoCast(${raw}, ${ref(p.dataType)}, ${ref(p.schema)});`,
      );
      if ((p as any).required) {
        lines.push(
          `env.validateOrThrow({ [${JSON.stringify(p.key)}]: ${v} }, ` +
            `{ [${JSON.stringify(p.key)}]: { type: ${ref(p.dataType)} } }, { location: "param" });`,
        );
      }
    }
    args[p.index] = v;
  }

  for (const q of meta.query) {
    const v = `a${q.index}`;
    if (q.key !== "all" && scalarHint(q.dataType) === "string") {
      // A repeated key gives an array; autoCast would copy it unchanged.
      lines.push(`const ${v} = req.query[${JSON.stringify(q.key)}];`);
      if ((q as any).required) {
        const key = JSON.stringify(q.key);
        lines.push(
          `if (${v} === undefined || ${v} === null || ${v} === "") throw env.missing(${key}, "queryparam");`,
          `if (typeof ${v} !== "string") throw env.notString(${key}, "queryparam");`,
        );
      }
    } else {
      if ((q as any).required) return null;
      // Rare shapes keep the generic path through autoCast.
      const raw =
        q.key === "all" ? null : `req.query[${JSON.stringify(q.key)}]`;
      if (raw === null) return null;
      lines.push(
        `const ${v} = env.autoCast(${raw}, ${ref(q.dataType)}, ${ref(q.schema)});`,
      );
    }
    args[q.index] = v;
  }

  for (const b of meta.body) {
    args[b.index] =
      "(req.formData ? { ...req.body, ...req.formData } : req.body)";
  }
  // Validation runs after the param and query checks, as in the generic
  // handler. `vargs` are the controller arguments once it has passed.
  let validate = "";
  const vargs = [...args];
  if (validated.length === 1) {
    const i = validated[0].b.index;
    const fn = ref(validated[0].validate);
    vargs[i] = "v.value";
    validate = `
  const v = ${fn}(${args[i]});
  if (v !== null && typeof v === "object" && typeof v.then === "function") {
    return v.then((v) => {
      if (v.errors) throw env.validationError(v.errors);
      return tail(res${vargs.map((a) => ", " + a).join("")});
    });
  }
  if (v.errors) throw env.validationError(v.errors);`;
  }
  for (const u of meta.currentUser) args[u.index] = "req.user";
  for (const h of meta.headers) {
    args[h.index] =
      h.key === "all"
        ? "{ ...req.headers }"
        : `req.headers[${JSON.stringify(h.key)}]`;
  }
  for (const r of meta.request ?? []) args[r.index] = "req";

  // A plain object or array goes straight to reply.send; anything else
  // (HttpResult, views, streams, downloads, withStatus bodies) takes the
  // full sendResult path.
  const code = httpCode !== undefined ? `res.code(${Number(httpCode)});` : "";
  const params = args.map((_, i) => `p${i}`);
  const source = `
function plain(r) {
  return r !== null && typeof r === "object" &&
    (r.constructor === Object || Array.isArray(r)) &&
    r.download === undefined && r.pipe === undefined && r[STATUS] === undefined;
}
// Promises and non-plain results: the same steps as the generic handler.
async function finish(res, pending) {
  const r = await pending;
  if (!res.sent && plain(r)) { ${code} return res.send(r); }
  return env.sendResult(res, r, env.httpCode);
}
// Call the controller method and send what it returns.
function tail(res${params.map((p) => ", " + p).join("")}) {
  const r = env.fn.call(env.ctrl${params.map((p) => ", " + p).join("")});
  // Synchronous plain value: send it and return undefined, so Fastify
  // creates no promise for this request.
  if (plain(r) && !res.sent) { ${code} res.send(r); return; }
  return finish(res, r);
}
return function meghFastHandler(req, res) {
${lines.join("\n")}${validate}
  return tail(res${vargs.map((a) => ", " + a).join("")});
};`;
   
  const factory = new Function("env", "STATUS", source);
  return factory(env, Symbol.for("megh:http-status"));
}
