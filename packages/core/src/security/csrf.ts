/**
 * Cross-site request forgery protection: `app.useCsrf()`.
 *
 * The token is an HMAC of the session ID, so nothing extra is stored,
 * parallel requests can't overwrite it, and `session.regenerate()` changes it.
 * What a page gets is that value masked with fresh random bytes, so the same
 * secret never appears twice in compressed responses (BREACH).
 */
import { AsyncLocalStorage } from "async_hooks";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { SystemUseError } from "../common/exceptions/system-exception";
import { ForbiddenException } from "../errors/http-exceptions";
import { takeFormToken } from "../http/method-override";
import {
  currentSession,
  readCookie,
  sessionOf,
  type InstalledSession,
  type MeghSession,
} from "../http/session";
import {
  createContextKey,
  requestContext,
} from "../observability/request-context";

export interface CsrfOptions {
  /**
   * Routes to leave unchecked, for callers that can't send a token: webhooks,
   * API clients, sign-in callbacks another site posts to. Full route paths as
   * registered, prefix included (`"/webhooks/:provider"`), a prefix ending in
   * `/*`, or RegExps tested against the route path. `@SkipCsrf()` does the
   * same on a controller or route.
   */
  except?: (string | RegExp)[];
  /**
   * Also send the token in an `XSRF-TOKEN` cookie that scripts can read, for
   * HTTP clients that copy it into an `X-XSRF-TOKEN` header, such as axios.
   * Defaults to `true` when `app.useInertia()` is on, else `false`.
   */
  cookie?: boolean;
}

/** A state-changing request came without a valid CSRF token (403). */
export class CsrfException extends ForbiddenException {
  name: string = "CsrfError";

  constructor(
    message = "The CSRF token is missing or invalid. Reload the page and try again.",
  ) {
    super(message);
  }
}

/** @internal Route config key set by `@SkipCsrf()`. */
export const CSRF_SKIP_CONFIG_KEY = "meghSkipCsrf";
const CSRF_SKIP_META_KEY = "megh:skip-csrf";

/**
 * Leave a controller or route out of `app.useCsrf()`. Only for routes that
 * don't rely on the session cookie to know who is calling: a webhook that
 * checks a signature, or a sign-in callback that checks its own state.
 *
 *   @Post('/webhooks/stripe')
 *   @SkipCsrf()
 *   stripe() {}
 */
export function SkipCsrf(): ClassDecorator & MethodDecorator {
  return (target: object, propertyKey?: string | symbol) => {
    if (propertyKey === undefined) {
      Reflect.defineMetadata(CSRF_SKIP_META_KEY, true, target);
    } else {
      Reflect.defineMetadata(CSRF_SKIP_META_KEY, true, target, propertyKey);
    }
  };
}

/** @internal Is the route, or its controller, marked `@SkipCsrf()`? */
export function skipsCsrf(controller: Function, method: string): boolean {
  return (
    Reflect.getMetadata(CSRF_SKIP_META_KEY, controller.prototype, method) ===
      true || Reflect.getMetadata(CSRF_SKIP_META_KEY, controller) === true
  );
}

// ─── Tokens ──────────────────────────────────────────────────────────────────

const TOKEN_BYTES = 32;

const digest = (sessionId: string, secret: string) =>
  createHmac("sha256", secret).update(`megh:csrf:${sessionId}`).digest();

function xor(a: Buffer, b: Buffer): Buffer {
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
  return out;
}

function createToken(sessionId: string, secret: string): string {
  const mask = randomBytes(TOKEN_BYTES);
  return Buffer.concat([mask, xor(digest(sessionId, secret), mask)]).toString(
    "base64url",
  );
}

function verifyToken(
  token: unknown,
  sessionId: string,
  secrets: string[],
): boolean {
  if (typeof token !== "string" || token.length > 128) return false;
  const bytes = Buffer.from(token, "base64url");
  if (bytes.length !== TOKEN_BYTES * 2) return false;
  const given = xor(
    bytes.subarray(TOKEN_BYTES),
    bytes.subarray(0, TOKEN_BYTES),
  );
  return secrets.some((s) => timingSafeEqual(digest(sessionId, s), given));
}

// ─── Access ──────────────────────────────────────────────────────────────────

/** Set on every request of an app with `useCsrf()`. */
const CSRF_CONTEXT_KEY =
  createContextKey<(session: MeghSession) => string>("megh:csrf");

/** @internal The current request's token, or `undefined` when `useCsrf()` is off. */
export function currentCsrfToken(): string | undefined {
  const issue = requestContext.get(CSRF_CONTEXT_KEY);
  const session = currentSession();
  return issue && session ? issue(session) : undefined;
}

/**
 * The CSRF token for the current request, to send back in a `_token` form
 * field or an `X-CSRF-Token` header. Views get it as `{{ csrfToken() }}`, and
 * `@csrf` prints the form field.
 *
 * Asking for it starts a session when the visitor has none. After
 * `session.regenerate()`, ask again: earlier tokens stop working.
 */
