/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
import { isProduction } from "../common/utils/environment";
import Fastify, {
  FastifyInstance,
  FastifyPluginAsync,
  FastifyPluginCallback,
  FastifyPluginOptions,
  FastifyRegisterOptions,
  InjectOptions,
  LightMyRequestResponse,
} from "fastify";
import type { AddressInfo } from "node:net";
import { MeghRouter } from "./router";
import { Container } from "../di";
import {
  IMeghApplication,
  MeghApplicationOptions,
  CorsOptions,
  GlobalOptions,
  CacheOptions,
  LifecycleHook,
  RunOptions,
  SchedulerScanOptions,
  CompressionOptions,
  MultipartOptions,
  SocketIoOptions,
  AuthorizationHandlers,
  InlineHandler,
  RouteHandler,
  InlineRoute,
} from "./interfaces";
import {
  MeghErrorHandler,
  ErrorLogger,
  ExceptionFilterLike,
  ErrorHandlerFunction,
} from "../errors";
import { SystemUseError } from "../common/exceptions/system-exception";
import { warnDeprecated } from "../common/deprecated";
import { renamedEnv } from "../common/renamed-env";
import { Constructor } from "../common/helpers";
import { generateSwaggerSchema } from "../openapi/swagger-schema";
import { applyResponseExtensions } from "../openapi/responses";
import { applyRequestBodyExtensions } from "../openapi/request-body";
import { applyQueryParamExtensions } from "../openapi/query-params";
import { swaggerUiBranding } from "../openapi/branding";
import { OpenApiUiOptions } from "../openapi/openapi";
import {
  MeghMiddleware,
  type GlobalMiddlewareOptions,
  type UseAuthorizationOptions,
} from "../http/middleware";
import type { InterceptorLike } from "../http/interceptor";
import {
  addFormParserLast,
  installMethodOverride,
} from "../http/method-override";
import {
  installSession,
  loginRedirectFilter,
  type InstalledSession,
  type SessionOptions,
  type SessionStore,
} from "../http/session";
import {
  Gate,
  createGateRegistry,
  defineGate,
  releaseGateRegistry,
  type GateCheck,
  type GateRegistry,
} from "../security/gate";
import { MeghScheduler } from "../scheduler";
import { isScheduledTask } from "../scheduler/schedule-registry";
import { isController } from "../common/container";
import { AutoControllerOptions, HttpReply, StaticFileOptions } from "./types";

import { CacheManager } from "../observability/cache";
import { Mailer } from "../mail/mailer";
import { Storage } from "../storage/storage";
import type { StorageConfig } from "../storage/types";
import { Hash } from "../hashing/hash";
import type { HashingConfig } from "../hashing/types";
import { registerTracing, type TracingOptions } from "../observability/tracing";
import {
  Monitor,
  type MonitorOptions,
  type MonitorService,
} from "../observability/monitor";
import { Messaging } from "../messaging/bus";
import { getRegisteredWorkers, workerTarget } from "../queue/worker";
import type { MessagingConfig } from "../messaging/config";
import {
  getRegisteredListeners,
  startListeners,
  stopListeners,
} from "../events/distributed";
import type { MailConfig } from "../mail/config";
import {
  HealthCheck,
  HealthOptions,
  HealthRegistry,
  SKIP_GLOBAL_MIDDLEWARE,
} from "../observability/health";
import {
  GetConfig,
  MeghConfig,
  validateConfigSchemas,
  validateEnv,
} from "../config/config";
import type { VersioningOptions } from "../http/versioning";
import type { AuthenticationHandlers } from "../security/authentication";
import {
  SecurityHeadersOptions,
  installSecurityHeaders,
} from "../security/headers";
import {
  RateLimitOptions,
  RateLimitStore,
  installRateLimit,
} from "../security/rate-limit";
import {
  assertCsrfOptions,
  installCsrf,
  type CsrfOptions,
} from "../security/csrf";
import { registerPlugins } from "../plugins/registry";
import { internalLogger } from "../observability/internal-logger";
import { withRedaction } from "../observability/redact";
import { warnAboutSlowPatterns } from "../validator/slow-pattern";
import { ViewEngine, setViewEngine, type ViewEngineOptions } from "../view";
import {
  InertiaConfig,
  installInertia,
  inertiaValidationFilter,
  type InertiaOptions,
  type InertiaSharedProp,
} from "../inertia/protocol";
import { Vite, installVite, type ViteOptions } from "../vite/vite";
import {
  isTypeScriptRuntime,
  resolveSourceDir,
} from "../common/utils/path-utils";
import { requireOptional } from "../common/utils/optional-peer";
import { scanModules } from "./discovery";
import { AutoFeatureOptions, MeghFeature, isFeature } from "./feature";
import {
  DEFAULT_REQUEST_ID_HEADER,
  createRequestIdGenerator,
  installRequestContext,
} from "../observability/request-context";

/** A Fastify plugin, or a dynamic `import()` of one, for `useFastifyPlugin()`. */
type FastifyPlugin<Options extends FastifyPluginOptions> =
  | FastifyPluginCallback<Options>
  | FastifyPluginAsync<Options>
  | Promise<{
      default: FastifyPluginCallback<Options> | FastifyPluginAsync<Options>;
    }>;

// ---------------------------------------------------------------------------
// Lazy loaders for optional peer dependencies
// ---------------------------------------------------------------------------

const requireSocketIo = () =>
  requireOptional("fastify-socket.io", {
    install: ["fastify-socket.io", "socket.io"],
  });
const requireSwagger = () =>
  requireOptional("@fastify/swagger", {
    install: ["@fastify/swagger", "@fastify/swagger-ui"],
  });
const requireSwaggerUi = () => requireOptional("@fastify/swagger-ui");
const requireScalar = () => requireOptional("@scalar/fastify-api-reference");
const requireCors = () => requireOptional("@fastify/cors");
const requireMultipart = () => requireOptional("@fastify/multipart");
const requireStatic = () => requireOptional("@fastify/static");
const requireCompress = () => requireOptional("@fastify/compress");

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------

export class MeghApplication implements IMeghApplication {
  private readonly fastify: FastifyInstance;
  private router: MeghRouter;
  private static instance: MeghApplication;
  private alreadyRun = false;
  /** Set once routes are built; auth settings after that would be ignored. */
  private routesBuilt = false;
  /** Set once routes are being mapped; Fastify plugins can no longer be added. */
  private routesMapped = false;
  private hasSwagger = false;
  private globalSwaggerOptions: OpenApiUiOptions | undefined;
  private registerControllerAuto = false;
  /** Set by useControllers({ auto: true, path }). Unset: every `controllers/` folder under src/. */
  private registerControllerPath: string | undefined;
  private controllers: any[] = [];
  /** Controllers passed to useControllers([...]) by name, not found by a scan. */
  private explicitControllers = new Set<Function>();
  private features: MeghFeature[] = [];
  /** Set by useFeatures({ auto: true }); the folder to scan. */
  private featureScanPath: string | undefined;
  private featuresScanned = false;
  private _hasWebsocket = false;
  private scheduler: MeghScheduler = new MeghScheduler();
  private schedulerTasks: any[] = [];
  private registerSchedulerAuto = false;
  private registerSchedulerPath = "src/tasks";
  private _workers: any[] = [];
  /** Classes passed to useWorkers() (and by features), started at startup. */
  private workerClasses: Constructor<object>[] = [];
  private workersStarted = false;
  private lifecycleHooks: Record<"init" | "ready" | "close", LifecycleHook[]> =
    {
      init: [],
      ready: [],
      close: [],
    };
  private closing: Promise<void> | null = null;
  /** The startup begun by `run()` or `startForTest()`, shared by later callers. */
  private starting: Promise<void> | null = null;
  /** Set by MeghTest: 5xx responses carry their details, as in development. */
  private exposeErrorDetails = false;
  private signalHandler: ((signal: NodeJS.Signals) => void) | null = null;
  private pluginNames: string[] = [];
  private viewEngine: ViewEngine | undefined;
  private inertia: InertiaConfig | undefined;
  private vite: Vite | undefined;
  private usesCache = false;
  private usesMail = false;
  private usesStorage = false;
  private usesMessaging = false;
  private usesSecurityHeaders = false;
  private usesCompression = false;
  private usesTracing = false;
  private monitor: Monitor | undefined;
  private usesMethodOverride = false;
  /** The session store Megh created, closed on shutdown. */
  private ownedSessionStore: SessionStore | null = null;
  /** Per-application gate registry, attached to every request's context. */
  private readonly gateRegistry: GateRegistry = createGateRegistry();
  /** Gate bound to this application's registry (safe across multiple apps). */
  readonly gate: Gate = Gate.forRegistry(this.gateRegistry);
  private usesSession = false;
  private sessions: InstalledSession | undefined;
  private csrfOptions: CsrfOptions | undefined;
  private envSchemas: Constructor<object>[] = [];
  private rateLimitOptions: RateLimitOptions | undefined;
  /** The rate limit store Megh created, closed on shutdown. */
  private ownedRateLimitStore: RateLimitStore | null = null;
  /** `server.trustProxy`, which Fastify doesn't expose after construction. */
  private readonly trustProxy: unknown;
  private health = new HealthRegistry();
  private errorHandler = new MeghErrorHandler({
    isDevelopment: () => this.exposeErrorDetails || this.isDevelopment(),
  });

