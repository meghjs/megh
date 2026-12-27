/**
 * Route handlers generated at boot.
 *
 * The generic handler in router.ts is one `async` function that checks every
 * feature flag on every request. A generated handler holds only the steps its
 * route needs, in the generic handler's order:
 *
 *   1. before-auth middleware → authentication → post-auth middleware → @Authorized  (async; only when used)
 *   2. map every argument, as `_mapArgs` does
 *   3. required param checks, query checks and validators, body validators
 *      (synchronous until a validator returns a promise)
 *   4. call the controller method, inside its interceptors, and send the result
 *
 * A route with no step 1 and no asynchronous validator gets a synchronous
 * handler: no promise is created for the request, and a plain object result
 * goes straight to `reply.send`.
 *
 * Multipart routes and file uploads keep the generic handler (`null` here).
 * `fastPath.enabled = false` (`MEGH_FAST_HANDLER=0`) turns generation off.
 */
import {
  autoCast,
  normalizeQueryDeep,
  scalarHint,
} from "../common/utils/object-utils";
import {
  ruleValidationError,
  validateOrThrow,
  type ValidateOptions,
} from "../http/validation";
import { transformAndValidate } from "../common/utils/validation-utils";
import { SystemUseError } from "../common/exceptions/system-exception";
import {
  ForbiddenException,
  UnauthorizedException,
} from "../errors/http-exceptions";
import { setRequestUser } from "../observability/request-context";
import { sessionOf } from "../http/session";
import { HttpResult, redirectTarget } from "../http/results";
import { fastPath } from "../common/utils/fast-path";
import type { InterceptorChain } from "../http/interceptor";
import type { MethodParamMeta } from "./route-types";

type Validator = ((value: unknown) => any) | undefined;
type Authorizer = { authorize(req: any, options: any): any };

export type FastHandlerInput = {
  ctrl: any;
  method: string;
  meta: MethodParamMeta;
  /** Multipart routes stay on the generic handler. */
  isMultipart: boolean;
  /** Feature, controller, and route middleware running before authentication. */
  beforeAuthMiddlewares?: { invoke(req: any, res: any): any }[];
  /** Post-auth global, feature, controller, and route middleware, resolved. */
  middlewares: { invoke(req: any, res: any): any }[];
  /** Authentication handlers tried in order (empty when none or skipAuth). */
  authentications: { authenticate(req: any): any }[];
  requireUser: boolean;
  /** @Authorized with no authorizer registered: every request is 403. */
  authMissing: boolean;
  featureAuth?: { inst: Authorizer; options: any } | null;
  classAuth: { inst: Authorizer; options: any } | null;
  methodAuth: { inst: Authorizer; options: any } | null;
  /** Runs the handler inside the route's interceptors, when it has any. */
  interceptors?: InterceptorChain;
  httpCode?: number;
  redirect?: { url: string; statusCode: number };
  responseHeaders?: Record<string, string>;
  /** The router's validators, one per `meta.query` / `meta.body` entry. */
  queryValidators: Validator[];
  bodyValidators: Validator[];
  /** Schema-based `@Param()` / `@Header()` validators (others `undefined`). */
  paramValidators?: Validator[];
  headerValidators?: Validator[];
  sendResult: (res: any, result: any, httpCode?: number) => any;
  /** `@Returns`: `sendResult` filters, so every result must go through it. */
  filtersResult?: boolean;
  /** Turns validator issues into the 400 the router throws. */
  validationError: (errors: any, value: unknown) => Error;
};

/** One entry of step 3 that needs the generic machinery. */
type Step =
  | {
      kind: "validate";
      index: number;
      validate: Validator;
      dataType: any;
    }
  | { kind: "required"; index: number; key: string; dataType: any };

const quote = (s: string) => JSON.stringify(s);