export function csrfToken(): string {
  const token = currentCsrfToken();
  if (token === undefined) {
    throw new SystemUseError(
      "[Megh] csrfToken() needs app.useCsrf(), and works only during a request.",
    );
  }
  return token;
}

// ─── Install ─────────────────────────────────────────────────────────────────

const COOKIE = "XSRF-TOKEN";
const HEADERS = ["x-csrf-token", "x-xsrf-token"] as const;
/** Methods that must not change anything, so they need no token. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);

/** @internal Throw on bad options when `useCsrf()` is called, not on a request. */
export function assertCsrfOptions(options: CsrfOptions) {
  for (const entry of options.except ?? []) {
    if (entry instanceof RegExp) continue;
    if (typeof entry !== "string" || !entry.startsWith("/")) {
      throw new SystemUseError(
        `[Megh] useCsrf({ except }) takes route paths starting with "/" or RegExps; got ${JSON.stringify(entry)}.`,
      );
    }
    const star = entry.indexOf("*");
    if (star !== -1 && !(entry.endsWith("/*") && star === entry.length - 1)) {
      throw new SystemUseError(
        `[Megh] useCsrf({ except }): "*" is only allowed at the end, after a "/"; got ${JSON.stringify(entry)}.`,
      );
    }
  }
}

const inProcess = new AsyncLocalStorage<true>();

/**
 * @internal Send a request to the app from its own code (`inject()`), without
 * the CSRF check: there is no browser to trick. It follows the call, not
 * anything in the request, so a client can't claim it.
 */
export function withoutCsrfCheck<T>(send: () => T): T {
  return inProcess.run(true, send);
}

/** Matched against the route's own path, never the raw URL, which a client controls. */
function isExcepted(route: string, except: (string | RegExp)[]): boolean {
  return except.some((entry) => {
    if (entry instanceof RegExp) {
      entry.lastIndex = 0; // a /g or /y pattern remembers where it stopped
      return entry.test(route);
    }
    return entry.endsWith("/*")
      ? route.startsWith(entry.slice(0, -1))
      : route === entry;
  });
}

/**
 * A bearer token has to be added by script, which another site can't do, so
 * there is nothing to forge. Basic credentials don't count: browsers attach
 * those by themselves. A request that also has a session is still checked.
 */
function isTokenClient(request: FastifyRequest, session: MeghSession) {
  return (
    session.isNew && /^bearer\s+\S/i.test(request.headers.authorization ?? "")
  );
}

/** @internal Check requests, and keep the `XSRF-TOKEN` cookie current. */
export function installCsrf(
  app: FastifyInstance,
  sessions: InstalledSession,
  options: CsrfOptions & { cookie: boolean },
) {
  const { secrets } = sessions;
  const except = options.except ?? [];
  const issue = (session: MeghSession) => {
    session.keep();
    return createToken(session.id, secrets[0]);
  };

  const trusted = new WeakSet<FastifyRequest>();

  app.addHook("onRequest", async (request) => {
    if (inProcess.getStore()) trusted.add(request);
    if (requestContext.active) requestContext.set(CSRF_CONTEXT_KEY, issue);
  });

  // Registered as the last plugin: `_token` is in the body only once the body
  // is parsed and @fastify/multipart's own preValidation hook has run.
  const check = async (instance: FastifyInstance) => {
    instance.addHook("preValidation", async (request) => {
      if (SAFE_METHODS.has(request.method) || request.is404) return;
      // Always taken, so `_token` never reaches a handler or DTO.
      const formToken = takeFormToken(request);

      if (trusted.has(request)) return;
      const { config, url } = request.routeOptions;
      if (
        (config as unknown as Record<string, unknown>)?.[CSRF_SKIP_CONFIG_KEY]
      )
        return;
      if (url !== undefined && isExcepted(url, except)) return;

      const session = sessionOf(request);
      if (session && isTokenClient(request, session)) return;

      const token =
        HEADERS.map((name) => request.headers[name]).find(Boolean) ?? formToken;
      if (
        !session ||
        session.isNew ||
        !verifyToken(token, session.id, secrets)
      ) {
        throw new CsrfException();
      }
    });
  };
  (check as any)[Symbol.for("skip-override")] = true;
  app.register(check);

  if (!options.cookie) return;
  sessions.beforeSave = (request, reply, session) => {
    if (!session.isKept && !isPage(reply)) return;
    const sent = readCookie(request.headers.cookie, COOKIE);
    if (!session.isNew && verifyToken(sent, session.id, secrets)) return;
    // No Max-Age: it is replaced whenever it's missing or out of date.
    sessions.setCookie(request, reply, COOKIE, issue(session), {
      httpOnly: false,
    });
  };
}

/** An HTML page or an Inertia page, as opposed to an asset or an API answer. */
function isPage(reply: FastifyReply) {
  return (
    reply.hasHeader("x-inertia") ||
    String(reply.getHeader("content-type") ?? "").startsWith("text/html")
  );
}