  private constructor(options?: MeghApplicationOptions) {
    const requestId = options?.requestId ?? {};
    const requestIdHeader =
      (requestId && requestId.header) || DEFAULT_REQUEST_ID_HEADER;
    this.trustProxy = options?.server?.trustProxy;
    this.fastify = Fastify({
      ...(requestId && {
        // genReqId decides; Fastify's own header lookup would trust any value.
        requestIdHeader: false,
        genReqId: createRequestIdGenerator(requestIdHeader, requestId.generate),
      }),
      ...options?.server,
      ...(options?.server?.logger && {
        logger: withRedaction(options.server.logger) as any,
      }),
      ajv: {
        customOptions: {
          strict: false,
          ...options?.server?.ajv?.customOptions,
        },
      },
    }) as FastifyInstance;
    this.router = new MeghRouter(this.fastify, {
      compiledValidation:
        options?.experimental?.compiledValidation ??
        /^(1|true)$/i.test(process.env.MEGH_COMPILED_VALIDATION ?? ""),
    });
    installRequestContext(
      this.fastify,
      requestId ? requestIdHeader : null,
      this.gateRegistry,
    );

    this.pluginNames = registerPlugins(this, options);
    if (this.pluginNames.length) {
      internalLogger("plugins").info(
        { plugins: this.pluginNames },
        "Plugins registered",
      );
    }
  }

  /** Names of the registered plugins, in registration order. */
  getPlugins(): readonly string[] {
    return this.pluginNames;
  }

  /**
   * The process's application: the one `Megh.createApplication()` created
   * last, or, if there is none yet, a new one with `options`. Options passed
   * when the app already exists are ignored (with a warning).
   */
  public static getApp(options?: MeghApplicationOptions) {
    if (!MeghApplication.instance) {
      MeghApplication.instance = new MeghApplication(options);
    } else if (options !== undefined) {
      internalLogger("app").warn(
        "getApp(options) was called after the app was created; these options are ignored. " +
          "Pass options only to the first getApp() call.",
      );
    }
    return MeghApplication.instance;
  }

  /** @internal A new application, which `getApp()` then returns. Use `Megh.createApplication()`. */
  public static createApp(options?: MeghApplicationOptions) {
    return (MeghApplication.instance = new MeghApplication(options));
  }

  /** @deprecated Use `getApp` instead. This is internal. */
  public static getInternalApp(options?: MeghApplicationOptions) {
    return new MeghApplication(options);
  }

  // ── Fastify plugins ──────────────────────────────────────────────────────

  /**
   * Use one or more Fastify plugins, for anything Megh doesn't cover with a
   * `use*` method. Call it before `run()` or inside an `onInit()` hook; Megh
   * loads plugins before adding routes, so plugins that hook into routes see
   * all of them. An array loads its plugins in order, without options.
   * Errors from a plugin surface when the app starts.
   *
   *   import etag from "@fastify/etag";
   *   app.useFastifyPlugin(etag);
   *   app.useFastifyPlugin(etag, { weak: true });
   *   app.useFastifyPlugin([etag, helmet]);
   */
  useFastifyPlugin<Options extends FastifyPluginOptions>(
    plugin: FastifyPlugin<Options>,
    options?: FastifyRegisterOptions<Options>,
  ): this;
  useFastifyPlugin(plugins: readonly FastifyPlugin<any>[]): this;
  useFastifyPlugin<Options extends FastifyPluginOptions>(
    plugin: FastifyPlugin<Options> | readonly FastifyPlugin<any>[],
    options?: FastifyRegisterOptions<Options>,
  ): this {
    if (this.routesMapped) {
      throw new SystemUseError(
        "useFastifyPlugin() must be called before run() or inside an onInit() hook",
      );
    }
    if (Array.isArray(plugin)) {
      for (const item of plugin) {
        this.fastify.register(item as FastifyPluginCallback, {});
      }
      return this;
    }
    this.fastify.register(
      plugin as FastifyPluginCallback<Options>,
      options ?? ({} as FastifyRegisterOptions<Options>),
    );
    return this;
  }

  /**
   * Send a request to the app in-process, without opening a socket. For
   * tests; `run()` the app first so its routes are mapped.
   *
   *   const res = await app.inject({ method: "GET", url: "/health" });
   *   res.statusCode; res.json();
   */
  inject(options: InjectOptions | string): Promise<LightMyRequestResponse> {
    return this.fastify.inject(options);
  }

  /**
   * The address the server listens on, or `null` before `run()` and after
   * `close()`. Handy after `run(0)` to find the port the OS picked.
   */
  address(): AddressInfo | string | null {
    return this.fastify.server.address();
  }

  // ── Feature methods ──────────────────────────────────────────────────────

  useCors(options: CorsOptions) {
    this.fastify.register(requireCors(), options); // ✅ lazy
    return this;
  }

  /**
   * Send security headers on every response: a Content Security Policy,
   * HSTS, `X-Frame-Options`, `X-Content-Type-Options: nosniff` and more.
   * Pass `false` for a header to leave it out. The API docs page from
   * `useOpenApi()` keeps its own CSP.
   *
   *   app.useSecurityHeaders()
   *   app.useSecurityHeaders({ contentSecurityPolicy: false })
   *   app.useSecurityHeaders({
   *     contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'https://cdn.example.com'] } },
   *   })
   */
  useSecurityHeaders(options?: SecurityHeadersOptions) {
    this.assertNotStarted("useSecurityHeaders");
    if (this.usesSecurityHeaders) {
      throw new SystemUseError("[Megh] useSecurityHeaders() is already on.");
    }
    installSecurityHeaders(this.fastify, options, () =>
      this.hasSwagger
        ? (this.globalSwaggerOptions?.routePrefix ?? "/swagger")
        : undefined,
    );
    this.usesSecurityHeaders = true;
    return this;
  }

  /**
   * Limit how many requests each client can make per window, answering 429
   * with `Retry-After` when it is over. Defaults to 100 a minute per IP,
   * counted in memory. Give a route its own limit with `@RateLimit()`.
   *
   *   app.useRateLimit()
   *   app.useRateLimit({ max: 300, window: '5m' })
   *   app.useRateLimit({ redis }) // share counts between replicas
   */
  useRateLimit(options: RateLimitOptions = {}) {
    this.assertNotStarted("useRateLimit");
    if (this.rateLimitOptions) {
      throw new SystemUseError("[Megh] useRateLimit() is already on.");
    }
    this.rateLimitOptions = { ...options };
    return this;
  }

  /** Install the rate limiter once routes are known. */
  private installRateLimiting() {
    const options =
      this.rateLimitOptions ??
      // Only @RateLimit() / .rateLimit() routes are limited.
      (this.router.hasRouteRateLimits ? { global: false } : undefined);
    if (!options) return;
    const { store, ownsStore } = installRateLimit(this.fastify, options, {
      trustProxy: this.trustProxy,
    });
    if (ownsStore) this.ownedRateLimitStore = store;
  }

  useCache(options?: CacheOptions) {
    CacheManager.configure(options);
    this.usesCache = true;

    if (!Container.has(CacheManager)) {
      Container.set(CacheManager, new CacheManager());
    }
    return this;
  }

  /**
   * Turn on mail: inject `Mailer` to send `Mailable`s. Settings come from
   * `MAIL_*` in `.env`; anything passed here overrides them.
   *
   *   app.useMail()
   *   app.useMail({ from: 'hello@x.io', mailers: { audit: myTransport } })
   *   app.useMail(MailSettings) // an @AppConfig class returning MailConfig
   *
   * Throws at startup when the settings are invalid, e.g. in production with
   * no mailer set.
   */
  useMail(options?: MailConfig | Constructor<MeghConfig<MailConfig>>) {
    if (
      typeof options === "function" &&
      options.prototype != null &&
      typeof options.prototype.config === "function"
    ) {
      Mailer.configure(
        GetConfig(options as Constructor<MeghConfig<MailConfig>>),
      );
    } else {
      Mailer.configure(options as MailConfig | undefined);
    }
    this.usesMail = true;
    return this;
  }

  /**
   * Set the storage disks: inject `Storage` (or a disk with
   * `@InjectDisk('s3')`) to read and write files on them.
   *
   *   app.useStorage({
   *     default: 'local',
   *     disks: {
   *       local: { driver: 'local', root: 'storage' },
   *       s3: { driver: 's3', bucket: 'uploads', region: 'eu-west-1' },
   *     },
   *   })
   *   app.useStorage(StorageSettings) // an @AppConfig class returning StorageConfig
   *
   * Throws at startup when a disk's settings are invalid.
   */
  useStorage(options?: StorageConfig | Constructor<MeghConfig<StorageConfig>>) {
    if (
      typeof options === "function" &&
      options.prototype != null &&
      typeof options.prototype.config === "function"
    ) {
      Storage.configure(
        GetConfig(options as Constructor<MeghConfig<StorageConfig>>),
      );
    } else {
      Storage.configure(options as StorageConfig | undefined);
    }
    this.usesStorage = true;
    return this;
  }

