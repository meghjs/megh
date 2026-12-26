/**
 * Keeps secrets out of logs, by field name and at any depth. Pino's own
 * `redact` takes fixed paths, so it would miss a header inside an HTTP
 * client's error (`err.config.headers.Authorization`).
 */
import pino from "pino";

/** What a secret is replaced with. */
export const REDACTED = "[Redacted]";

/** `X-Api-Key`, `x_api_key` and `xApiKey` are the same name. */
const normalize = (key: string) => key.toLowerCase().replace(/[-_\s]/g, "");

const SECRET_NAMES = new Set([
  "authorization",
  "proxyauthorization",
  "cookie",
  "cookies",
  "setcookie",
]);
/** Endings, so `newPassword`, `access_token` and `clientSecret` match too. */
const SECRET_ENDINGS =
  /(?:password(?:hash|confirm|confirmation)?|passwd|passphrase|token|secret|apikey|privatekey)$/;

/** Deeper than pino prints. */
const MAX_DEPTH = 10;

type Redactor = (value: unknown) => unknown;

/**
 * A function returning `value` with its secrets replaced. The original is
 * never changed, and is returned as it is when it holds no secrets.
 */
export function createRedactor(extraKeys: readonly string[] = []): Redactor {
  const extra = new Set(extraKeys.map(normalize));
  // Field names repeat on every line, so remember the answer for each.
  const known = new Map<string, boolean>();
  const isSecret = (key: string) => {
    let secret = known.get(key);
    if (secret === undefined) {
      const name = normalize(key);
      secret =
        SECRET_NAMES.has(name) || extra.has(name) || SECRET_ENDINGS.test(name);
      if (known.size < 1000) known.set(key, secret);
    }
    return secret;
  };

  const walk = (value: unknown, parents: object[]): unknown => {
    if (value === null || typeof value !== "object") return value;
    if (value instanceof Date || ArrayBuffer.isView(value)) return value;
    if (parents.includes(value)) return "[Circular]";
    if (parents.length >= MAX_DEPTH) return "[Object]";
    const inside = [...parents, value];

    if (Array.isArray(value)) {
      let copy: unknown[] | undefined;
      for (let i = 0; i < value.length; i++) {
        const next = walk(value[i], inside);
        if (next !== value[i]) (copy ??= value.slice())[i] = next;
      }
      return copy ?? value;
    }

    // A model decides what its JSON holds; redact that.
    const { toJSON } = value as { toJSON?: unknown };
    if (typeof toJSON === "function") {
      const json = toJSON.call(value);
      return json === value ? walkFields(value, inside) : walk(json, inside);
    }
    return walkFields(value, inside);
  };

  const walkFields = (value: object, parents: object[]): unknown => {
    let copy: Record<string, unknown> | undefined;
    for (const [key, field] of Object.entries(value)) {
      const next =
        isSecret(key) && holdsSecret(field) ? REDACTED : walk(field, parents);
      if (next === field) continue;
      copy ??= Object.assign(Object.create(null), value);
      copy![key] = next;
    }
    return copy ?? value;
  };

  return (value) => {
    try {
      return walk(value, []);
    } catch {
      // A throwing getter or toJSON(). Logging must not fail, or leak.
      return "[Unable to log this value]";
    }
  };
}

/** `hasPassword: true`, `token: null` and an empty string say something useful. */
function holdsSecret(value: unknown) {
  return (
    value !== null &&
    value !== undefined &&
    value !== "" &&
    typeof value !== "boolean"
  );
}

const isObject = (value: unknown): value is Record<string, any> =>
  value !== null && typeof value === "object";

/**
 * Pino options that redact each line. `err`, `req` and `res` go through their
 * serializers first, which need the original objects.
 */
export function redactionOptions(redact: Redactor) {
  return {
    formatters: {
      log(line: Record<string, unknown>): Record<string, unknown> {
        const { err, req, res, ...rest } = line;
        const safe = redact(rest);
        return {
          ...(isObject(safe) ? safe : { logError: safe }),
          ...(err !== undefined && { err }),
          ...(req !== undefined && { req }),
          ...(res !== undefined && { res }),
        };
      },
    },
    serializers: {
      err: (err: unknown) => redact(pino.stdSerializers.err(err as Error)),
      req: (req: unknown) => serializeRequest(req, redact),
      res: (res: unknown) =>
        // A Fastify reply or a Node response, else an object the app wrote.
        isObject(res) && typeof res.getHeader === "function"
          ? { statusCode: res.statusCode }
          : redact(res),
    },
  };
}

/** Fastify's request fields, with the path only: query strings carry tokens. */
function serializeRequest(req: unknown, redact: Redactor) {
  if (!isObject(req)) return req;
  const isRequest = isObject(req.raw) || isObject(req.socket);
  if (!isRequest) {
    const safe = redact(req);
    return isObject(safe) && typeof safe.url === "string"
      ? { ...safe, url: pathOf(safe.url) }
      : safe;
  }
  return {
    method: req.method,
    url: pathOf(req.url),
    version: req.headers?.["accept-version"],
    host: req.host ?? req.headers?.host,
    remoteAddress: req.ip ?? req.socket?.remoteAddress,
    remotePort: req.socket?.remotePort,
  };
}

const pathOf = (url: unknown) => String(url ?? "").split("?")[0];

/**
 * Redact the fields of `logger.child({ ... })` as well: pino writes those
 * without its `log` formatter. Children inherit it.
 */
export function redactChildren(logger: pino.Logger, redact: Redactor) {
  const child = logger.child;
  if (typeof child !== "function") return logger;
  logger.child = function (this: pino.Logger, bindings: any, options?: any) {
    const safe = redact(bindings);
    return child.call(this, isObject(safe) ? { ...safe } : {}, options);
  } as typeof logger.child;
  return logger;
}

/**
 * Fastify's `logger` option (`true` or pino options) with Megh's redaction,
 * for apps that turn on Fastify's request logs. What the app set itself wins.
 */
export function withRedaction(logger: unknown): unknown {
  if (
    logger !== true &&
    (!isObject(logger) || typeof logger.info === "function")
  )
    return logger;
  const own = logger === true ? {} : (logger as Record<string, any>);
  const defaults = redactionOptions(createRedactor());
  return {
    ...own,
    formatters: { ...defaults.formatters, ...own.formatters },
    serializers: { ...defaults.serializers, ...own.serializers },
  };
}