export function buildFastHandler(
  input: FastHandlerInput,
): ((req: any, res: any) => any) | null {
  const { ctrl, method, meta } = input;
  const m = meta as any;
  if (!fastPath.enabled || input.isMultipart || m._needsFiles) return null;

  // Everything the generated code refers to, passed in as `env`.
  const env: Record<string, any> = {
    ctrl,
    fn: ctrl[method],
    autoCast,
    normalizeQueryDeep,
    validateOrThrow,
    validationError: input.validationError,
    transformAndValidate,
    sendResult: input.sendResult,
    httpCode: input.httpCode,
    setRequestUser,
    Unauthorized: UnauthorizedException,
    Forbidden: ForbiddenException,
    session(req: any) {
      const session = sessionOf(req);
      if (!session) {
        throw new SystemUseError(
          "[Megh] @Session() needs sessions: call app.useSession() first.",
        );
      }
      return session;
    },
    // The same 400s validateOrThrow gives for a string rule.
    missing: (key: string, location: ValidateOptions["location"]) =>
      ruleValidationError([
        {
          path: key,
          location,
          constraints: [
            { constraint: "required", message: `${key} is required` },
          ],
        },
      ]),
    notString: (key: string, location: ValidateOptions["location"]) =>
      ruleValidationError([
        {
          path: key,
          location,
          constraints: [
            { constraint: "type", message: `${key} must be type string` },
          ],
        },
      ]),
  };
  let refs = 0;
  const ref = (value: any) => {
    const name = `c${refs++}`;
    env[name] = value;
    return `env.${name}`;
  };

  // ── 1. Before-auth middleware, authentication, post-auth middleware, authorization ──
  const prefix: string[] = [];
  (input.beforeAuthMiddlewares ?? []).forEach((mw) => {
    prefix.push(
      `request = (await ${ref(mw)}.invoke(request, res)) ?? request;`,
      "if (res.sent) return;",
    );
  });
  if (input.authentications.length === 1) {
    prefix.push(
      `{ const user = await ${ref(input.authentications[0])}.authenticate(request);`,
      "  if (res.sent) return;",
      "  if (user !== null && user !== undefined) env.setRequestUser(request, user); }",
    );
  } else if (input.authentications.length > 1) {
    prefix.push("{ let user;");
    input.authentications.forEach((authn, idx) => {
      if (idx === 0) {
        prefix.push(
          `  user = await ${ref(authn)}.authenticate(request);`,
          "  if (res.sent) return;",
        );
      } else {
        prefix.push(
          `  if (user === null || user === undefined) { user = await ${ref(authn)}.authenticate(request); if (res.sent) return; }`,
        );
      }
    });
    prefix.push(
      "  if (user !== null && user !== undefined) env.setRequestUser(request, user); }",
    );
  }
  input.middlewares.forEach((mw) => {
    prefix.push(
      `request = (await ${ref(mw)}.invoke(request, res)) ?? request;`,
      "if (res.sent) return;",
    );
  });
  if (input.requireUser) {
    prefix.push(
      "if (request.user == null) throw new env.Unauthorized(\"Unauthorized\");",
    );
  }
  if (input.authMissing) prefix.push("throw new env.Forbidden(\"Forbidden\");");
  for (const auth of [input.featureAuth, input.classAuth, input.methodAuth]) {
    if (!auth) continue;
    prefix.push(
      `{ const allowed = await ${ref(auth.inst)}.authorize(request, ${ref(auth.options)});`,
      "  if (res.sent) return;",
      "  if (allowed !== true) throw new env.Forbidden(\"Forbidden\"); }",
    );
  }
  const isAsync = prefix.length > 0;

  // ── 2. Map every argument (router `_mapArgs`) ─────────────────────────────
  const args: string[] = new Array(m._argCount).fill("undefined");
  const mapping: string[] = [];
  const bind = (index: number, expression: string) => {
    mapping.push(`const a${index} = ${expression};`);
    args[index] = `a${index}`;
  };
  for (const p of meta.params) {
    const raw =
      p.key === "all"
        ? "{ ...request.params }"
        : `(request.params[${quote(p.key)}] ?? null)`;
    // autoCast with a string hint returns a string unchanged; a schema
    // gets the raw strings and coerces them itself.
    bind(
      p.index,
      (p as any).standardSchema ||
        (p.key !== "all" && scalarHint(p.dataType) === "string")
        ? raw
        : `env.autoCast(${raw}, ${ref(p.dataType)}, ${ref(p.schema)})`,
    );
  }
  for (const q of meta.query) {
    const raw =
      q.key === "all"
        ? "env.normalizeQueryDeep({ ...request.query })"
        : `request.query[${quote(q.key)}]`;
    // A repeated key gives an array; autoCast would copy it unchanged.
    bind(
      q.index,
      (q as any).standardSchema ||
        (q.key !== "all" && scalarHint(q.dataType) === "string")
        ? raw
        : `env.autoCast(${raw}, ${ref(q.dataType)}, ${ref(q.schema)})`,
    );
  }
  for (const b of meta.body) {
    const whole =
      "(request.formData ? { ...request.body, ...request.formData } : request.body)";
    bind(
      b.index,
      (b as any).standardSchema && b.key !== "all"
        ? `${whole}?.[${quote(b.key)}]`
        : whole,
    );
  }
  for (const u of meta.currentUser) args[u.index] = "request.user";
  for (const s of meta.session ?? []) bind(s.index, "env.session(request)");
  for (const h of meta.headers) {
    args[h.index] =
      h.key === "all"
        ? "{ ...request.headers }"
        : `request.headers[${quote(h.key)}]`;
  }
  for (const r of meta.request ?? []) args[r.index] = "request";

  // ── 3. Checks and validators ──────────────────────────────────────────────
  const checks: string[] = [];
  // Required checks for strings, inline; other types use validateOrThrow.
  const required = (
    index: number,
    key: string,
    dataType: any,
    location: string,
    mayBeArray: boolean,
  ) => {
    const v = args[index];
    if (scalarHint(dataType) === "string" && key !== "all") {
      checks.push(
        `if (${v} === undefined || ${v} === null || ${v} === "") throw env.missing(${quote(key)}, ${quote(location)});`,
      );
      if (mayBeArray) {
        checks.push(
          `if (typeof ${v} !== "string") throw env.notString(${quote(key)}, ${quote(location)});`,
        );
      }
    } else {
      checks.push(
        `env.validateOrThrow({ [${quote(key)}]: ${v} }, { [${quote(key)}]: { type: ${ref(dataType)} } }, { location: ${quote(location)} });`,
      );
    }
  };
  for (const p of meta.params) {
    if ((p as any).required)
      required(p.index, p.key, p.dataType, "param", false);
  }

  // Query validators, query required checks (in their order), then body
  // validators. With no validator at all, query checks stay inline.
  const steps: Step[] = [];
  // Schema-based @Param() and @Header() first, as in the generic handler.
  for (const [metas, validators] of [
    [meta.params, input.paramValidators],
    [meta.headers, input.headerValidators],
  ] as const) {
    (metas as any[]).forEach((x, i) => {
      const validate = validators?.[i];
      if (!x.standardSchema || !validate) return;
      steps.push({
        kind: "validate",
        index: x.index,
        validate,
        dataType: x.dataType,
      });
    });
  }
  const queryHasValidator = meta.query.some((q: any) => q.validatorClass);
  meta.query.forEach((q: any, i) => {
    if (q.validatorClass) {
      steps.push({
        kind: "validate",
        index: q.index,
        validate: input.queryValidators[i],
        dataType: q.dataType,
      });
    }
    if (!q.required) return;
    if (queryHasValidator) {
      steps.push({
        kind: "required",
        index: q.index,
        key: q.key,
        dataType: q.dataType,
      });
    } else {
      required(q.index, q.key, q.dataType, "queryparam", true);
    }
  });
  meta.body.forEach((b: any, i) => {
    if (b.validatorClass) {
      steps.push({
        kind: "validate",
        index: b.index,
        validate: input.bodyValidators[i],
        dataType: b.dataType,
      });
    }
  });
  env.steps = steps;

  // ── 4. Call and send ──────────────────────────────────────────────────────
  // A plain object or array goes straight to reply.send; anything else
  // (HttpResult, views, streams, downloads, withStatus bodies) takes the
  // full sendResult path.
  if (input.responseHeaders || input.redirect || input.filtersResult) {
    const headers = input.responseHeaders;
    const redirect = input.redirect;
    // The generic handler's post-processing, unchanged.
    env.post = async (res: any, pending: any) => {
      const result = await pending;
      if (headers) {
        for (const [name, value] of Object.entries(headers)) {
          res.header(name, value);
        }
      }
      if (redirect && !(result instanceof HttpResult)) {
        const to = redirectTarget(result, redirect);
        return res.code(to.statusCode).header("location", to.url).send();
      }
      return input.sendResult(res, result, input.httpCode);
    };
  }
  const code =
    input.httpCode !== undefined ? `res.code(${Number(input.httpCode)});` : "";
  const own = args.map((_, i) => `p${i}`);
  // Interceptors get the request, which travels as one more argument.
  if (input.interceptors) {
    env.intercept = input.interceptors;
    args.push("request");
  }
  const params = args.map((_, i) => `p${i}`);
  const list = (xs: string[]) => xs.map((x) => ", " + x).join("");
  const direct = `env.fn.call(env.ctrl${list(own)})`;
  const call = input.interceptors
    ? `env.intercept(p${own.length}, () => ${direct})`
    : direct;
  const send = env.post
    ? "return env.post(res, r);"
    : `if (plain(r) && !res.sent) { ${code} res.send(r); return; }
  return finish(res, r);`;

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
function tail(res${list(params)}) {
  const r = ${call};
  ${send}
}
function isThenable(r) {
  return r !== null && typeof r === "object" && typeof r.then === "function";
}
// Step 3 entries that need the generic machinery (router order).
function check(s, args, r) {
  if (s.kind === "required") {
    env.validateOrThrow({ [s.key]: args[s.index] }, { [s.key]: { type: s.dataType } }, { location: "queryparam" });
    return;
  }
  if (r.errors) throw env.validationError(r.errors, r.value);
  args[s.index] = r.value;
}
async function stepsAsync(res, args, k, pending) {
  let r = await pending;
  for (;;) {
    const s = env.steps[k];
    if (s.kind === "validate" && r == null) {
      r = await env.transformAndValidate(s.dataType, args[s.index]);
    }
    check(s, args, r);
    if (++k >= env.steps.length) break;
    const n = env.steps[k];
    r = n.kind === "validate" && n.validate ? n.validate(args[n.index]) : null;
    if (isThenable(r)) r = await r;
  }
  return tail(res${list(args.map((_, i) => `args[${i}]`))});
}
function steps(res, args) {
  for (let k = 0; k < env.steps.length; k++) {
    const s = env.steps[k];
    const r = s.kind === "validate" && s.validate ? s.validate(args[s.index]) : null;
    if (s.kind === "validate" && (r == null || isThenable(r))) {
      return stepsAsync(res, args, k, r);
    }
    check(s, args, r);
  }
  return tail(res${list(args.map((_, i) => `args[${i}]`))});
}
return ${isAsync ? "async " : ""}function meghFastHandler(req, res) {
  let request = req;
  ${prefix.join("\n  ")}
  ${mapping.join("\n  ")}
  ${checks.join("\n  ")}
  ${steps.length ? `return steps(res, [${args.join(", ")}]);` : `return tail(res${list(args)});`}
};`;

  const factory = new Function("env", "STATUS", source);
  return factory(env, Symbol.for("megh:http-status"));
}