  /**
   * Set how `Hash` hashes passwords. Without it, scrypt with OWASP's
   * settings. `Hash.check()` still reads hashes made by any driver.
   *
   *   app.useHashing({ driver: 'argon2' })
   *   app.useHashing({ driver: 'bcrypt', bcrypt: { rounds: 12 } })
   *   app.useHashing(HashingSettings) // an @AppConfig class returning HashingConfig
   *
   * Throws when the driver name or a setting is invalid.
   */
  useHashing(options?: HashingConfig | Constructor<MeghConfig<HashingConfig>>) {
    if (
      typeof options === "function" &&
      options.prototype != null &&
      typeof options.prototype.config === "function"
    ) {
      Hash.configure(
        GetConfig(options as Constructor<MeghConfig<HashingConfig>>),
      );
    } else {
      Hash.configure(options as HashingConfig | undefined);
    }
    return this;
  }

  useMultipart(options?: MultipartOptions) {
    this.fastify.register(requireMultipart(), {
      // ✅ lazy
      attachFieldsToBody: true,
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      ...options,
    });
    return this;
  }

  useOpenApi(
    options?: OpenApiUiOptions | Constructor<MeghConfig<OpenApiUiOptions>>,
  ) {
    this.hasSwagger = true;
    if (
      typeof options === "function" &&
      options.prototype != null &&
      typeof options.prototype.config === "function"
    ) {
      const { GetConfig } = require("../config/config");
      this.globalSwaggerOptions = GetConfig(options);
    } else {
      this.globalSwaggerOptions = options as OpenApiUiOptions;
    }

    return this;
  }

  private async initSwagger(options?: OpenApiUiOptions) {
    const safeControllers = (this.controllers ?? []).filter(
      (c) => c != null && typeof c === "function",
    );
    const baseSchema = generateSwaggerSchema(safeControllers);

    const security = openApiSecurity(options?.auth);
    await this.fastify.register(requireSwagger(), {
      // ✅ lazy
      openapi: {
        ...baseSchema,
        ...(options?.openapi ? { openapi: options.openapi } : {}),
        info: options?.info || { title: "API", version: "1.0.0" },
        servers: options?.servers,
        tags: options?.tags,
        components: {
          ...baseSchema?.components,
          ...options?.components,
          schemas: {
            ...baseSchema?.components?.schemas,
            ...options?.components?.schemas,
          },
        },
        security: options?.security,
        externalDocs: options?.externalDocs,
      },
      transformObject: ({ openapiObject }: { openapiObject: any }) => {
        const document = applyResponseExtensions(
          applyQueryParamExtensions(applyRequestBodyExtensions(openapiObject)),
          security,
        );
        if (options?.paths)
          document.paths = { ...options.paths, ...document.paths };
        return document;
      },
    });

    const routePrefix = options?.routePrefix || "/swagger";

    if ((options?.provider ?? options?.ui) === "scalar") {
      await this.fastify.register(requireScalar(), {
        // ✅ lazy
        routePrefix,
        // No `content`: with @fastify/swagger registered (above), Scalar
        // serves `fastify.swagger()`, the generated document. A `url` or
        // `content` in the options below still takes precedence.
        configuration: {
          ...options?.uiConfig,
          ...options?.configuration,
          ...options?.scalar,
        },
      });
    } else {
      await this.fastify.register(requireSwaggerUi(), {
        // ✅ lazy
        routePrefix,
        ...swaggerUiBranding({ logo: options?.logo, theme: options?.theme }),
        uiConfig: {
          docExpansion: "full",
          deepLinking: false,
          ...options?.uiConfig,
        },
        uiHooks: {
          onRequest: function (request: any, reply: any, next: any) {
            next();
          },
          preHandler: function (request: any, reply: any, next: any) {
            next();
          },
        },
        staticCSP: true,
        transformSpecificationClone: true,
      });
    }
  }

  useMiddlewares(
    middlewares: Constructor<MeghMiddleware>[],
    options?: GlobalMiddlewareOptions,
  ) {
    this.assertRoutesNotBuilt("useMiddlewares");
    if (options?.afterAuth) {
      this.router.addPostAuthGlobalMiddlewares(middlewares);
      return this;
    }
    middlewares.forEach((m) => {
      const cls = Container.get<MeghMiddleware>(m);
      this.fastify.addHook("preHandler", async (req, res) => {
        // Health probes must answer even when global middleware would reject
        // the request (an API key check, an IP allowlist).
        if ((req.routeOptions?.config as any)?.[SKIP_GLOBAL_MIDDLEWARE]) return;
        await cls.invoke(req as any, res as HttpReply);
      });
    });
    return this;
  }

  /**
   * Run interceptors around every controller and inline route, outermost
   * first. They run after validation, around the feature's, the controller's
   * and the route's own.
   */
  useInterceptors(interceptors: InterceptorLike[]) {
    this.assertRoutesNotBuilt("useInterceptors");
    this.router.addGlobalInterceptors(interceptors);
    return this;
  }

  /**
   * Register one or more authentication handlers.
   *
   * Single handler:
   *   app.useAuthentication(JwtAuthentication)
   *
   * Ordered chain (first non-null user wins):
   *   app.useAuthentication([SessionAuthentication, JwtAuthentication])
   *
   * Named schemes (tried in order by default, or selected with `@Authenticate("jwt")`):
   *   app.useAuthentication({ session: SessionAuthentication, jwt: JwtAuthentication })
   *
   * @see MeghAuthentication
   */
  useAuthentication(authentication: AuthenticationHandlers) {
    this.assertRoutesNotBuilt("useAuthentication");
    const errMsg =
      "[Megh] useAuthentication expects an authentication class, an array of classes, or a map of named classes, e.g. app.useAuthentication(JwtAuthentication).";
    if (typeof authentication === "function") {
      this.router.setAuthenticationHandlers([authentication]);
      return this;
    }
    if (Array.isArray(authentication)) {
      if (
        authentication.length === 0 ||
        !authentication.every((h) => typeof h === "function")
      ) {
        throw new SystemUseError(errMsg);
      }
      this.router.setAuthenticationHandlers(authentication);
      return this;
    }
    if (authentication && typeof authentication === "object") {
      const entries = Object.entries(authentication);
      if (
        entries.length === 0 ||
        !entries.every(([, h]) => typeof h === "function")
      ) {
        throw new SystemUseError(errMsg);
      }
      this.router.setAuthenticationHandlers(
        entries.map(([, h]) => h),
        authentication,
      );
      return this;
    }
    throw new SystemUseError(errMsg);
  }

  /**
   * Register one or more authorization handlers.
   *
   * Single handler:
   *   app.useAuthorization(JwtAuthorization)
   *
   * Named map (multi-strategy):
   *   app.useAuthorization({ jwt: JwtAuthorization, oauth: OAuthV2 })
   *
   * Then in controllers:
   *   @Authorized()                    // uses the first/default handler
   *   @Authorized("jwt")               // uses the "jwt" handler
   *   @Authorized({ name: "oauth" })   // uses the "oauth" handler
   */
  useAuthorization(
    authorization: AuthorizationHandlers,
    options: UseAuthorizationOptions = {},
  ) {
    this.assertRoutesNotBuilt("useAuthorization");
    if (typeof authorization === "function") {
      this.router.setAuthorizeMiddleware(authorization);
    } else {
      this.router.setAuthorizeMiddlewareMap(authorization);
    }
    if (options.default !== undefined) {
      this.router.setAuthorizationDefault(options.default);
    }
    return this;
  }

  /**
   * Register global exception filters. They run in order, after any
   * `@UseFilters` on the route or controller, and before Megh's default
   * error response.
   *
   *   app.useExceptionFilters([EntityNotFoundFilter, ProblemJsonFilter])
   *
   * Each entry can be a filter class (resolved through DI), a filter
   * instance or a function `(error, ctx) => ...`.
   *
   * @see ExceptionFilter
   */
  useExceptionFilters(filters: ExceptionFilterLike | ExceptionFilterLike[]) {
    this.assertNotStarted("useExceptionFilters");
    this.errorHandler.addFilters(Array.isArray(filters) ? filters : [filters]);
    return this;
  }

  /**
   * Register a function that handles request errors. It is a global filter
   * that sees every error: return a body to send it, return an `Error` to
   * hand it on, or return nothing to fall back to the default response.
   *
   *   app.useErrorHandler((error, { response }) => ({
   *     ok: false,
   *     message: response.body.message,
   *   }))
   */
  useErrorHandler(handler: ErrorHandlerFunction) {
    return this.useExceptionFilters([handler]);
  }

  /**
   * Replace how errors answered with the default response are logged, or
   * pass `false` to stop logging them.
   */
  useErrorLogger(logger: ErrorLogger | false) {
    this.errorHandler.setLogger(logger);
    return this;
  }

  /** Install the error and not-found handlers on the Fastify instance. @internal */
  installErrorHandling() {
    this.errorHandler.install(this.fastify);
  }

  /**
   * Serve health routes: `GET /health` (liveness, always 200) and
   * `GET /ready` (readiness: runs every health check, 503 if one fails).
   * Plugins register their own checks, such as Megh ORM's `database`.
   *
   *   app.useHealth({ checks: { redis: () => redis.ping() } })
   */
  useHealth(options: HealthOptions = {}) {
    this.assertNotStarted("useHealth");
    for (const [name, check] of Object.entries(options.checks ?? {})) {
      this.health.add(name, check);
    }
    this.health.install(this.fastify, options, () => this.isDevelopment());
    return this;
  }

  /**
   * Add a readiness check, reported by `GET /ready` once `useHealth()` is on.
   * It passes unless it throws, rejects or returns `false`.
   */
  addHealthCheck(name: string, check: HealthCheck) {
    this.health.add(name, check);
    return this;
  }

  /**
   * Register scheduled task classes.
   *
   * Explicit list:
   *   app.useScheduler([ReportTask, CleanupTask])
   *
   * Auto-scan a directory (mirrors useControllers):
   *   app.useScheduler({ path: "src/tasks" })
   */
  useScheduler(tasks: Constructor[] | SchedulerScanOptions = {}) {
    if (Array.isArray(tasks)) {
      for (const task of tasks) {
        if (!this.schedulerTasks.includes(task)) this.schedulerTasks.push(task);
      }
      this.scheduler.addTaskClasses(tasks);
    } else {
      this.registerSchedulerAuto = true;
      if (tasks.path) this.registerSchedulerPath = tasks.path;
    }
    return this;
  }

  /**
   * Register controller classes, or `{ auto: true }` to scan for them.
   * Calling it again adds to the earlier list.
   */
  useControllers(controllers: Constructor[] | AutoControllerOptions) {
    if (Array.isArray(controllers)) {
      for (const controller of controllers) {
        this.explicitControllers.add(controller);
        if (!this.controllers.includes(controller)) {
          this.controllers.push(controller);
        }
      }
    } else {
      this.registerControllerAuto = true;
      if (controllers.path) {
        this.registerControllerPath = controllers.path;
      }
    }
    return this;
  }

  /**
   * Add features made with `Megh.createFeature()`, or `{ auto: true }` to
   * import every feature exported from files under `path` (default
   * `src/features`). Each feature's prefix, middleware, version and filters
   * apply only to its own controllers.
   *
   *   app.useFeatures([users, billing])
   *   app.useFeatures({ auto: true })
   *
   * A controller belongs to one feature. Listing it in two features, or in a
   * feature and in `useControllers([...])`, fails at startup; the app's
   * `useControllers({ auto: true })` scan skips controllers a feature owns.
   */
  useFeatures(features: MeghFeature[] | AutoFeatureOptions) {
    this.assertNotStarted("useFeatures");
    if (Array.isArray(features)) {
      for (const feature of features) this.installFeature(feature);
    } else {
      this.featureScanPath = features.path ?? "src/features";
    }
    return this;
  }

  private installFeature(feature: MeghFeature) {
    if (!isFeature(feature)) {
      throw new SystemUseError(
        "[Megh] useFeatures() expects features made with Megh.createFeature(name).",
      );
    }
    if (this.features.includes(feature)) return;
    if (this.features.some((f) => f.name === feature.name)) {
      throw new SystemUseError(
        `[Megh] Two features are named "${feature.name}". Feature names must be unique.`,
      );
    }
    feature.markInstalled();
    this.features.push(feature);
    this.lifecycleHooks.init.push(...feature.hooks.init);
    this.lifecycleHooks.ready.push(...feature.hooks.ready);
    this.lifecycleHooks.close.push(...feature.hooks.close);
    for (const [name, check] of feature.healthChecks) {
      this.health.add(name, check);
    }
    if (feature.tasks.length) this.useScheduler(feature.tasks);
    if (feature.workers.length) this.useWorkers(feature.workers);
  }

  private async autoFeatures() {
    this.featuresScanned = true;
    const dir = resolveSourceDir(this.featureScanPath!, isTypeScriptRuntime());
    await scanModules(dir, "features", {
      visit: (exports) => {
        for (const exported of exports) {
          if (isFeature(exported)) this.installFeature(exported);
        }
      },
    });
  }

  /** Import controllers from each feature's `useControllers({ auto, path })`. */
  private async scanFeatureControllers() {
    for (const feature of this.features) {
      for (const scanPath of feature.controllerScans) {
        const dir = resolveSourceDir(scanPath, isTypeScriptRuntime());
        await scanModules(dir, `controllers of feature "${feature.name}"`, {
          visit: (exports) => {
            for (const exported of exports) {
              if (
                typeof exported === "function" &&
                isController(exported) &&
                !feature.controllers.includes(exported as Constructor)
              ) {
                feature.controllers.push(exported as Constructor);
              }
            }
          },
        });
      }
    }
  }

  /** Which feature owns each controller; throws on a controller with two owners. */
  private featureOwners(): Map<Function, MeghFeature> {
    const owners = new Map<Function, MeghFeature>();
    for (const feature of this.features) {
      if (feature.version !== undefined && !this.router.hasVersioning()) {
        throw new SystemUseError(
          `[Megh] Feature "${feature.name}" calls useVersion(), but versioning is off. ` +
            "Turn it on with app.useVersioning({ type: 'uri' }) or remove useVersion().",
        );
      }
      for (const controller of feature.controllers) {
        const other = owners.get(controller);
        if (other && other !== feature) {
          throw new SystemUseError(
            `[Megh] ${controller.name} is in two features, "${other.name}" and "${feature.name}". ` +
              "A controller belongs to one feature.",
          );
        }
        if (this.explicitControllers.has(controller)) {
          throw new SystemUseError(
            `[Megh] ${controller.name} is in feature "${feature.name}" and in app.useControllers([...]). ` +
              "Register it in one place: the feature applies its prefix and middleware, the app doesn't.",
          );
        }
        owners.set(controller, feature);
      }
    }
    return owners;
  }

  useStaticFiles(options: StaticFileOptions) {
    this.fastify.register(requireStatic(), options); // ✅ lazy
    return this;
  }

  /**
   * Configure the view engine used by `Results.View()` / `view()`.
   *
   *   app.useViews({ root: "views" });       // views/pages/home.megh.html
   *   app.useViews(engine);                  // an engine you built yourself
   *
   * Templates are cached unless `NODE_ENV` is `"development"`, where a file
   * is recompiled when it changes.
   */
  useViews(options: ViewEngineOptions | ViewEngine = {}) {
    this.viewEngine =
      options instanceof ViewEngine ? options : new ViewEngine(options);
    setViewEngine(this.viewEngine);
    return this;
  }

  /**
   * Use a frontend built by Vite into `public/build`: serves the build at
   * `/build/`, and `@vite('frontend/app.ts')` in a view prints the entry's
   * `<link>` and `<script>` tags from the build manifest. A new build is
   * picked up without a restart, and `useInertia()` takes its version from it.
   *
   *   app.useVite();
   *   app.useVite({ buildDir: "dist/client", base: "/assets/" });
   *
   * The options must match `build.outDir` and `base` in vite.config.
   */
  useVite(options: ViteOptions = {}) {
    this.assertNotStarted("useVite");
    if (this.vite) {
      throw new SystemUseError("[Megh] useVite() is already on.");
    }
    this.vite = new Vite(options);
    installVite(this.fastify, this.vite);
    if (this.vite.serve) {
      this.fastify.register(requireStatic(), {
        root: this.vite.buildDir,
        prefix: this.vite.base,
        // Leave reply.sendFile to an app's own useStaticFiles().
        decorateReply: false,
      });
    }
    return this;
  }

  /**
   * Serve Inertia.js pages: `Results.Inertia("Users/Show", { user })` sends
   * the root view as HTML on a first visit and the page object as JSON to
   * the Inertia client. The root view prints the page with `@inertia`.
   *
   *   app.useViews({ root: "views" });
   *   app.useInertia({ rootView: "app", version: () => manifestHash });
   *
   * Also answers stale asset versions with 409, turns 302 into 303 after
   * PUT/PATCH/DELETE, and with `useSession()` flashes validation errors
   * and sends the client back so the page's `errors` prop shows them.
   */
  useInertia(options: InertiaOptions = {}) {
    this.assertNotStarted("useInertia");
    if (this.inertia) {
      throw new SystemUseError("[Megh] useInertia() is already on.");
    }
    this.inertia = new InertiaConfig(options);
    installInertia(this.fastify, this.inertia);
    this.errorHandler.addFallbackFilter(inertiaValidationFilter);
    return this;
  }

  /**
   * A prop every Inertia page gets. Route props with the same name win. A
   * function is called per request with the request context, so it can
   * read the session; never store per-request data in a plain value.
   *
   *   app.shareInertia("appName", "Megh");
   *   app.shareInertia("flash", ({ session }) => session?.get("status"));
   */
  shareInertia(key: string, value: InertiaSharedProp): this;
  shareInertia(props: Record<string, InertiaSharedProp>): this;
  shareInertia(
    key: string | Record<string, InertiaSharedProp>,
    value?: InertiaSharedProp,
  ) {
    if (!this.inertia) {
      throw new SystemUseError(
        "[Megh] Call useInertia() before shareInertia().",
      );
    }
    if (typeof key === "string") this.inertia.share(key, value);
    else for (const [k, v] of Object.entries(key)) this.inertia.share(k, v);
    return this;
  }

  /** The engine set by `useViews()`, for `share()` and `directive()`. */
  getViews(): ViewEngine {
    if (!this.viewEngine) this.useViews();
    return this.viewEngine!;
  }

  /**
   * Compress responses (gzip, deflate, brotli) for clients that accept it,
   * with `@fastify/compress`. Options are passed to it; by default bodies
   * under 1024 bytes are sent as they are.
   *
   *   app.useCompression()
   *   app.useCompression({ encodings: ['gzip'] })
   */
  /**
   * Trace every request with OpenTelemetry: one SERVER span per request,
   * named after the route, continuing an incoming `traceparent`. Needs
   * `@opentelemetry/api`; set up the SDK and exporter before the app starts.
   *
   *   app.useTracing({ ignore: ['/health', '/ready'] })
   */
  useTracing(options: TracingOptions = {}) {
    this.assertNotStarted("useTracing");
    if (this.usesTracing) {
      throw new SystemUseError("[Megh] useTracing() is already on.");
    }
    this.usesTracing = true;
    registerTracing(this.fastify, options);
    return this;
  }

  /**
   * Serve live metrics, logs, routes and service status for `megh monit`:
   * `GET /_megh/monitor` (snapshot) and `GET /_megh/monitor/stream` (SSE).
   *
   *   app.useMonitor()                                   // this machine only
   *   app.useMonitor({ token: process.env.MEGH_MONITOR_TOKEN })
   *
   * Without a token only loopback requests are answered, and production
   * refuses to start.
   */
  useMonitor(options: MonitorOptions = {}) {
    this.assertNotStarted("useMonitor");
    if (this.monitor) {
      throw new SystemUseError("[Megh] useMonitor() is already on.");
    }
    const monitor = new Monitor(
      {
        name:
          renamedEnv("APP_NAME", "MEGH_APP_NAME").value ??
          process.env.npm_package_name ??
          require("path").basename(process.cwd()),
        services: () => this.monitorServices(),
        health: () => this.health.run(5000, this.isDevelopment()),
      },
      options,
    );
    if (!monitor.hasToken && isProduction()) {
      throw new SystemUseError(
        "[Megh] useMonitor() needs a token in production. Set MEGH_MONITOR_TOKEN or pass { token }.",
      );
    }
    monitor.install(this.fastify);
    this.monitor = monitor;
    return this;
  }

  private monitorServices(): MonitorService[] {
    const on = (name: string, enabled: boolean, detail?: string) => ({
      name,
      enabled,
      ...(detail ? { detail } : {}),
    });
    const checks = this.health.names();
    return [
      on("Mail", this.usesMail),
      on("Cache", this.usesCache),
      on("Storage", this.usesStorage),
      on("Messaging", this.usesMessaging || Messaging.isConfigured),
      on(
        "Queue workers",
        this._workers.length > 0,
        this._workers.length ? `${this._workers.length} running` : undefined,
      ),
      on(
        "Scheduler",
        this.schedulerTasks.length > 0 || this.registerSchedulerAuto,
        this.schedulerTasks.length
          ? `${this.schedulerTasks.length} task classes`
          : undefined,
      ),
      on("Socket.IO", this._hasWebsocket),
      on("Sessions", this.usesSession),
      on("CSRF protection", Boolean(this.csrfOptions)),
      on("Rate limit", Boolean(this.rateLimitOptions)),
      on("Security headers", this.usesSecurityHeaders),
      on("Compression", this.usesCompression),
      on("Tracing", this.usesTracing),
      on("Views", Boolean(this.viewEngine)),
      on("Vite", Boolean(this.vite)),
      on("Inertia", Boolean(this.inertia)),
      on(
        "Health checks",
        checks.length > 0,
        checks.length ? checks.join(", ") : undefined,
      ),
      on(
        "Plugins",
        this.pluginNames.length > 0,
        this.pluginNames.length ? this.pluginNames.join(", ") : undefined,
      ),
    ];
  }

  useCompression(options: CompressionOptions = {}) {
    this.assertNotStarted("useCompression");
    if (this.usesCompression) {
      throw new SystemUseError("[Megh] useCompression() is already on.");
    }
    this.usesCompression = true;
    this.fastify.register(requireCompress(), { global: true, ...options });
    return this;
  }

  /**
   * Cookie sessions for server-rendered apps. The cookie carries only a
   * signed random ID; the data stays on the server, in memory by default.
   * Inject the session with `@Session()`; views get it as `session`.
   *
   *   app.useSession({ secret: process.env.SESSION_SECRET })
   *   app.useSession({ maxAge: "7 days", redis: new Redis() })
   *
   * Call `session.regenerate()` when a user logs in and `session.destroy()`
   * when they log out.
   *
   * Also parses `application/x-www-form-urlencoded` bodies, what a plain
   * `<form method="post">` sends (a logout button, a login form), unless a
   * parser for that type is registered by the time the app starts.
   */
  useSession(options: SessionOptions = {}) {
    this.assertNotStarted("useSession");
    if (this.usesSession) {
      throw new SystemUseError("[Megh] useSession() is already on.");
    }
    this.sessions = installSession(this.fastify, options);
    this.usesSession = true;
    if (this.sessions.ownsStore) this.ownedSessionStore = this.sessions.store;
    if (options.loginPath !== undefined) {
      this.errorHandler.addFallbackFilter(
        loginRedirectFilter(options.loginPath),
      );
    }
    return this;
  }

  /**
   * Refuse POST, PUT, PATCH and DELETE requests without a valid CSRF token,
   * with a 403 {@link CsrfException}. Needs `useSession()`.
   *
   *   app.useSession({ loginPath: "/login" });
   *   app.useCsrf({ except: ["/webhooks/*"] });
   *
   * Forms send the token with `@csrf`, scripts in an `X-CSRF-Token` header.
   * Inertia sends it by itself. Requests with a bearer token and no session
   * aren't checked.
   */
  useCsrf(options: CsrfOptions = {}) {
    this.assertNotStarted("useCsrf");
    if (this.csrfOptions) {
      throw new SystemUseError("[Megh] useCsrf() is already on.");
    }
    assertCsrfOptions(options);
    this.csrfOptions = options;
    return this;
  }

  /**
   * Define a gate: a named permission check for the authenticated user,
   * used with `@can` / `@cannot` in views and `gate` in code. Guests are
   * denied without calling it.
   *
   *   app.defineGate("edit-post", (user: User, post: Post) => user.id === post.authorId)
   *
   *   @can('edit-post', post) <a href="/posts/{{ post.id }}/edit">Edit</a> @endcan
   *   gate.authorize("edit-post", post) // in a controller: 401 / 403 when denied
   */
  defineGate<TUser = any, TArgs extends unknown[] = any[]>(
    name: string,
    check: GateCheck<TUser, TArgs>,
  ) {
    defineGate(name, check as GateCheck, this.gateRegistry);
    return this;
  }

  /**
   * Let HTML forms send PUT, PATCH and DELETE. The form POSTs with a hidden
   * `_method` field, which `@method('PUT')` renders in a view, and the
   * request goes to the route for that method:
   *
   *   <form method="post" action="/todos/1">
   *     @method('DELETE')
   *     <button>Delete</button>
   *   </form>
   *
   * Only urlencoded form POSTs are rerouted. Also parses
   * `application/x-www-form-urlencoded` bodies for `@Body()`, unless a parser
   * for that type is already registered.
   */
  useMethodOverride() {
    this.assertNotStarted("useMethodOverride");
    if (this.usesMethodOverride) {
      throw new SystemUseError("[Megh] useMethodOverride() is already on.");
    }
    this.usesMethodOverride = true;
    installMethodOverride(this.fastify);
    return this;
  }

  /**
   * Put `prefix` in front of every controller and inline route:
   * `setGlobalPrefix('/api')` serves `@Get('/users')` at `/api/users`.
   * Health routes and the API docs page keep their own paths; `exclude`
   * lists more routes to leave alone (paths as declared, or RegExps).
   */
  setGlobalPrefix(
    prefix: string,
    options: { exclude?: (string | RegExp)[] } = {},
  ) {
    this.assertNotStarted("setGlobalPrefix");
    this.router.setGlobalPrefix(prefix, options.exclude);
    return this;
  }

  /**
   * Version controller routes with `@Version()`, in the path
   * (`{ type: 'uri' }`: `/v1/users`) or from a header
   * (`{ type: 'header' }`: `X-API-Version: 1`).
   */
  useVersioning(options: VersioningOptions) {
    this.assertNotStarted("useVersioning");
    this.router.setVersioning(options);
    return this;
  }

  /**
   * Validate environment variables against a DTO class when the app starts,
   * so a missing or malformed variable fails at boot with every problem
   * listed. Numbers and booleans are converted before validating.
   *
   *   class Env {
   *     @IsInt() PORT: number;
   *     @IsString() DATABASE_URL: string;
   *   }
   *   app.useEnvSchema(Env)
   *
   * `validateEnv(Env)` returns the converted values anywhere else.
   */
  useEnvSchema(schema: Constructor<object>) {
    this.assertNotStarted("useEnvSchema");
    this.envSchemas.push(schema);
    return this;
  }

  useGlobal(options: GlobalOptions) {
    if (options.cors) this.useCors(options.cors);
    if (options.openApi) this.useOpenApi(options.openApi);
    if (options.controllers) this.useControllers(options.controllers);
    if (options.middlewares) this.useMiddlewares(options.middlewares);
    if (options.interceptors) this.useInterceptors(options.interceptors);
    if (options.authorization) this.useAuthorization(options.authorization);
    if (options.multipart) this.useMultipart(options.multipart);
    if (options.staticFiles) this.useStaticFiles(options.staticFiles);
    if (options.views) this.useViews(options.views);
    if (options.methodOverride) this.useMethodOverride();
    if (options.compression)
      this.useCompression(
        options.compression === true ? {} : options.compression,
      );
    if (options.securityHeaders)
      this.useSecurityHeaders(
        options.securityHeaders === true ? {} : options.securityHeaders,
      );
    if (options.rateLimit)
      this.useRateLimit(options.rateLimit === true ? {} : options.rateLimit);
    if (options.scheduler) this.useScheduler(options.scheduler);
    return this;
  }

  useSocketIo(options?: SocketIoOptions) {
    this._hasWebsocket = true;
    this.fastify.register(requireSocketIo(), options ?? {}); // ✅ lazy
    return this;
  }

  /**
   * Configure messaging: the transport distributed events (and, on RabbitMQ,
   * queues) travel on. Without this call Megh reads `MEGH_MESSAGING_TRANSPORT`
   * and `MEGH_MESSAGING_URL`, and falls back to the in-process memory transport.
   *
   *   app.useMessaging() // from the environment
   *   app.useMessaging({ transport: "redis", url: process.env.REDIS_URL })
   *   app.useMessaging({ transport: "rabbitmq", url: "amqps://...", retry: { retries: 5 } })
   *
   * Adds a `messaging` readiness check, and closes the transport on shutdown.
   */
  useMessaging(config: MessagingConfig = {}) {
    this.assertNotStarted("useMessaging");
    Messaging.configure(config);
    this.usesMessaging = true;
    this.health.add("messaging", () => Messaging.ping());
    return this;
  }

  /**
   * Register queue workers: `@AppWorker` classes and `@AppQueue` classes.
   *
   *   app.useWorkers([EmailQueue, ReportWorker])
   *
   * They start when the app starts (`run()`, `runWorkers()` or `MeghTest`),
   * after the `onInit` hooks, so the database and config are ready when the
   * first job arrives. Registered after the app started, a worker starts at
   * once. Workers are closed automatically when the application shuts down.
   *
   * `megh worker:run` (or `app.runWorkers()`) runs them in a process of
   * their own, without the HTTP server.
   */
  useWorkers(workers: Constructor<object>[]) {
    if (!Array.isArray(workers)) {
      throw new SystemUseError(
        "[Megh] useWorkers expects an array of queue or worker classes, e.g. app.useWorkers([EmailQueue]).",
      );
    }

    for (const worker of workers) {
      if (typeof worker !== "function") {
        throw new SystemUseError(
          "[Megh] useWorkers expects queue or worker classes, e.g. app.useWorkers([EmailQueue]).",
        );
      }
      if (this.workerClasses.includes(worker)) continue;
      this.workerClasses.push(worker);
      if (this.workersStarted) this.startWorker(worker);
    }

    return this;
  }

  /** @deprecated Use {@link MeghApplication.useWorkers}. Removed in 1.0. */
  useWorker(workers: Constructor<object>[]) {
    warnDeprecated("app.useWorker()", "app.useWorkers()");
    return this.useWorkers(workers);
  }

  /**
   * Resolve a worker through the container, which starts it: `@AppQueue` boots
   * its worker in the constructor; `@AppWorker` starts here.
   */
  private startWorker(worker: Constructor<object>) {
    const instance = Container.get(worker) as {
      start?: () => void;
      isRunning?: () => boolean;
    };
    if (typeof instance?.start === "function" && !instance.isRunning?.()) {
      instance.start();
    }
    if (!this._workers.includes(instance)) this._workers.push(instance);
  }

  private startWorkers(workers: Constructor<object>[] = this.workerClasses) {
    this.workersStarted = true;
    for (const worker of workers) this.startWorker(worker);
  }

  /**
   * Run queue workers in this process, without the HTTP server: what
   * `megh worker:run` does. Starts the app the way `run()` does up to its
   * `onInit` hooks (settings checks, features, database), then starts the
   * workers, and closes them on SIGTERM or SIGINT. Controllers, scheduled
   * tasks, `@Listener` classes and the `onReady` hooks don't run.
   *
   *   await app.runWorkers();                 // every useWorkers([...]) class
   *   await app.runWorkers([EmailWorker]);    // just these
   *   await app.runWorkers(["email"]);        // by class name or queue name
   *
   * A name is looked up among the classes passed to `useWorkers()` and every
   * loaded `@AppWorker` class. Resolves to the class names started.
   */
  async runWorkers(
    workers?: (Constructor<object> | string)[],
    options: { shutdownTimeout?: number } = {},
  ): Promise<string[]> {
    if (this.alreadyRun) throw new SystemUseError("App already running");
    // Features add their workers when they're installed, scanned ones at startup.
    if (this.featureScanPath !== undefined) await this.autoFeatures();
    const selected = this.selectWorkers(workers);
    this.alreadyRun = true;

    const timeout = options.shutdownTimeout ?? 10_000;
    const log = internalLogger("queue");
    const gracefulStop = async (signal: NodeJS.Signals) => {
      log.info({ signal }, "Stopping workers");
      const timer = setTimeout(() => {
        log.error({ timeout }, "Shutdown timed out; exiting");
        process.exit(1);
      }, timeout);
      timer.unref();
      try {
        await this.close();
        process.exit(0);
      } catch (err) {
        log.error({ err }, "Shutdown failed");
        process.exit(1);
      }
    };

    this.starting = this.startup({ scheduler: false, workersOnly: selected });
    await this.starting;
    this.signalHandler = gracefulStop;
    process.once("SIGTERM", gracefulStop);
    process.once("SIGINT", gracefulStop);

    for (const w of selected) {
      const queue = workerTarget(w)?.queue;
      const instance = Container.get(w) as any;
      // A MeghQueue knows its transport; a MeghWorker's backend does.
      const transport = instance?.transport ?? instance?.backend?.transport;
      log.info(
        { worker: w.name, queue, transport },
        `Worker ${w.name} is processing "${queue}"`,
      );
      if (transport === "memory") {
        log.warn(
          { worker: w.name, queue },
          `${w.name} uses the memory transport, which only sees jobs added in this process. ` +
            "To take jobs from the app, use transport: \"redis\" or \"messaging\".",
        );
      }
    }
    return selected.map((w) => w.name);
  }

  /** The classes runWorkers() starts: all registered, or those named. */
  private selectWorkers(
    workers?: (Constructor<object> | string)[],
  ): Constructor<object>[] {
    if (!workers?.length) {
      if (!this.workerClasses.length) {
        throw new SystemUseError(
          "[Megh] No workers to run: register them with app.useWorkers([...]) or name them, e.g. megh worker:run EmailWorker.",
        );
      }
      return [...this.workerClasses];
    }
    const known = [
      ...this.workerClasses,
      ...(getRegisteredWorkers() as Constructor<object>[]).filter(
        (w) => !this.workerClasses.includes(w),
      ),
    ];
    const selected: Constructor<object>[] = [];
    for (const wanted of workers) {
      const matches =
        typeof wanted === "function"
          ? [wanted]
          : known.filter(
              (w) => w.name === wanted || workerTarget(w)?.queue === wanted,
            );
      if (!matches.length) {
        const names = known.map((w) => w.name).join(", ") || "none";
        throw new SystemUseError(
          `[Megh] No worker named "${wanted}" (a class name or queue name). Known workers: ${names}.`,
        );
      }
      for (const worker of matches) {
        const target = workerTarget(worker);
        if (!target) {
          throw new SystemUseError(
            `[Megh] ${worker.name} is not a worker: decorate it with @AppWorker({ queue }) or @AppQueue({ name }).`,
          );
        }
        if (!target.consumes) {
          throw new SystemUseError(
            `[Megh] ${worker.name} only adds jobs to "${target.queue}" (worker: false), so there is nothing to run.`,
          );
        }
        if (!selected.includes(worker)) selected.push(worker);
      }
    }
    return selected;
  }

  /** Close every registered worker, releasing their Redis connections. */
  private async _closeWorkers() {
    await Promise.all(
      this._workers.map(async (w) => {
        try {
          await w?.close?.();
        } catch (err) {
          internalLogger("queue").error({ err }, "Failed to close worker");
        }
      }),
    );
    this._workers = [];
  }

  /**
   * True only when `NODE_ENV` is exactly `"development"`. An unset
   * `NODE_ENV` counts as production, so dev-only features (API docs,
   * detailed errors) stay off unless explicitly enabled.
   */
  isDevelopment() {
    return process.env.NODE_ENV === "development";
  }

  private async _mapControllers() {
    this.routesMapped = true;
    // Load the plugins registered so far (compression, CORS, ...) first:
    // some, like @fastify/compress, hook into routes as they are added.
    await this.fastify.after();
    await this.scanFeatureControllers();
    const owners = this.featureOwners();
    const safeControllers = (this.controllers ?? []).filter(
      (c) => c != null && typeof c === "function" && !owners.has(c),
    );
    const assertController = (controller: Function) => {
      if (!isController(controller)) {
        throw new SystemUseError(
          `${controller.name || "Class"} is not a controller. Add @Controller() to the class.`,
        );
      }
    };
    for (const controller of safeControllers) {
      assertController(controller);
      await this.router.buildController(controller);
    }
    for (const feature of this.features) {
      const options = feature.routeOptions();
      for (const controller of feature.controllers) {
        assertController(controller);
        await this.router.buildController(controller, options);
      }
    }
  }

  private _resolveControllerDir(dir?: string) {
    return resolveSourceDir(
      dir ?? this.registerControllerPath ?? "src",
      isTypeScriptRuntime(),
    );
  }

  private async autoControllers(controllersPath?: string) {
    const conDir = this._resolveControllerDir(controllersPath);
    // Without a path, look in every folder named `controllers` under src/:
    // src/controllers/** and module folders such as src/users/controllers/**.
    const inControllersFolder = (file: string) =>
      file.split(/[\\/]/).slice(0, -1).includes("controllers");
    const scanAll =
      controllersPath !== undefined ||
      this.registerControllerPath !== undefined;

    await scanModules(conDir, "controllers", {
      include: (file) => scanAll || inControllersFolder(file),
      visit: (exports) => this.collectControllers(exports),
    });
  }

  private collectControllers(exports: unknown[]) {
    for (const exported of exports) {
      if (
        typeof exported === "function" &&
        isController(exported) &&
        !this.controllers.includes(exported)
      ) {
        this.controllers.push(exported);
      }
    }
  }

  private handleSocket(socket: any) {
    // ✅ lazy — only resolve socket services when socket actually connects
    try {
      const { SocketContextService } = require("../events/socket-dispatcher");
      const { EventSubscriberRegistry } = require("../events/event-subscriber");
      const contextService = Container.get(SocketContextService) as any;
      const subscriberRegistry = Container.get(EventSubscriberRegistry) as any;

      subscriberRegistry.register(socket);

      const originalOn = socket.on.bind(socket);
      socket.on = (event: string, handler: Function) => {
        return originalOn(event, (...args: any[]) => {
          contextService.run(socket, () => handler(...args));
        });
      };
    } catch (e) {
      internalLogger("realtime").warn({ err: e }, "Socket handler error");
    }
  }

  // ── Functional routing proxies ───────────────────────────────────────────

  mapGet(path: string, fn: InlineHandler): InlineRoute;
  mapGet<T extends RouteHandler>(path: string, fn: T): InlineRoute;
  mapGet(path: string = "", fn: RouteHandler): InlineRoute {
    return this.router.mapGet(path, fn);
  }
  mapPost(path: string, fn: InlineHandler): InlineRoute;
  mapPost<T extends RouteHandler>(path: string, fn: T): InlineRoute;
  mapPost(path: string = "", fn: RouteHandler): InlineRoute {
    return this.router.mapPost(path, fn);
  }
  mapPut(path: string, fn: InlineHandler): InlineRoute;
  mapPut<T extends RouteHandler>(path: string, fn: T): InlineRoute;
  mapPut(path: string = "", fn: RouteHandler): InlineRoute {
    return this.router.mapPut(path, fn);
  }
  mapPatch(path: string, fn: InlineHandler): InlineRoute;
  mapPatch<T extends RouteHandler>(path: string, fn: T): InlineRoute;
  mapPatch(path: string = "", fn: RouteHandler): InlineRoute {
    return this.router.mapPatch(path, fn);
  }
  mapDelete(path: string, fn: InlineHandler): InlineRoute;
  mapDelete<T extends RouteHandler>(path: string, fn: T): InlineRoute;
  mapDelete(path: string = "", fn: RouteHandler): InlineRoute {
    return this.router.mapDelete(path, fn);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  /**
   * Run `hook` during `run()`, after the database connects and before routes
   * are mapped and the server listens. A rejected hook aborts startup.
   */
  onInit(hook: LifecycleHook) {
    this.assertNotStarted("onInit");
    this.lifecycleHooks.init.push(hook);
    return this;
  }

  /** Run `hook` once the server is listening. */
  onReady(hook: LifecycleHook) {
    this.assertNotStarted("onReady");
    this.lifecycleHooks.ready.push(hook);
    return this;
  }

  /**
   * Run `hook` when the app shuts down: on `close()`, SIGTERM or SIGINT.
   * Close hooks run in reverse registration order, after the server has
   * stopped accepting requests. A failing hook is logged and the rest still run.
   */
  onClose(hook: LifecycleHook) {
    this.lifecycleHooks.close.push(hook);
    return this;
  }

  /**
   * Shut the app down: stop the HTTP server (waiting for in-flight requests),
   * stop scheduled tasks and queue workers, then run the `onClose` hooks.
   * Calling it again returns the same shutdown.
   */
  close(): Promise<void> {
    this.closing ??= this._close();
    return this.closing;
  }

  private async _close() {
    if (this.signalHandler) {
      process.removeListener("SIGTERM", this.signalHandler);
      process.removeListener("SIGINT", this.signalHandler);
      this.signalHandler = null;
    }
    // Let a startup in progress (MeghTest's, or run()'s before it listens)
    // finish first: closing Fastify mid-startup leaves it hanging.
    if (this.starting) await this.starting.catch(() => {});
    await this.fastify.close();
    // Stops every job and waits for runs already in progress.
    await this.scheduler.stopAll();
    await this._closeWorkers();
    // Listeners first, so nothing is mid-delivery when the transport closes.
    await stopListeners();
    if (this.usesMessaging || Messaging.isConfigured) {
      try {
        await Messaging.close();
      } catch (err) {
        internalLogger("app").error({ err }, "Closing messaging failed");
      }
    }
    if (this.usesCache) {
      try {
        await CacheManager.close();
      } catch (err) {
        internalLogger("app").error({ err }, "Closing the cache failed");
      }
    }
    if (this.ownedRateLimitStore) {
      try {
        await this.ownedRateLimitStore.close?.();
      } catch (err) {
        internalLogger("app").error({ err }, "Closing the rate limiter failed");
      }
      this.ownedRateLimitStore = null;
    }
    if (this.ownedSessionStore) {
      try {
        await this.ownedSessionStore.close?.();
      } catch (err) {
        internalLogger("app").error(
          { err },
          "Closing the session store failed",
        );
      }
      this.ownedSessionStore = null;
    }
    if (this.usesMail) {
      try {
        await Mailer.close();
      } catch (err) {
        internalLogger("app").error(
          { err },
          "Closing the mail transports failed",
        );
      }
    }
    if (this.usesStorage) {
      try {
        await Storage.close();
      } catch (err) {
        internalLogger("app").error(
          { err },
          "Closing the storage disks failed",
        );
      }
    }
    releaseGateRegistry(this.gateRegistry);
    for (const hook of [...this.lifecycleHooks.close].reverse()) {
      try {
        await hook();
      } catch (err) {
        internalLogger("app").error({ err }, "onClose hook failed");
      }
    }
  }

  /**
   * Auth settings are read when routes are built, after the `onInit` hooks.
   * Later calls would be silently ignored, leaving routes unprotected.
   */
  private assertRoutesNotBuilt(method: string) {
    if (this.routesBuilt) {
      throw new SystemUseError(
        `${method}() must be called before run() or in an onInit hook; routes are already built, so it would have no effect.`,
      );
    }
  }

  private assertNotStarted(method: string) {
    if (this.alreadyRun) {
      throw new SystemUseError(`${method}() must be called before run()`);
    }
  }

  private async runHooks(hooks: LifecycleHook[]) {
    for (const hook of hooks) {
      await hook();
    }
  }

  // ── Run ──────────────────────────────────────────────────────────────────

  private async _autoSchedulerTasks(): Promise<void> {
    const resolvedDir = resolveSourceDir(
      this.registerSchedulerPath,
      isTypeScriptRuntime(),
    );
    await scanModules(resolvedDir, "tasks", {
      visit: (exports) => this.collectTasks(exports),
    });
  }

  private collectTasks(exports: unknown[]) {
    for (const exported of exports) {
      if (
        typeof exported === "function" &&
        isScheduledTask(exported) &&
        !this.schedulerTasks.includes(exported)
      ) {
        this.schedulerTasks.push(exported);
        this.scheduler.addTaskClasses([exported as Constructor]);
      }
    }
  }

  /** Rate limiting, error handling, Fastify `ready()` and Socket.IO. */
  private async finishStartup() {
    this.installRateLimiting();
    this.installErrorHandling();
    // Session apps post forms; without a parser Fastify answers 415.
    if (this.usesSession) addFormParserLast(this.fastify);
    if (this.csrfOptions) {
      if (!this.sessions) {
        throw new SystemUseError(
          "[Megh] useCsrf() needs sessions: call app.useSession() too.",
        );
      }
      installCsrf(this.fastify, this.sessions, {
        ...this.csrfOptions,
        cookie: this.csrfOptions.cookie ?? Boolean(this.inertia),
      });
    }

    await this.fastify.ready();

    if (this._hasWebsocket) {
      // @ts-ignore
      if (!this.fastify.io) {
        throw new Error(
          "Socket.IO not initialized. Make sure fastify-socket.io is registered correctly.",
        );
      }
      // ✅ lazy — resolve SocketIoServer token only when websocket is ready
      try {
        const { SocketIoServer } = require("../realtime/websocket");
        // @ts-ignore
        Container.set(SocketIoServer, this.fastify.io);
        // The app's authentication handler(s) run on the handshake and set
        // socket.data.user, which @PrivateChannel listeners require.
        const authentications = this.router.getAuthenticationHandlers();
        if (authentications.length > 0) {
          const { handshakeAuthentication } = require("../realtime/handshake");
          // @ts-ignore
          this.fastify.io.use(
            handshakeAuthentication(
              authentications.map((cls) => Container.get(cls) as any),
            ),
          );
        }
        // @ts-ignore
        await this.fastify.io.on("connection", this.handleSocket.bind(this));
      } catch (e) {
        internalLogger("realtime").warn({ err: e }, "WebSocket setup error");
      }
    }
  }

  /**
   * Start the server.
   *
   *   await app.run(3000)
   *   await app.run(3000, { host: "127.0.0.1" })
   *
   * The port defaults to the `PORT` environment variable, else `4000`. The
   * host defaults to the `HOST` environment variable, else `0.0.0.0` so the
   * app is reachable inside containers.
   */
  async run(
    port?: number,
    options?: RunOptions | CallableFunction,
  ): Promise<void> {
    const fn = typeof options === "function" ? options : options?.onListen;
    const runOptions: RunOptions = typeof options === "object" ? options : {};
    if (this.alreadyRun) throw new SystemUseError("App already running");
    const listenPort = port ?? portFromEnv();
    this.alreadyRun = true;

    this.starting = this.startup({ scheduler: true });
    await this.starting;

    const timeout = runOptions.shutdownTimeout ?? 10_000;
    const gracefulStop = async (signal: NodeJS.Signals) => {
      const log = internalLogger("app");
      log.info({ signal }, "Shutting down");
      // A hung close (open keep-alive sockets, a stuck hook) must not keep
      // the process alive forever.
      const timer = setTimeout(() => {
        log.error({ timeout }, "Shutdown timed out; exiting");
        process.exit(1);
      }, timeout);
      timer.unref();
      try {
        await this.close();
        process.exit(0);
      } catch (err) {
        log.error({ err }, "Shutdown failed");
        process.exit(1);
      }
    };
    this.signalHandler = gracefulStop;
    process.once("SIGTERM", gracefulStop);
    process.once("SIGINT", gracefulStop);

    const host = runOptions.host ?? process.env.HOST ?? "0.0.0.0";
    let address: string;
    try {
      address = await this.fastify.listen({ port: listenPort, host });
    } catch (err) {
      process.removeListener("SIGTERM", gracefulStop);
      process.removeListener("SIGINT", gracefulStop);
      this.signalHandler = null;
      await this.scheduler.stopAll();
      throw err;
    }
    internalLogger("app").info(
      { address },
      `Application running on ${address}`,
    );
    await this.runHooks(this.lifecycleHooks.ready);
    if (fn) fn();
  }

  /**
   * Start the app the way `run()` does, without listening on a port or
   * installing signal handlers: validate settings, set up OpenAPI, run the
   * `onInit` hooks, find and map controllers and inline routes, set up
   * Socket.IO, start `@Listener` classes, then run the `onReady` hooks.
   * Scheduled tasks are found but only started with `scheduler: true`, so
   * cron jobs don't fire during tests; `close()` stops them either way.
   *
   * Used by `MeghTest`. Calling it again (or after `run()`) returns the same
   * startup. @internal
   */
  startForTest(options: { scheduler?: boolean; errorDetails?: boolean } = {}) {
    this.exposeErrorDetails = options.errorDetails ?? true;
    if (this.starting) return this.starting;
    this.alreadyRun = true;
    this.starting = (async () => {
      await this.startup({ scheduler: options.scheduler ?? false });
      await this.runHooks(this.lifecycleHooks.ready);
    })();
    return this.starting;
  }

  /**
   * Everything `run()` does before it listens. With `workersOnly`
   * (`runWorkers()`), only the settings checks, features and `onInit` hooks
   * run, then those workers start.
   */
  private async startup(options: {
    scheduler: boolean;
    workersOnly?: Constructor<object>[];
  }): Promise<void> {
    // Settings first: a bad environment or config fails before anything starts.
    for (const schema of this.envSchemas) validateEnv(schema);
    validateConfigSchemas();

    if (this.hasSwagger && !options.workersOnly) {
      await this.initSwagger(this.globalSwaggerOptions);
    }

    // Scanned features add their own init hooks, so they load first.
    if (this.featureScanPath !== undefined && !this.featuresScanned) {
      await this.autoFeatures();
    }

    await this.runHooks(this.lifecycleHooks.init);

    if (options.workersOnly) {
      try {
        this.startWorkers(options.workersOnly);
      } catch (err) {
        await this._closeWorkers();
        throw err;
      }
      return;
    }

    if (this.registerControllerAuto) {
      await this.autoControllers();
    }

    await this._mapControllers();
    this.router.processFunctionalRoutes();
    this.routesBuilt = true;
    // Every DTO a route uses is loaded by now.
    warnAboutSlowPatterns();

    // Start scheduler after DB is ready and controllers are mapped,
    // but before the HTTP server starts accepting traffic.
    if (this.registerSchedulerAuto) {
      await this._autoSchedulerTasks();
    }
    if (options.scheduler && this.schedulerTasks.length > 0) {
      this.scheduler.start();
    }

    try {
      await this.finishStartup();
      // @Listener classes: local ones join the in-process registry,
      // distributed ones subscribe on the transport (and fail fast in
      // production on a transport that can't reach other replicas).
      if (getRegisteredListeners().length > 0) await startListeners();
      // After the onInit hooks, so the database is ready for the first job.
      this.startWorkers();
      // The database is connected by now (init hooks ran), so the relay can
      // publish what an earlier run left in the outbox.
      if (this.usesMessaging) Messaging.startOutboxRelay();
    } catch (err) {
      // Startup failed after the jobs started: stop them, or their timers
      // keep running (and the process alive) for an app that never served.
      await this.scheduler.stopAll();
      await stopListeners();
      await this._closeWorkers();
      throw err;
    }
  }
}

/** The port from the `PORT` environment variable, else 4000. */
function portFromEnv(): number {
  const raw = process.env.PORT?.trim();
  if (!raw) return 4000;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new SystemUseError(
      `Invalid PORT "${process.env.PORT}": expected a whole number from 0 to 65535.`,
    );
  }
  return port;
}

/** The security scheme and requirement for `useOpenApi({ auth })`. */
function openApiSecurity(
  auth: OpenApiUiOptions["auth"],
):
  { requirement: Record<string, string[]>; scheme: [string, any] } | undefined {
  if (!auth) return undefined;
  const [name, scheme] =
    auth === "bearer"
      ? ["bearerAuth", { type: "http", scheme: "bearer", bearerFormat: "JWT" }]
      : auth === "apiKey"
        ? ["apiKey", { type: "apiKey", in: "header", name: "X-API-Key" }]
        : ["auth", auth];
  return { requirement: { [name]: [] }, scheme: [name, scheme] };
}
