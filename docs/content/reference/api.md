---
title: API Reference
description: Every public export of @meghjs/core, grouped by area, with signatures for the application methods and decorators.
outline: [2, 3]
---

# API Reference

This page lists the public exports of `@meghjs/core`, grouped by area. Each
group links to the guide that explains it in depth. Everything here is
imported from the package root:

```ts
import { Megh, Controller, Get, Results } from "@meghjs/core";
```

The command-line tool, `@meghjs/cli`, is documented separately under
[CLI](/cli/basic).

Signatures are shown as TypeScript. Optional parameters end in `?`, and
`Constructor<T>` means a class that builds a `T`.

## Application

Guides: [Usage](/getting-started/usage), [Application](/getting-started/application).

### Creating an application

| Export | Kind | Description |
| --- | --- | --- |
| `Megh` | class | Entry point. `Megh.createApplication(options?)` returns the application, `Megh.createFeature(name)` a feature. For tests, see [`MeghTest`](#testing). |
| `MeghApplication` | class | The application object returned by `Megh.createApplication()`. Its methods are listed below. |

<!-- no-check: signatures -->
```ts
Megh.createApplication(options?: MeghApplicationOptions): MeghApplication
MeghTest.createTestApplication(options: TestAppOptions): TestApplication
```

`Megh.createApplication()` returns a new application on every call, so one
process can run several. To use the same app in other files, export it.

`MeghApplicationOptions` fields:

| Option | Type | Description |
| --- | --- | --- |
| `server` | `FastifyServerOptions` | Options passed to the Fastify instance. |
| `requestId` | `RequestIdOptions` | Request ID header and generator, or `false` to turn request IDs off. |
| `experimental` | `ExperimentalOptions` | `{ compiledValidation?: boolean }`. Defaults to the `MEGH_COMPILED_VALIDATION` environment variable. |
| `plugins` | `MeghPlugin[]` | Plugins to register explicitly. |
| `autoloadPlugins` | `boolean` | Find plugins among the app's dependencies. Defaults to `true`. |

### MeghApplication methods

Every `use*`, `on*` and `addHealthCheck` method returns the application, so
calls chain.

#### Features

| Method | Description |
| --- | --- |
| `useControllers(controllers: Constructor[] \| { auto: true; path?: string })` | Register controller classes, or scan a directory for them. |
| `useCors(options: CorsOptions)` | Enable CORS through `@fastify/cors`. |
| `useSecurityHeaders(options?: SecurityHeadersOptions)` | Send CSP, HSTS, `X-Frame-Options`, `nosniff` and other security headers on every response. Throws if called twice. See [Security](/production/security#add-security-headers). |
| `useCsrf(options?: CsrfOptions)` | Refuse POST, PUT, PATCH and DELETE requests without a valid CSRF token (403). Needs `useSession()`. Throws if called twice. See [Security](/production/security#turn-on-csrf-protection). |
| `useRateLimit(options?: RateLimitOptions)` | Limit requests per client per window (default 100 a minute per IP, in memory) and answer 429 over it. Throws if called twice. See [Security](/production/security#add-rate-limits). |
| `useMultipart(options?: MultipartOptions)` | Enable multipart bodies through `@fastify/multipart`. Defaults: `attachFieldsToBody: true`, 10 MB file size limit. |
| `useStaticFiles(options: StaticFileOptions)` | Serve static files through `@fastify/static`: `{ root, prefix?, ... }`. |
| `useCompression(options?: CompressionOptions)` | Compress responses through `@fastify/compress`. |
| `useMethodOverride()` | Route a form POST with `_method=PUT\|PATCH\|DELETE` (urlencoded or multipart) to that method's route, and parse urlencoded bodies. Throws if called twice. See [Views](/advanced/views#forms). |
| `setGlobalPrefix(prefix: string, options?: { exclude?: (string \| RegExp)[] })` | Serve controller and inline routes under `prefix`. |
| `useVersioning(options: VersioningOptions)` | Version controller routes by URI (`/v1/...`) or header. |
| `useEnvSchema(schema: Constructor)` | Validate environment variables against a DTO class at boot. |
| `useOpenApi(options?: OpenApiUiOptions \| Constructor<MeghConfig<OpenApiUiOptions>>)` | Generate the OpenAPI document and serve the docs page. |
| `useMiddlewares(middlewares: Constructor<MeghMiddleware>[], options?: GlobalMiddlewareOptions)` | Register global middleware (`{ afterAuth: true }` to run after authentication). |
| `useInterceptors(interceptors: InterceptorLike[])` | Run interceptors around every controller and inline route. |
| `useAuthentication(authentication: AuthenticationHandlers)` | Register one or more authentication handlers (single class, chain array, or named map) that populate `request.user`. |
| `useAuthorization(authorization: AuthorizationHandlers, options?: UseAuthorizationOptions)` | Register one authorization handler, or several by name. `{ default }` protects every route without `@Authorized` or `@Public`. See [Deny by default](/core-concept/authorization#deny-by-default). |
| `defineGate(name: string, check: GateCheck)` | Register an app-scoped sync or async permission check on `app.gate`. See [Gates](/core-concept/gates). |
| `useExceptionFilters(filters: ExceptionFilterLike \| ExceptionFilterLike[])` | Register global exception filters, run in order before the default error response. |
| `useErrorHandler(handler: ErrorHandlerFunction)` | Register a function filter that sees every error. |
| `useErrorLogger(logger: ErrorLogger \| false)` | Replace how default error responses are logged, or turn logging off. |
| `useHealth(options?: HealthOptions)` | Serve `GET /health` (liveness) and `GET /ready` (readiness). |
| `addHealthCheck(name: string, check: HealthCheck)` | Add a readiness check reported by `GET /ready`. |
| `useCache(options?: CacheOptions)` | Configure `CacheManager` and register it in the container. |
| `useScheduler(tasks: Constructor[] \| { path: string })` | Register `@ScheduledTask` classes, or scan a directory for them. |
| `useWorkers(workers: Constructor<object>[])` | Register `@AppQueue` and `@AppWorker` classes. They start when the app starts, after the `onInit` hooks, and close on shutdown. |
| `useMessaging(config?: MessagingConfig)` | Configure the messaging transport over `MEGH_MESSAGING_TRANSPORT` / `MEGH_MESSAGING_URL`, add a `messaging` readiness check, start the outbox relay when `outbox` is set, and close the transport on shutdown. See [Messaging](/advanced/messaging). |
| `useMail(options?: MailConfig \| Constructor<MeghConfig<MailConfig>>)` | Configure `Mailer` over `MAIL_*`, and start the mail queue's worker when `queue` is set. Throws when the default mailer is misconfigured. See [Mail](/advanced/mail). |
| `useSocketIo(options?: SocketIoOptions)` | Enable Socket.IO through `fastify-socket.io`. |
| `useGlobal(options: GlobalOptions)` | Call several `use*` methods from one object (`cors`, `openApi`, `controllers`, `middlewares`, `interceptors`, `authorization`, `multipart`, `staticFiles`, `securityHeaders`, `rateLimit`). |
| `useMeghORM(options?: DatabaseOptions \| MeghConfigClass<DatabaseOptions>)` | Connect Megh ORM. Added by the built-in ORM plugin. See [ORM](/advanced/orm). |
| `useDatabase(db: Kysely<any>)` | Deprecated. Use an existing Kysely instance as the ORM connection. Use `useMeghORM()` instead. |

#### Functional routes

| Method | Description |
| --- | --- |
| `mapGet(path: string, fn): InlineRoute` | Register a `GET` route handled by a function. |
| `mapPost(path: string, fn)` | Register a `POST` route handled by a function. |
| `mapPut(path: string, fn)` | Register a `PUT` route handled by a function. |
| `mapPatch(path: string, fn)` | Register a `PATCH` route handled by a function. |
| `mapDelete(path: string, fn)` | Register a `DELETE` route handled by a function. |

Each `map*` method returns a route builder with chainable methods, among them
`useMiddlewares(middleware | middleware[])`, `useInterceptors(interceptor | interceptor[])`, `authorized(options?: string | { name?: string })`
and `useOpenApi(options: OpenApiOptions)`.

#### Lifecycle

| Method | Description |
| --- | --- |
| `run(port?: number, options?: RunOptions \| CallableFunction): Promise<void>` | Start the server. `port` defaults to `4000`. A function as the second argument is called once the server is listening. |
| `runWorkers(workers?: (Constructor<object> \| string)[], options?: { shutdownTimeout?: number }): Promise<string[]>` | Run queue workers without the HTTP server: the settings checks, features and `onInit` hooks run, then the workers start, all registered or those named (class or queue name). Closes on SIGTERM/SIGINT. What `megh worker:run` calls. See [Running workers on their own](/advanced/queue#running-workers-on-their-own). |
| `close(): Promise<void>` | Stop the server, scheduled tasks and workers, then run the `onClose` hooks. Calling it again returns the same promise. |
| `onInit(hook: LifecycleHook)` | Run `hook` during `run()`, after the database connects and before the server listens. |
| `onReady(hook: LifecycleHook)` | Run `hook` once the server is listening. |
| `onClose(hook: LifecycleHook)` | Run `hook` on shutdown (`close()`, SIGTERM or SIGINT), in reverse registration order. |

`RunOptions`:

| Option | Type | Description |
| --- | --- | --- |
| `host` | `string` | Interface to listen on. Defaults to `process.env.HOST`, else `0.0.0.0`. |
| `onListen` | `CallableFunction` | Called once the server is listening. |
| `shutdownTimeout` | `number` | Milliseconds to wait for a graceful shutdown before exiting with code 1. Defaults to `10000`. |

#### Other members

| Member | Description |
| --- | --- |
| `app: FastifyInstance` | The underlying Fastify instance. |
| `getPlugins(): readonly string[]` | Names of the registered plugins, in registration order. |
| `isDevelopment(): boolean` | `true` only when `NODE_ENV` is exactly `"development"`. |
| `installErrorHandling()` | Internal. Installs the error and not-found handlers. `run()` calls it. |
| `MeghApplication.getApp(options?)` | Static. Returns the application `Megh.createApplication()` created last, or creates one if there is none. Options passed when one exists are ignored, with a warning. |
| `MeghApplication.getInternalApp(options?)` | Static, deprecated, internal. Creates a new, unshared instance. |

### Application types

| Export | Kind | Description |
| --- | --- | --- |
| `MeghApplicationOptions` | type | Options for `Megh.createApplication()`. |
| `IMeghApplication` | interface | The core method set of `MeghApplication`. |
| `RunOptions` | type | Options for `app.run()`. |
| `LifecycleHook` | type | `() => void \| Promise<void>`. |
| `ExperimentalOptions` | type | `{ compiledValidation?: boolean }`. |
| `CorsOptions` | type | Options for `useCors()`. |
| `GlobalOptions` | type | Options for `useGlobal()`. |
| `MultipartOptions`, `StaticFileOptions`, `SocketIoOptions` | types | Options for `useMultipart()`, `useStaticFiles()` and `useSocketIo()`, passed to the Fastify plugin. The common fields are typed; others pass through. |
| `AuthorizationHandlers` | type | `Constructor<AuthorizeClass> \| Record<string, Constructor<AuthorizeClass>>`, for `useAuthorization()`. |
| `InlineRoute`, `RouteHandler` | types | What `mapGet()` and friends return (chain `.useMiddlewares()`, `.authorized()`, `.public()`, `.rateLimit()`, `.useOpenApi()`), and the handler they take. |
| `AutoControllerOptions` | type | `{ auto: true; path?: string }` for `useControllers()`. |
| `CacheOptions` | type | `{ provider: "memory" \| "redis"; redis?: RedisConnectionOptions }` for `useCache()`. Megh opens and closes the connection. |
| `FeatureMiddleware` | type | A middleware class or instance, as features take it. |
| `FeatureControllerScan` | type | `useControllers({ auto: true, path? })` on a feature: path defaults to `src/features/<name>`: `{ auto, path? }`. |
| `MeghFeature` | class | What `Megh.createFeature()` returns. |
| `AutoFeatureOptions` | type | `app.useFeatures({ auto: true })`: path defaults to `src/features`: `{ auto, path? }`. |
| `InlineHandler` | type | An inline route's handler: called with the request and the response. |
| `MapInlineRoute` | interface | `app.mapGet()` and the others. `(req) => ...` gets a typed request. |
| `ViewEngineOptions` | type | Options for `app.useViews()`: `{ root?, extension?, cache?, maxDepth?, react? }`. |
| `CompiledTemplate` | type | A compiled template. `source` is the generated function body, for debugging. |
| `CompileOptions` | type | Options for compiling a Megh Template: `{ name?, directives?, reactImports? }`. |
| `DirectiveHandler` | type | Turns a directive, `@name(args)`, into JavaScript source. |
| `CompilerContext` | type | Helpers the compiler hands to every directive: `{ stack, id(), error(), expect(), open(), peek(), close(), find() }`. |
| `HtmlString` | class | Marks a string as safe HTML, so `{{ }}` doesn't escape it. |
| `LoopInfo` | type | The `loop` variable inside `@foreach`, like Blade's `$loop`. |
| `defaultReactImports` | const | Where `@react` blocks load React from by default. |
| `ReactImports` | type | Where the browser loads each bare import of a `@react` block from. |
| `InertiaProp` | type | A prop value, or a function Megh calls only when the prop is sent. |
| `InertiaOptions` | type | Options for `app.useInertia()`: `{ rootView?, rootId?, version? }`. |
| `InertiaContext` | type | What a shared-prop function receives: `{ method, url, headers, session }`. |
| `InertiaSharedProp` | type | A prop shared with every page: a value, or a function of `InertiaContext`. |
| `InertiaPage` | type | The page object Inertia sends on every response: `{ component, props, url, version }`. |
| `ViteOptions` | type | Options for `app.useVite()`: `{ buildDir?, base?, entry?, serve? }`. |

## Controllers and routing

Guide: [Controllers](/core-concept/controller).

### Decorators

| Export | Kind | Signature | Description |
| --- | --- | --- | --- |
| `Controller` | decorator | `@Controller`, `@Controller(path: string, options?: ControllerOptions)`, `@Controller(options: ControllerOptions)` | Mark a class as a controller and register it for DI. Path defaults to `/`. |
| `Get` | decorator | `@Get(pathOrOptions?: string \| RouteMethodOptions, options?: RouteMethodOptions)` | Handle `GET` requests. Path defaults to `/`. |
| `Post` | decorator | same as `Get` | Handle `POST` requests. |
| `Put` | decorator | same as `Get` | Handle `PUT` requests. |
| `Patch` | decorator | same as `Get` | Handle `PATCH` requests. |
| `Delete` | decorator | same as `Get` | Handle `DELETE` requests. |
| `Options` | decorator | same as `Get` | Handle `OPTIONS` requests. |
| `All` | decorator | same as `Get` | Handle every HTTP method Fastify supports. |
| `Route` | decorator | `@Route(method: RouteMethods, pathOrOptions?, options?)` | Generic form of the method decorators above. |
| `HttpCode` | decorator | `@HttpCode(statusCode: number)` | Status code for a successful response. A returned `Results.*` or `HttpResponse.*` status wins. Throws for codes outside 100–599. |
| `Returns` | decorator | `@Returns(type: ReturnsType)` | Send only the fields the DTO declares, and document it as the success response. The app doesn't start if the DTO has no declared fields. See [Filtering responses](/core-concept/validation#returns). |
| `ReturnsType` | type | `Class \| [Class] \| Paginated(Class)` | What `@Returns` accepts. |
| `Redirect` | decorator | `@Redirect(url: string, statusCode = 302)` | Redirect instead of sending the return value. Returning `{ url, statusCode }` overrides both; a returned URL on another site also needs `allowExternal: true`. Throws for non-3xx codes. |
| `ResponseHeader` | decorator | `@ResponseHeader(name: string, value: string)` | Set a response header on the route. Stackable. |
| `Version` | decorator | `@Version(version: string \| string[])` | API version(s) of a controller or route, with `useVersioning()`. |
| `VersioningOptions` | type | `{ type: 'uri'; prefix?; defaultVersion? } \| { type: 'header'; header?; defaultVersion? }` | Options for `useVersioning()`. |

### Types

| Export | Kind | Description |
| --- | --- | --- |
| `ControllerOptions` | type | `{ name?: string; path?: string }`. `name` is the OpenAPI tag; it defaults to the class name without `Controller`. |
| `RouteMethodOptions` | type | `{ method?: RouteMethods; path?: string; openapi?: OpenApiOptions; name?: string }`. |
| `RouteMethods` | type | `"GET" \| "POST" \| "PUT" \| "PATCH" \| "DELETE" \| "OPTIONS" \| "ALL"`. |

## Parameters

Guide: [Controllers](/core-concept/controller).

The parameter decorators take an optional key and an optional options object,
in either order of presence:

```ts
(key?: string | ParameterOptions, options?: ParameterOptions) => ParameterDecorator
// ParameterOptions: { required?: boolean; validate?: boolean; type?: any }
```

`required` and `validate` default to `true`. `type` is only needed when the
compiler doesn't emit decorator metadata (tsx, esbuild, SWC).

| Export | Kind | Description |
| --- | --- | --- |
| `Param` | decorator | A route parameter (`@Param("id")`), or all of them with no key. |
| `Query` | decorator | A query string value, or the whole query (often a DTO) with no key. |
| `Body` | decorator | The request body, usually a DTO, or one field with a key. |
| `Header` | decorator | A request header, or all headers with no key. |
| `AuthUser` | decorator | `request.user`, as set by the authentication handler. |
| `MeghRequest` | decorator | `@MeghRequest()`. The request object itself. |
| `UploadFile` | decorator | `@UploadFile(fieldName: string)`. One uploaded file from a multipart field. |
| `UploadFiles` | decorator | `@UploadFiles(fieldName?: string)`. Uploaded files from a field, or from every field with no name. |

## Responses

Guide: [Controllers](/core-concept/controller).

### Results

| Export | Kind | Description |
| --- | --- | --- |
| `Results` | class | Static factories for route results (below). |
| `HttpResult` | abstract class | Base class for values that control status, headers and body. Has `header(name, value)` and `withHeaders(headers)`, which return the result. |
| `Ok` | class | `200 { data }`. |
| `Created` | class | `201 { data }`. |
| `Accepted` | class | `202 { data }`, or an empty body without data. |
| `NoContent` | class | `204` with an empty body. |
| `NotFound` | class | `404 { code, status, message }`. |
| `ErrorResult` | class | Any 4xx or 5xx with the error handler's body; made by `Results.BadRequest`, `Results.Error` and the others. |
| `ErrorBody` | type | `{ code: number; status: "Error"; message: string; errors?: unknown; data?: D }`. |
| `JsonResult` | class | Any JSON value with any status, no `{ data }` wrapper. |
| `ContentResult` | class | A string with its own content type; made by `Results.Text` and `Results.Html`. |
| `StatusResult` | class | A status code with no body. |
| `FileResult` | class | A file from a path, Buffer or stream; made by `Results.File` and `Results.Download`. A missing path answers 404. |
| `FileResultOptions` | type | `{ filename?: string; contentType?: string; inline?: boolean }`. |
| `OkStream` | class | `200` with a stream body. |
| `RedirectResult` | class | A 3xx with `Location`; made by `Results.Redirect(url, options?)`. Throws for a URL on another site without `allowExternal`. |
| `RedirectResultOptions` | type | `{ statusCode?: number; allowExternal?: boolean }`. Defaults: `302`, `false`. |
| `OkStreamOptions` | type | `{ contentType?: string; filename?: string }`. With `filename`, the stream is sent as an attachment. |
| `RouteResult` | type | `typeof Results.Ok<T>`. |

<!-- no-check: signatures -->
```ts
Results.Ok<T>(data: T): Ok<T>
Results.Created<T>(data: T, location?: string): Created<T>
Results.Accepted<T>(data?: T): Accepted<T>
Results.NoContent(): NoContent
Results.NotFound<T>(message: T = "Not Found"): NotFound<T>
Results.BadRequest(message = "Bad Request", errors?: unknown): ErrorResult
Results.Unauthorized(message = "Unauthorized"): ErrorResult
Results.Forbidden(message = "Forbidden"): ErrorResult
Results.Conflict(message = "Conflict"): ErrorResult
Results.UnprocessableEntity(message = "Unprocessable Entity", errors?: unknown): ErrorResult
Results.TooManyRequests(message = "Too Many Requests", retryAfter?: number): ErrorResult
Results.Error<D>(statusCode: number, message: string, data?: D): ErrorResult<D>
Results.Json<T>(body: T, statusCode = 200): JsonResult<T>
Results.Text(text: string, statusCode = 200): ContentResult
Results.Html(html: string, statusCode = 200): ContentResult
Results.Status(statusCode: number): StatusResult
Results.File(source: string | Buffer | Uint8Array | Readable, options?: FileResultOptions): FileResult
Results.Download(source: string | Buffer | Uint8Array | Readable, filename?: string, options?: { contentType?: string }): FileResult
Results.Redirect(url: string, options?: number | RedirectResultOptions): RedirectResult
Results.OkStream(stream: Readable, options?: OkStreamOptions): OkStream
Results.View(name: string, data?: object, statusCode?: number): ViewResult
Results.Inertia(component: string, props?: InertiaProps): InertiaResult
```

### HttpResponse

| Export | Kind | Description |
| --- | --- | --- |
| `HttpResponse` | class | Deprecated: use [`Results`](#results) with [`@Returns`](/core-concept/validation#returns). Static factories that return `{ message, data }` bodies. |
| `IHttpResponse` | interface | `{ message: string; data: T \| null }`. |
| `withStatus` | function | `withStatus(body, statusCode)`. Attach a status code to a plain object without changing its JSON. |
| `HTTP_STATUS_KEY` | const | Symbol `withStatus` uses to store the status. |

<!-- no-check: signatures -->
```ts
HttpResponse.Ok<T>(obj: any, dto?: ClassConstructor<T>): IHttpResponse<T>       // 200
HttpResponse.Created<T>(obj: any, dto?: ClassConstructor<T>): IHttpResponse<T>  // 201
HttpResponse.NoContent(): IHttpResponse<null>                                   // 204
```

With a DTO class, `Ok` and `Created` keep only the DTO's `@Expose`d fields
(`excludeExtraneousValues`), converted to their declared types. Classes
decorated only with class-transformer's `@Expose` are shaped by
class-transformer, if it is installed.

### Pagination and collections

| Export | Kind | Description |
| --- | --- | --- |
| `paginated` | function | `paginated(data: T[], total, page, perPage): Paginated<T>`. Wrap a page of data with its `meta`. |
| `Paginated` | function and interface | As a type, `{ data: T[]; meta: PaginationMeta }`. As a function, `Paginated(Item)` marks a page of `Item`: `@Returns(Paginated(UserDto))` or `@ApiResponse(200, Paginated(User))`. |
| `PaginationMeta` | interface | `{ total, page, perPage, lastPage, next, prev }`. |
| `PageRequest` | interface | `{ page?, perPage? }`, plus the deprecated `limit`, `take` and `skip`. |
| `normalizePageRequest` | function | Resolve a `PageRequest` into `{ page, perPage, offset }`, with `perPage` capped (default 100) and `page` kept to a safe integer. |
| `setPaginationLimits` | function | `setPaginationLimits({ perPage?, maxPerPage? })`: the default page size (10) and the largest one a request may ask for (100). |
| `paginationLimits` | function | The current `{ perPage, maxPerPage }`. |
| `buildPaginationMeta` | function | `buildPaginationMeta(total, page, perPage): PaginationMeta`. |
| `DEFAULT_PER_PAGE` | const | `10`. |
| `DEFAULT_MAX_PER_PAGE` | const | `100`. |
| `PAGINATED_ITEM` | const | Symbol used by `Paginated(Item)`. |
| `PaginationResult` | type | Deprecated alias of `Paginated<T>`. |
| `List` | class | Small in-memory list with async `Find` and `FindOne`. `List.from(items)`. |
| `IList` | interface | The `List` surface. |
| `Collection` | class | In-memory collection: `Collection.from(items)` with `find`, `findOne`, their async forms and `clear`. |
| `BasicCollection` | interface | The `Collection` surface. |
| `IFindOneOptions` | interface | `{ where }` argument for `Collection.findOne`. |

## Exceptions and error handling

Guide: [Error handling](/core-concept/error-handling).

### HTTP exceptions

Every exception takes `(message?: any, options?: HttpExceptionOptions)`. A
string message is sent as `message`; an object is sent as `data`.
`HttpExceptionOptions` is `{ cause?: unknown; headers?: Record<string, string | number | string[]> }`.

| Export | Kind | Status |
| --- | --- | --- |
| `BaseHttpException` | abstract class | Base class. `code`, `statusCode`, `payload`, `headers`. |
| `HttpException` | class | Any status: `new HttpException(status: number, message?, options?)`. |
| `BadRequestException` | class | 400 |
| `ValidationException` | class | 400. `new ValidationException(message?, errors?: unknown[], options?)`; `errors` is sent in the response. |
| `UnauthorizedException` | class | 401 |
| `ForbiddenException` | class | 403 |
| `NotFoundException` | class | 404 |
| `MethodNotAllowedException` | class | 405 |
| `NotAcceptableException` | class | 406 |
| `RequestTimeoutException` | class | 408 |
| `ConflictException` | class | 409 |
| `GoneException` | class | 410 |
| `PayloadTooLargeException` | class | 413 |
| `UnsupportedMediaTypeException` | class | 415 |
| `UnprocessableEntityException` | class | 422 |
| `TooManyRequestsException` | class | 429 |
| `InternalServerErrorException` | class | 500 |
| `NotImplementedException` | class | 501 |
| `BadGatewayException` | class | 502 |
| `ServiceUnavailableException` | class | 503 |
| `GatewayTimeoutException` | class | 504 |
| `HttpExceptions` | const | Factory shortcuts, such as `HttpExceptions.notFound("User not found")` and `HttpExceptions.status(402, "Payment required")`. One per exception above: `badRequest`, `validationError(message?, errors?)`, `unauthorized`, `forbidden`, `notFound`, `methodNotAllowed`, `notAcceptable`, `requestTimeout`, `conflict`, `gone`, `payloadTooLarge`, `unsupportedMediaType`, `unprocessableEntity`, `tooManyRequests`, `internalError`, `notImplemented`, `badGateway`, `serviceUnavailable`, `gatewayTimeout`, plus `status(status, message?, options?)`. |
| `HttpExceptionOptions` | interface | `{ cause?, headers? }`. |
| `HttpExceptionTypes` | type | Union of the not-found, bad-request, unauthorized, internal-error and forbidden exceptions. |

### Exception filters

| Export | Kind | Signature / description |
| --- | --- | --- |
| `Catch` | decorator | `@Catch(...types: ErrorClass[])`. Limit a filter class to these error classes and register it for DI. |
| `UseFilters` | decorator | `@UseFilters(...filters: ExceptionFilterLike[])`. Apply filters to a controller or route. They run before the global filters. |
| `ExceptionFilter` | interface | `{ catch(error: E, ctx: ErrorContext): unknown }`. |
| `ErrorHandlerFunction` | type | `(error: E, ctx: ErrorContext) => unknown`. |
| `ExceptionFilterLike` | type | A filter class, a filter instance or an `ErrorHandlerFunction`. |
| `ErrorContext` | interface | `{ request, reply, isDevelopment, response }`. |
| `ErrorResponse` | interface | `{ statusCode, headers?, body }`. |
| `ErrorResponseBody` | interface | The default JSON error body: `{ code, status, message, data?, errors?, error?, stack? }`. |
| `ErrorLogger` | type | `(error, request, response) => void`, for `useErrorLogger()`. |
| `ErrorHandlerOptions` | interface | `{ isDevelopment?: () => boolean; logger?: ErrorLogger \| false }`. |
| `defaultErrorResponse` | function | `defaultErrorResponse(error, isDevelopment): ErrorResponse`. The response Megh sends when no filter handles an error. |
| `defaultErrorLogger` | const | The default `ErrorLogger`: 4xx as warnings, others as errors with the stack. |
| `MeghErrorHandler` | class | Megh's request error handler. The application creates one; you don't normally construct it. |

## Validation

Guide: [Validation](/core-concept/validation).

### Validation decorators

Every decorator takes an optional last argument, `options?: ValidationOptions`
(`message`, `each`, `groups`, and so on, as in class-validator).

| Export | Kind | Signature |
| --- | --- | --- |
| `IsOptional` | decorator | `@IsOptional(options?)` |
| `ValidateIf` | decorator | `@ValidateIf(condition: (object, value) => boolean, options?)` |
| `Allow` | decorator | `@Allow(options?)` |
| `ValidateNested` | decorator | `@ValidateNested(options?)` |
| `IsDefined` | decorator | `@IsDefined(options?)` |
| `IsNotEmpty` | decorator | `@IsNotEmpty(options?)` |
| `IsEmpty` | decorator | `@IsEmpty(options?)` |
| `IsIn` | decorator | `@IsIn(values: readonly any[], options?)` |
| `IsNotIn` | decorator | `@IsNotIn(values: readonly any[], options?)` |
| `IsString` | decorator | `@IsString(options?)` |
| `IsNumber` | decorator | `@IsNumber(numberOptions?: IsNumberOptions, options?)` |
| `IsInt` | decorator | `@IsInt(options?)` |
| `IsBoolean` | decorator | `@IsBoolean(options?)` |
| `IsDate` | decorator | `@IsDate(options?)` |
| `IsArray` | decorator | `@IsArray(options?)` |
| `IsObject` | decorator | `@IsObject(options?)` |
| `IsEnum` | decorator | `@IsEnum(entity: object, options?)` |
| `Min` | decorator | `@Min(minValue: number, options?)` |
| `Max` | decorator | `@Max(maxValue: number, options?)` |
| `IsPositive` | decorator | `@IsPositive(options?)` |
| `IsNegative` | decorator | `@IsNegative(options?)` |
| `MinLength` | decorator | `@MinLength(min: number, options?)` |
| `MaxLength` | decorator | `@MaxLength(max: number, options?)` |
| `Length` | decorator | `@Length(min: number, max?: number, options?)` |
| `Matches` | decorator | `@Matches(pattern: RegExp, options?)` or `@Matches(pattern: string \| RegExp, modifiers?: string, options?)`. Not run on a value over the property's `@MaxLength`. Megh warns at startup about [slow patterns](/core-concept/validation#slow-patterns). |
| `IsEmail` | decorator | `@IsEmail(emailOptions?: object, options?)` |
| `IsUUID` | decorator | `@IsUUID(version?, options?)` |
| `IsUrl` | decorator | `@IsUrl(urlOptions?: object, options?)` |
| `ArrayMinSize` | decorator | `@ArrayMinSize(min: number, options?)` |
| `ArrayMaxSize` | decorator | `@ArrayMaxSize(max: number, options?)` |
| `ArrayNotEmpty` | decorator | `@ArrayNotEmpty(options?)` |
| `ArrayUnique` | decorator | `@ArrayUnique(identifier?: (item) => any, options?)` |
| `ArrayContains` | decorator | `@ArrayContains(values: any[], options?)` |
| `ArrayNotContains` | decorator | `@ArrayNotContains(values: any[], options?)` |
| `Equals` | decorator | `@Equals(comparison, options?)` |
| `NotEquals` | decorator | `@NotEquals(comparison, options?)` |
| `IsNotEmptyObject` | decorator | `@IsNotEmptyObject(objectOptions?: { nullable?: boolean }, options?)` |
| `IsInstance` | decorator | `@IsInstance(targetType: Function, options?)` |
| `MinDate` | decorator | `@MinDate(date: Date \| (() => Date), options?)` |
| `MaxDate` | decorator | `@MaxDate(date: Date \| (() => Date), options?)` |
| `IsDivisibleBy` | decorator | `@IsDivisibleBy(num: number, options?)`. Needs `validator`. |
| `IsTimeZone` | decorator | `@IsTimeZone(options?)` |
| `IsPhoneNumber` | decorator | `@IsPhoneNumber(region?: string, options?)`. Needs `libphonenumber-js`. |
| `IsNumberString`, `IsBooleanString`, `IsDateString`, `IsISO8601`, `IsAlpha`, `IsAlphanumeric`, `IsAscii`, `IsLowercase`, `IsUppercase`, `Contains`, `NotContains`, `IsJSON`, `IsJWT`, `IsHexColor`, `IsHexadecimal`, `IsMongoId`, `IsIP`, `IsBase64`, `IsCreditCard`, `IsCurrency`, `IsDecimal`, `IsFQDN`, `IsLatLong`, `IsPostalCode`, `IsSemVer`, `IsMobilePhone`, `IsStrongPassword` | decorator | String formats, with class-validator's signatures. Need `validator`. |

### Custom validators

| Export | Kind | Signature / description |
| --- | --- | --- |
| `ValidatorConstraint` | decorator | `@ValidatorConstraint(options?: { name?: string; async?: boolean })`. Marks a class with `validate(value, args)` (and optionally `defaultMessage(args)`) as a validator. |
| `Validate` | decorator | `@Validate(constraintClass, constraints?: any[], options?)` |
| `registerDecorator` | function | `registerDecorator({ name, target, propertyName, constraints?, options?, async?, validator })`. Build a validation decorator. |
| `ValidateBy` | function | `ValidateBy({ name, constraints?, validator, async? }, options?)`. A property decorator from a validator. |
| `buildMessage` | function | `buildMessage((eachPrefix, args) => string, options?)`. A `defaultMessage` with the `each value in ` prefix. |
| `ValidatorConstraintInterface` | type | `{ validate(value, args?): boolean \| Promise<boolean>; defaultMessage?(args?): string }` |

### Transformation

| Export | Kind | Signature / description |
| --- | --- | --- |
| `Type` | decorator | `@Type(typeFunction?: (options?: TypeHelpOptions) => Function, options?: TypeOptions)`. The class a property's value is converted to. Needed for `@ValidateNested` and for query values. |
| `Transform` | decorator | `@Transform(transformFn: (params: TransformFnParams) => any, options?: TransformDecoratorOptions)`. Change a property's value while the body becomes the DTO. |
| `Expose` | decorator | `@Expose(options?: ExposeOptions)`, on a property or a class. `options.name` is the key in plain objects; `toClassOnly` / `toPlainOnly` limit the direction. |
| `Exclude` | decorator | `@Exclude(options?: ExcludeOptions)`, on a property or a class. |
| `plainToInstance` | function | `plainToInstance(cls, plain, options?: ClassTransformOptions)`. Convert a plain object (or an array) into instances with Megh's decorators. |
| `instanceToPlain` | function | `instanceToPlain(object, options?: ClassTransformOptions)`. Convert an instance (or an array) into a plain object. |
| `ClassTransformOptions` | type | `{ excludeExtraneousValues?, enableImplicitConversion?, exposeUnsetFields? }` |
| `TransformationType` | enum | The direction passed to a `@Transform` function, as in class-transformer. |

### Mapped types

| Export | Kind | Signature |
| --- | --- | --- |
| `PartialType` | function | `PartialType(Base: Constructor<T>): Constructor<Partial<T>>` |
| `PickType` | function | `PickType(Base: Constructor<T>, keys: K[]): Constructor<Pick<T, K>>` |
| `OmitType` | function | `OmitType(Base: Constructor<T>, keys: K[]): Constructor<Omit<T, K>>` |

### Running validation yourself

| Export | Kind | Description |
| --- | --- | --- |
| `validateDto` | function | `validateDto(target, value): DtoValidationResult<T>`. Convert and validate a value with Megh's decorators. Throws for a DTO with async validators. |
| `validateDtoAsync` | function | `validateDtoAsync(target, value): Promise<DtoValidationResult<T>>`. The same, waiting for async validators. |
| `transformAndValidate` | function | `transformAndValidate(target, value, options?): Promise<RequestValidationResult<T>>`. The same for any DTO: Megh's validator for Megh DTOs, class-validator and class-transformer for theirs. |
| `Validator` | class | Rule-based validator for plain objects: `new Validator(rules: ValidationProps, options?).validate(obj)` returns `[issues, obj]`. |
| `validateOrThrow` | function | `validateOrThrow(obj, rules: ValidationProps, options?)`. Validate with `Validator` and throw `BadRequestException` on failure. |
| `isMeghValidatorClass` | function | Whether a class uses Megh's validation decorators. |

### Validation types

| Export | Kind | Description |
| --- | --- | --- |
| `ValidationOptions` | type | Options every validation decorator takes. |
| `ValidationArguments` | type | What a message function receives. |
| `IsNumberOptions` | type | `{ allowNaN?, allowInfinity?, maxDecimalPlaces? }`. |
| `TypeOptions` | type | Options for `@Type`. `discriminator` isn't supported yet. |
| `TypeHelpOptions` | type | What a `@Type` function receives. |
| `TransformFnParams` | type | What a `@Transform` function receives. |
| `TransformDecoratorOptions` | type | Options for `@Transform`. |
| `ValidationIssue` | type | One issue from `validateDto`. |
| `DtoValidationResult` | type | Result of `validateDto`. |
| `RequestValidationIssue` | type | One issue from `transformAndValidate`. |
| `RequestValidationResult` | type | Result of `transformAndValidate`. |
| `ValidationRule` | type | A `Validator` rule: `{ type: "string" \| "number" \| "boolean", required?, optional?, message?, min?, max?, exact? }`. |
| `ValidationProps` | type | `Record<string, ValidationRule>`. |
| `ValidateOptions` | type | `{ location?: "header" \| "queryparam" \| "param" \| "body" \| "custom" }`, for `Validator`. |
| `ValidatorIssue` | type | One issue from `Validator`. |
| `ValidationDecoratorOptions` | type | class-validator's `ValidationDecoratorOptions` (for `registerDecorator`): `{ target, propertyName, name?, async?, options?, constraints?, validator }`. |
| `ValidateByOptions` | type | class-validator's `ValidateByOptions`: `{ name, constraints?, validator, async? }`. |
| `Discriminator` | type | class-transformer's `DiscriminatorDescriptor`: `{ property, subTypes }`. |
| `StandardSchemaV1` | interface | The Standard Schema v1 interface (copied from `@standard-schema/spec`): `{ "~standard" }`. |

## Dependency injection

Guide: [Dependency injection](/core-concept/dependency-injection).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `AppService` | decorator | `@AppService` or `@AppService()`. Make a class resolvable by the container. Constructor parameters are injected from their types. |
| `inject` | function | `inject<T>(id: ServiceIdentifier<T>, options?: InjectOptions): T`. Resolve a dependency, usually in a field initializer. With `{ optional: true }` it returns `undefined` when nothing is registered. |
| `Inject` | decorator | `@Inject(id, options?: InjectOptions)`. Inject a token, string or class into a constructor parameter or property, for interface, union and primitive types. |
| `Optional` | decorator | `@Optional()`. Inject `undefined` into a constructor parameter that can't be resolved, instead of failing. |
| `createInjectDecorator` | function | `createInjectDecorator(factory: () => unknown)`. Build a property or parameter decorator that injects `factory()`. |
| `MeghContainer` | const | The container: `get(id)`, `set(id, value)`, `has(id)`, `reset(options?)`. |
| `Token` | class | `new Token<T>(name?: string)`. A typed identifier for values that aren't classes. |
| `ContainerError` | class | Thrown when the container can't resolve or construct a service. |
| `ContainerApi` | interface | The `MeghContainer` surface. |
| `ServiceIdentifier` | type | A class, abstract class, `Token` or string. |
| `Constructable` | type | `new (...args: any[]) => T`. |
| `InjectOptions` | type | `{ optional?: boolean }`. |

## Middleware

Guide: [Middleware](/core-concept/middleware).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `MeghMiddleware` | abstract class | `invoke(req: HttpRequest, res?: HttpReply): Promise<HttpRequest \| HttpException>`. |
| `AppMiddleware` | decorator | `@AppMiddleware`. Register a middleware class for DI. Throws if it has no `invoke` method. |
| `UseMiddlewares` | decorator | `@UseMiddlewares(middleware \| middleware[])`. Apply middleware classes or instances to a controller or route. |
| `UseMiddlewareOptions` | interface | Options for `@UseMiddlewares()` and inline `.useMiddlewares()`: `{ beforeAuth? }`. |

Global middleware is registered with `app.useMiddlewares([...])`.

## Interceptors

Guide: [Interceptors](/core-concept/interceptors).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `MeghInterceptor` | abstract class | `intercept(req: HttpRequest, next: () => Promise<unknown>): Promise<unknown>`. Runs around a route handler. |
| `AppInterceptor` | decorator | `@AppInterceptor`. Register an interceptor class for DI. Throws if it has no `intercept` method. |
| `UseInterceptors` | decorator | `@UseInterceptors(...interceptors: InterceptorLike[])`. Apply interceptors to a controller or route, outermost first. |
| `InterceptorLike` | type | An interceptor class or instance. |

## Authentication and authorization

Guides: [Authentication](/core-concept/authentication) · [Authorization](/core-concept/authorization) · [Gates](/core-concept/gates).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `MeghAuthentication` | abstract class | `authenticate(request: HttpRequest): TUser \| null \| undefined \| Promise<...>`. The return value becomes `request.user`. Register with `app.useAuthentication()`. |
| `AuthenticationHandlers` | type | `Constructor<MeghAuthentication> \| Constructor<MeghAuthentication>[] \| Record<string, Constructor<MeghAuthentication>>`. |
| `Authenticate` | decorator | `@Authenticate(schemes: string \| string[])`. Select named authentication handler(s) for a controller or route. |
| `CanAuthorize` | decorator | `@CanAuthorize`. Mark a class with an `authorize(req, options?)` method as an authorization handler and register it for DI. |
| `Public` | decorator | `@Public(options?: PublicOptions)`. Opt a controller or route out of feature/controller/default authorization. `{ skipAuth: true }` skips `useAuthentication()` too. Inline routes use `.public()`. |
| `UseAuthorizationOptions`, `AuthorizationDefault` | types | `{ default?: 'authenticated' \| true \| AuthorizedOptions }` for `useAuthorization()`. |
| `Authorized` | decorator | `@Authorized()`, `@Authorized(name: string)` or `@Authorized({ name?, ...options })`. Require authorization on a controller or route. Extra options are passed to `authorize()`. |
| `createAuthorizedDecorator` | function | `createAuthorizedDecorator<TOptions>(name?)`. Create a strongly-typed `@Authorized` decorator, optionally bound to a named strategy. |
| `MeghAuthorizationOptions` | interface | Empty module-augmentation interface to type `@Authorized({...})` options globally. |
| `AuthorizeClass` | interface | `{ authorize(req: HttpRequest, options?: any): boolean \| Promise<boolean> }`. Fail-closed: return `true` to allow, or throw / return anything else to deny with 403. |
| `AuthorizedOptions` | type | `string \| AuthorizedObjectOptions`. |
| `Gate`, `gate` | class / const | App-scoped permission checker: `allows()`, `denies()`, `authorize()`, `allowsAsync()`, `deniesAsync()`, `authorizeAsync()`, `forUser()`, `has()`. |
| `GateCheck` | type | `(user: TUser, ...args: TArgs) => boolean \| Promise<boolean>`. |
| `SessionOptions` | interface | Options for `app.useSession()`: `{ secret?, cookieName?, maxAge?, rolling?, cookie?, store?, redis?, loginPath? }`. |
| `SessionCookieOptions` | interface | The session cookie's settings: `{ path?, domain?, httpOnly?, sameSite?, secure? }`. |
| `RedisSessionClient` | interface | The part of an ioredis client the Redis store uses: `{ get(), set(), del() }`. |
| `ScryptDriver` | class | scrypt, built into Node.js. |
| `SCRYPT_DEFAULTS` | const | The default `ScryptOptions`. |
| `BcryptDriver` | class | bcrypt, through the `bcrypt` package (native) if installed, else `bcryptjs`. bcrypt only reads the first 72 bytes of a value, so `make()` refuses longer values instead of hashing a truncated one. |
| `BCRYPT_DEFAULTS` | const | The default `BcryptOptions`. |
| `BCRYPT_MAX_BYTES` | const | bcrypt reads at most this many bytes of the value. |
| `Argon2Driver` | class | argon2id through the `argon2` package. Reads argon2i and argon2d hashes too. |
| `ARGON2_DEFAULTS` | const | OWASP's argon2id settings: 19 MiB, 2 iterations, 1 lane. |
| `HASH_DRIVERS` | const | The hashing algorithms, in the order `check()` tries their formats. |
| `HashDriver` | interface | One hashing algorithm: `{ name, make(), check(), needsRehash(), recognizes() }`. |
| `HashDriverName` | type | The hashing algorithms Megh ships. |
| `HashOptions` | type | Options for `make()` and `needsRehash()`; each driver reads its own. |
| `ScryptOptions` | interface | scrypt settings (built into Node.js). Defaults follow OWASP: N = 2^17, r = 8, p = 1, which takes about 128 MiB of memory per hash: `{ cost?, blockSize?, parallelization?, saltLength?, keyLength? }`. |
| `BcryptOptions` | interface | bcrypt settings, through `bcrypt` (native) or `bcryptjs`: `{ rounds? }`. |
| `Argon2Options` | interface | argon2id settings, through the `argon2` package. Defaults follow OWASP: 19 MiB of memory, 2 iterations, 1 lane: `{ memoryCost?, timeCost?, parallelism? }`. |

## Security headers and rate limiting

Guide: [Security Hardening](/production/security#add-security-headers).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `SecurityHeadersOptions` | type | `{ contentSecurityPolicy?, strictTransportSecurity?, frameOptions?, referrerPolicy?, crossOriginOpenerPolicy?, crossOriginResourcePolicy?, crossOriginEmbedderPolicy?, headers? }` for `useSecurityHeaders()`. `false` leaves a header out. |
| `ContentSecurityPolicyOptions` | type | `{ directives?: Record<string, CspDirectiveValue>; useDefaults?: boolean; reportOnly?: boolean }`. |
| `CspDirectiveValue` | type | `string \| string[] \| boolean`. `true` is a bare directive, `false` removes it. |
| `StrictTransportSecurityOptions` | type | `{ maxAge?: number; includeSubDomains?: boolean; preload?: boolean }`. |
| `ReferrerPolicy` | type | A `Referrer-Policy` token, such as `"no-referrer"`. |
| `CsrfOptions` | type | `{ except?: (string \| RegExp)[]; cookie?: boolean }` for `useCsrf()`. `cookie` defaults to `true` with `useInertia()`. |
| `SkipCsrf` | decorator | `@SkipCsrf()`. Leaves a controller or route out of `useCsrf()`. |
| `sameSitePath` | function | `sameSitePath(value: unknown): string \| undefined`. `value` if it's a path on this site, else `undefined`. For a redirect target from the request. |
| `csrfToken` | function | `csrfToken(): string`. The current request's token. Throws without `useCsrf()` or outside a request. |
| `CsrfException` | class | The 403 `useCsrf()` throws. Extends `ForbiddenException`. |
| `RateLimit` | decorator | `@RateLimit(options: RouteRateLimitOptions \| false)`. A controller's or route's own limit and counter, or `false` for none. Works without `useRateLimit()`. |
| `RateLimitOptions` | type | `{ max?, window?, key?, ipv6Subnet?, skip?, store?, redis?, headers?, message?, failOpen?, global? }` for `useRateLimit()`. `redis` takes `RedisConnectionOptions`. `ipv6Subnet` (default 64) groups IPv6 clients by prefix with the default key. |
| `RouteRateLimitOptions` | type | `{ max?: number; window?: RateLimitWindow; key?: (req) => string \| Promise<string> }`. |
| `RateLimitWindow` | type | `number \| string`. Milliseconds, or a duration such as `'30s'`, `'15m'`, `'1 hour'`. |
| `RateLimitStore` | interface | `{ hit(key, windowMs): RateLimitHit \| Promise<RateLimitHit>; reset?(key); close?() }`. Where counts live. |
| `RateLimitHit` | type | `{ count: number; resetAt: number }`. `resetAt` is epoch milliseconds. |
| `MemoryRateLimitStore` | class | The default store: fixed-window counts in memory, per process. `new MemoryRateLimitStore({ sweepIntervalMs?, maxKeys? })`; past `maxKeys` (default 100,000) the oldest windows are dropped. |
| `rateLimitIpKey` | function | `rateLimitIpKey(ip, ipv6Subnet = 64)`. The default key: IPv4 per address, IPv6 per prefix. Use it in a custom `key` that falls back to the IP. |
| `RedisRateLimitStore` | class | `new RedisRateLimitStore(connection?: RedisConnectionOptions, { prefix? })`. Counts in Redis, shared by replicas. Connects on first use; `close()` closes it. `prefix` defaults to `"megh:rate-limit:"`. |
| `MemoryRateLimitStoreOptions` | interface | Options for `new MemoryRateLimitStore()`: `{ sweepIntervalMs?, maxKeys? }`. |

## Configuration and environment

Guide: [Configuration](/core-concept/configuration).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `MeghConfig` | abstract class | `config(env: Environment): T`. Base class for a config class. |
| `AppConfig` | decorator | `@AppConfig` or `@AppConfig({ schema })`. Register a `MeghConfig` subclass for DI; with `schema`, its `config()` result is validated against that DTO class on first use and at boot. |
| `AppConfigOptions` | type | `{ schema?: Constructor }`. |
| `validateEnv` | function | `validateEnv(EnvDto, source?)` validates environment variables against a DTO class and returns them converted. |
| `ConfigValidationError` | class | Thrown for an invalid environment or config; `source` and `issues` say what failed. |
| `GetConfig` | function | `GetConfig(ConfigClass)` returns the class's `config()` result; `GetConfig(token: string \| symbol)` returns the value registered for the token. |
| `MeghConfigClass` | type | A `MeghConfig` subclass. |
| `Environment` | class | Reads `.env` merged with `process.env` (which wins): `get(key)`, `getOrThrow(key)`, `getAll()`, and static `reload()` to re-read `.env`. |
| `EnvironmentVariableError` | class | Error thrown by `getOrThrow()` for a missing variable; the name is in `key`. |

## ORM

Guides: [ORM](/advanced/orm), [Models](/advanced/orm/models), [Queries](/advanced/orm/queries),
[Relations](/advanced/orm/relations), [Migrations](/advanced/orm/migrations),
[Seeding](/advanced/orm/seeding), [Query builder](/advanced/orm/query-builder).

The ORM ships inside `@meghjs/core` as a built-in plugin. Connect it with
`app.useMeghORM()`.

### Models

| Export | Kind | Description |
| --- | --- | --- |
| `Model` | abstract class | Base class for models. Static query methods (`query`, `find`, `findOrFail`, `where`, `with`, `create`, `createMany`, `insert`, `upsert`, `firstOrNew`, `firstOrCreate`, `updateOrCreate`, `paginate`, `transaction`, `on`, `withoutGlobalScope`, …), instance methods (`save`, `fill`, `delete`, `restore`, `refresh`, `fresh`, `touch`, `replicate`, `increment`, `makeVisible`, `related`, …) and settings (`hidden`, `visible`, `appends`, `globalScopes`, `morphType`, …). |
| `ModelQuery` | class | A query on a model. Nothing runs until `get()`, `first()`, `count()`, `pluck()`, `paginate()`, `chunk()`, `lazy()`, `stream()`, `update()` or `delete()`. |
| `HasRelation` | class | A `hasMany` / `hasOne` / `morphMany` / `morphOne` relation of one model instance: `user.related("posts")`. |
| `PivotRelation` | class | The pivot rows of a `belongsToMany` relation: `user.related("roles").attach([1, 2])`. |
| `ORM_CONNECTION` | const | `Token<Kysely<any>>` holding the ORM's root Kysely instance. |
| `modelSchema` | function | `modelSchema(cls): SchemaObject \| undefined`. JSON schema for a model's columns. |
| `getModelMetadata` | function | `getModelMetadata(cls): ModelMetadata \| undefined`. Column and table metadata from the decorators. |

### Model decorators

| Export | Kind | Signature |
| --- | --- | --- |
| `Table` | decorator | `@Table(name?: string)`. Defaults to the plural snake_case class name. |
| `Column` | decorator | `@Column(typeOrOptions?: ColumnType \| ColumnOptions, options?: ColumnOptions)` |
| `PrimaryKey` | decorator | `@PrimaryKey(options?: ColumnOptions)` |
| `AutoIncrement` | decorator | `@AutoIncrement()`. A generated integer column. |
| `Identity` | decorator | Alias of `AutoIncrement`. |
| `CreatedAt` | decorator | Set to the current time on insert. |
| `UpdatedAt` | decorator | Set to the current time on every insert and update. |
| `DeletedAt` | decorator | Soft deletes: `delete()` sets this column instead of removing the row. |
| `HasMany` | decorator and type | `@HasMany(related: () => C, options?: HasOptions)`. As a type, the field type of a one-to-many relation. |
| `HasOne` | decorator and type | `@HasOne(related: () => C, options?: HasOptions)`. |
| `BelongsTo` | decorator and type | `@BelongsTo(related: () => C, options?: BelongsToOptions)`. |
| `BelongsToMany` | decorator and type | `@BelongsToMany(related: () => C, options?: BelongsToManyDecoratorOptions)`. |
| `HasManyThrough` | decorator and type | `@HasManyThrough(related: () => C, through: () => T, options?: ThroughOptions)`. |
| `HasOneThrough` | decorator and type | `@HasOneThrough(related: () => C, through: () => T, options?: ThroughOptions)`. |
| `MorphMany` | decorator and type | `@MorphMany(related: () => C, name: string, options?: MorphOptions)`. |
| `MorphOne` | decorator and type | `@MorphOne(related: () => C, name: string, options?: MorphOptions)`. |
| `MorphTo` | decorator and type | `@MorphTo(targets: () => C[], name?: string)`. |

### Relation functions

For models that declare relations as fields instead of decorators.

| Export | Kind | Signature |
| --- | --- | --- |
| `hasMany` | function | `hasMany(related: () => C, foreignKey?: string, localKey?: string)` |
| `hasOne` | function | `hasOne(related: () => C, foreignKey?: string, localKey?: string)` |
| `belongsTo` | function | `belongsTo(related: () => C, foreignKey?: string, ownerKey?: string)` |
| `belongsToMany` | function | `belongsToMany(related: () => C, options?: BelongsToManyOptions)` |
| `hasManyThrough` | function | `hasManyThrough(related: () => C, through: () => T, options?: ThroughOptions)` |
| `hasOneThrough` | function | `hasOneThrough(related: () => C, through: () => T, options?: ThroughOptions)` |
| `morphMany` | function | `morphMany(related: () => C, name: string, localKey?: string)` |
| `morphOne` | function | `morphOne(related: () => C, name: string, localKey?: string)` |
| `morphTo` | function | `morphTo(targets: () => C[], name?: string)`. `name` defaults to the field name. |
| `morphTypeOf` | function | `morphTypeOf(cls): string`. The value `<name>_type` columns store for a model: `static morphType`, or its table. |

### Connection and configuration

| Export | Kind | Description |
| --- | --- | --- |
| `createDatabase` | function | `createDatabase(options: ResolvedDatabaseOptions, log?): Kysely<any>`. `log` is called after every query. |
| `resolveDatabaseOptions` | function | `resolveDatabaseOptions(options?, env?)`. Apply environment variables and the URL to database options. |
| `DatabaseConfigError` | class | Thrown for invalid database settings. |
| `ormPlugin` | const | The ORM as a Megh plugin. Registered automatically. |
| `setColumnNaming` | function | `setColumnNaming("snake_case" \| "same")`: how a property without a `name` maps to its column. `useMeghORM({ columnNaming })` calls it. |
| `getColumnNaming` | function | The current column naming. |
| `setNamingStrategy`, `getNamingStrategy` | function | Deprecated: use `setColumnNaming` and `getColumnNaming`. `"preserve"` is now `"same"`. |
| `DatabaseOptions` | interface | Settings for `useMeghORM()`. |
| `ResolvedDatabaseOptions` | interface | Settings after the environment and URL are applied. |
| `Dialect` | type | `"postgres" \| "mysql" \| "sqlite" \| "mssql"`. |
| `PoolOptions` | interface | Connection pool settings. |
| `ColumnNaming` | type | `"snake_case" \| "same"`. |
| `NamingStrategy` | type | Deprecated: use `ColumnNaming`. |

### Query builder

| Export | Kind | Description |
| --- | --- | --- |
| `DB` | const | Table queries without models: `DB.table(name)`, `DB.transaction(fn)`. |
| `TableQuery` | class | A query on one table, built with `DB.table()`. |
| `WhereClauses` | class | `where` conditions shared by queries and groups. |
| `WhereGroup` | class | The conditions inside `where((q) => …)`. |
| `Operator` | type | Comparison operators accepted by `TableQuery`. |

### Schema and migrations

| Export | Kind | Description |
| --- | --- | --- |
| `Schema` | class | Creates, changes and drops tables. Migrations defined with `defineMigration` receive one. |
| `Blueprint` | class | The columns and indexes of a table being created or changed. |
| `ColumnDefinition` | class | A column being added. Columns are NOT NULL unless `nullable()`. |
| `ForeignKeyDefinition` | class | A foreign key: `table.foreign("user_id").references("users.id")`. |
| `SchemaError` | class | Thrown for invalid schema operations. |
| `Migrations` | class | `new Migrations(db, options)`. Runs and rolls back migrations. |
| `MigrationError` | class | Thrown when a migration fails. Carries the migration name and those completed. |
| `defineMigration` | function | `defineMigration({ up, down? })`. A migration written with the schema builder. |
| `createMessagingTables`, `dropMessagingTables` | functions | `(schema: Schema) => Promise<void>`. Create or drop `megh_outbox`, `megh_locks` and `megh_dedupe`. `megh messaging:table` writes a migration that calls them. |
| `readMigrationFolder` | function | `readMigrationFolder(folder): Promise<Record<string, Migration>>`. |
| `Migration` | interface | A migration as the runner calls it. |
| `SchemaMigration` | interface | A migration written with the schema builder. |
| `MigrationsOptions` | interface | Options for `Migrations`. |
| `MigrationStatus` | interface | One migration's status. |
| `ReferentialAction` | type | `ON DELETE` / `ON UPDATE` actions. |
| `SchemaDialect` | type | `"postgres" \| "mysql" \| "sqlite" \| "mssql"`. |

### Seeders and factories

| Export | Kind | Description |
| --- | --- | --- |
| `Seeders` | class | `new Seeders(db, options?)`. Runs seeders. |
| `SeedError` | class | Thrown when a seeder fails. |
| `defineSeeder` | function | Identity helper that type-checks a seeder. |
| `readSeederFolder` | function | `readSeederFolder(folder): Promise<Record<string, Seeder>>`. |
| `seederName` | function | A seeder's name from its file name. |
| `ENTRY_SEEDER` | const | `"database"`, the seeder `run()` starts from when given no name. |
| `Seeder` | interface | A seeder. |
| `SeedContext` | interface | What a seeder's `run()` receives. |
| `SeedersOptions` | interface | Options for `Seeders`. |
| `Factory` | class | Builds and creates model instances from a definition. |
| `defineFactory` | function | `defineFactory(model, definition: (ctx: FactoryContext) => FactoryAttributes<C>): Factory<C>`. |
| `useFaker` | function | `useFaker(faker)`. Set the Faker instance factories use. |
| `getFaker` | function | `getFaker(): Promise<Faker>`. The Faker instance, loaded from the app on first use. |
| `FactoryAttributes` | type | Attributes a factory definition returns. |
| `FactoryContext` | interface | What a factory definition receives. |

### ORM types

| Export | Kind | Description |
| --- | --- | --- |
| `ColumnType` | type | Column types, which pick the SQL type and value conversion. |
| `ColumnOptions` | interface | Options for `@Column`. |
| `ColumnMetadata` | interface | A column's metadata. |
| `ModelMetadata` | interface | A model's metadata. |
| `HasOptions` | interface | Options for `@HasMany` and `@HasOne`. |
| `BelongsToOptions` | interface | Options for `@BelongsTo`. |
| `BelongsToManyOptions` | interface | Options for `belongsToMany()`. |
| `BelongsToManyDecoratorOptions` | interface | Options for `@BelongsToMany`, including `pivotColumns`. |
| `ThroughOptions` | interface | Keys of a through relation: `firstKey`, `secondKey`, `localKey`, `secondLocalKey`. |
| `MorphOptions` | interface | Options for `@MorphMany` and `@MorphOne`: `localKey`. |
| `ModelEvent` | type | Lifecycle events for `Model.on()`: `saving`, `creating`, `updated`, `deleted`, `restored`, … |
| `Cast` | type | A column cast: a built-in name or a `CustomCast`. |
| `CustomCast` | interface | `{ get, set }` conversion between database and model values. |
| `Columns` | type | A model's column fields. |
| `ColumnKeys` | type | Names of a model's columns. |
| `RelationKeys` | type | Names of a model's relations. |
| `RelationPaths` | type | Relation paths for `with()`, up to three levels. |
| `BelongsToManyKeys` | type | Names of `belongsToMany` relations. |
| `HasRelationKeys` | type | Names of `hasMany` / `hasOne` relations. |
| `PivotOf` | type | Pivot columns of a `belongsToMany` relation. |
| `TimestampKeys` | type | Timestamp columns when `timestamps = true`. |
| `Row` | type | A model's row as loaded from the database. |
| `EagerShape` | interface | How a `with()` constraint narrows a loaded relation: its columns, relations and counts. |
| `ModelClass` | interface | The static side of a model class. |
| `CreateInput` | type | `create()` input. |
| `UpdateInput` | type | `update()` / `fill()` input. |
| `PrimaryKeyValue` | type | Value type of a model's primary key. |
| `TableOf` | type | Kysely table interface for a model. |
| `DatabaseOf` | type | Kysely database interface for a set of models. |
| `ComparisonOperator` | type | Operators accepted by `where`. |
| `Counted` | type | The `<relation>_count` field `withCount()` adds. |
| `Aggregated` | type | The `<relation>_<fn>_<column>` field `withSum()`, `withAvg()`, `withMin()` and `withMax()` add. |
| `Existence` | type | The `<relation>_exists` field `withExists()` adds. |
| `SubQuery` | interface | A query `whereIn()` and `whereExists()` take: a model query or a `DB.table()` query. |
| `JoinOperator` | type | Operators for `join()` conditions on model queries. |
| `CursorPageRequest` | interface | Request for `cursorPaginate()`. |
| `CursorPaginated` | interface | Result of `cursorPaginate()`. |
| `SimplePaginated` | interface | Result of `simplePaginate()` (no total). |
| `ModelAt` | type | The model at the end of a relation path. |
| `RelationConstraint` | type | A function that narrows a related query. |
| `EagerConstraints` | type | `with({ … })` input: a constraint per relation path. |
| `Scope` | type | A reusable query scope. |
| `RelatedRef` | type | A related row's key, or the related model itself. |

## Events

Guide: [Events](/advanced/events).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `MeghEvent` | abstract class | `new MyEvent(payload)`. Base class for events; sets `name` and `timestamp`. |
| `MeghEventListener` | abstract class | `handle(event: TEvent): void \| Promise<void>`. Base class for listeners. |
| `EventDispatcher` | class | `dispatch(event: MeghEvent, option?: EventDispatchOptions): Promise<void>`. |
| `EventRegistry` | class | `EventRegistry.getInstance()`, then `register(EventClass, listener)`, `once`, `unregister`, `getListeners`, `clear`. |
| `EventQueue` | class | The in-memory queue for `queue: true` dispatches. `EventQueue.getInstance()`, `getFailedJobs()`, `clearFailed()`, `whenIdle()`. |
| `EventDispatchOptions` | type | `{ queue?, delay?, retry?, retryDelay?, broadcast?, outbox? }`. `delay` is ms or `"500ms"`, `"5s"`, `"2m"`, `"1h"`, `"1d"`. `outbox` applies to distributed events. |
| `DistributedEvent` | decorator | `@DistributedEvent(type?: string)`. Dispatching the event publishes it on the messaging transport. `type` defaults to the class name. |
| `Listener` | decorator | `@Listener(EventClass, options?: ListenerOptions)`. Register a listener class, resolved through DI and started in `app.run()`. |
| `ListenerOptions` | interface | `{ group?, retry?, dedupe?, concurrency?, broadcast? }`. Apply to distributed events. `broadcast` runs the listener on every replica; see [Broadcast](/advanced/messaging#broadcast). |
| `startListeners`, `stopListeners` | functions | Start or stop every `@Listener`. The application calls them in `run()` and `close()`. |
| `getRegisteredListeners` | function | Every `@Listener` record, in declaration order. |
| `distributedEventType` | function | `distributedEventType(eventOrClass)`. The wire type of a distributed event, or `undefined` for a local one. |
| `BroadcastOption` | type | `SocketBroadcastOption \| false`. |
| `SocketBroadcastOption` | type | `{ type: "socket"; channel: string; room?: string }`. |
| `MeghEventInterface` | interface | `{ name: string; timestamp: number }`. |
| `MeghEventListenerInterface` | interface | `{ handle(event): void \| Promise<void> }`. |
| `FailedEventJob` | interface | A listener that kept failing after its retries. |
| `Broadcast` | interface | `{ to: string; private?: boolean; payload: any }`. |
| `parseDelay` | function | `parseDelay(input: string \| number): number`. Parse a delay into milliseconds. |

## Queue

Guide: [Queue](/advanced/queue).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `AppQueue` | decorator | `@AppQueue(config: QueueConfig)`. Register a `MeghQueue` subclass for DI and start its worker unless `worker: false`. |
| `JobHandler` | decorator | `@JobHandler(name: string)`. Mark a method as the processor for a named job. |
| `MeghQueue` | abstract class | Produces and consumes jobs: `add`, `delay`, `dispatch`, `getJob`, `getJobs`, `clean`, `pause`, `resume`, `close`, `raw`, `hasWorker`, `on`, `startWorker`, and the `name` and `transport` getters. `getJob`, `getJobs`, `clean`, `pause` and `resume` throw on `rabbitmq`. |
| `AppWorker` | decorator | `@AppWorker(config: WorkerConfig)`. Register a standalone worker class. Doesn't start it. |
| `MeghWorker` | abstract class | `process(job: Job<T>): Promise<any>`. Base class for standalone workers; `start()`, `close()`, `isRunning()`. |
| `QueueConfig` | interface | `{ name, transport?, sync?, redis?, worker?, handler?, defaultJobOptions? }`. |
| `WorkerConfig` | interface | `{ queue, transport?, sync?, redis?, concurrency?, autoStart? }`. |
| `QueueTransportName` | type | `"memory" \| "redis" \| "rabbitmq"`. |
| `QueueTransportOptions` | interface | `{ transport?: QueueTransportName; sync?: boolean; redis?: RedisConnectionOptions }`. |
| `Job` | interface | `{ id?, name, data, queueName, attemptsMade, timestamp, opts, updateProgress(), log() }`. `attemptsMade` is 1 on the first run. |
| `JobOptions` | interface | `{ delay?, attempts?, backoff?, jobId?, priority?, removeOnComplete?, removeOnFail? }`. |
| `JobState` | type | `"completed" \| "waiting" \| "active" \| "delayed" \| "failed" \| "paused"`. |
| `setQueueTransport` | function | `setQueueTransport(transport: QueueTransportName \| undefined, options?: { sync?: boolean })`. Set the transport for queues created afterwards. |
| `resolveQueueTransport` | function | `resolveQueueTransport(explicit?)`. The transport in effect: explicit, then `setQueueTransport()`, then `MEGH_QUEUE_TRANSPORT`, then `MEGH_MESSAGING_TRANSPORT`, then `"memory"`. |
| `waitForMemoryQueues` | function | Resolve when every in-memory queue is idle. For tests. |
| `resetMemoryQueues` | function | Clear every in-memory queue. For tests. |
| `MemoryJob` | class | A job in the in-memory queue. |
| `MemoryJobState` | type | `"waiting" \| "delayed" \| "active" \| "completed" \| "failed"`. |
| `getRegisteredWorkers` | function | Every `@AppWorker` class, in declaration order. |
| `startRegisteredWorkers` | function | Resolve and start every `@AppWorker` whose `autoStart` isn't `false`. The application calls it at boot. |
| `attachWorkerLogging` | function | `attachWorkerLogging(worker, queue)`. Log failed jobs and worker errors. |

```ts
add(data: T, options?: JobOptions): Promise<Job<T>>
add(name: string, data: T, options?: JobOptions): Promise<Job<T>>
delay(data: T, delayMs: number, options?: JobOptions): Promise<Job<T>>
delay(name: string, data: T, delayMs: number, options?: JobOptions): Promise<Job<T>>
dispatch(name: string, data: T, delayMs?: number, options?: JobOptions): Promise<Job<T>>
```

## Messaging

Guide: [Messaging](/advanced/messaging).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `Messaging` | const | The app-wide `MessageBus`. |
| `MessageBus` | class | `configure(config?)`, `publish(type, data, options?)`, `listen(type, handler, options)`, `deadLetters(limit?)`, `retryDeadLetter(id)`, `discardDeadLetter(id)`, `stats()`, `ping()`, `flushOutbox()`, `whenIdle()`, `fake()`, `restore()`, `close()`, `reset()`, and the `transport` and `isConfigured` getters. |
| `MessagingConfig` | interface | `{ transport?, url?, redis?, rabbitmq?, kafka?, memory?, source?, retry?, dedupe?, maxPayloadBytes?, allowInsecure?, outbox? }` for `useMessaging()`. |
| `PublishMessageOptions` | interface | `{ delay?, id?, outbox? }`. |
| `ListenOptions` | interface | `{ group, retry?, dedupe?, concurrency?, broadcast? }`. |
| `MessageHandler` | type | `(data: T, envelope: MessageEnvelope<T>) => void \| Promise<void>`. |
| `MessagingStats` | interface | `{ published, processed, retried, failed, duplicates }`. |
| `RetryPolicy` | interface | `{ retries?: number; backoff?: number; maxBackoff?: number }`. Defaults 3, 1000 ms, 60000 ms. |
| `DedupeOptions` | interface | `{ window?: number; store?: "auto" \| "memory" \| "redis" \| "database" }`. The window defaults to 24 hours. |
| `OutboxOptions` | interface | `{ pollInterval?: number; batchSize?: number }`. Defaults 1000 ms and 100. |
| `MessageEnvelope` | interface | The CloudEvents 1.0 envelope: `id`, `type`, `source`, `time`, `specversion`, `datacontenttype`, `traceparent?`, `meghrequestid?`, `meghtarget?`, `data`. |
| `DeadLetter` | interface | `{ id, group, envelope, error, attempts, failedAt }`. |
| `MessagingFake` | class | Returned by `Messaging.fake()`. `expectDispatched`, `expectNotDispatched`, `expectNothingDispatched`, `dispatched`, `expectPublished`, `published`, `expectQueued`, `queued`, `expectNothingQueued`, `all`, `clear`. |
| `MessagingAssertionError` | class | Thrown by a failed `MessagingFake` expectation. |
| `FakeRecord` | type | One recorded event, message or job. |
| `TransportName` | type | `"memory" \| "redis" \| "rabbitmq" \| "kafka"`. |
| `Transport` | interface | A messaging adapter: `connect`, `publish`, `subscribe`, `ensureGroup`, `deadLetter`, `listDeadLetters`, `retryDeadLetter`, `discardDeadLetter`, `ping`, `close`, `raw`, plus `name` and `capabilities`. Pass one as `transport` to use your own broker. |
| `TransportCapabilities` | interface | `{ durable, distributed, delay, replay, ordering }`. |
| `MemoryTransport`, `RedisTransport`, `RabbitMqTransport`, `KafkaTransport` | classes | The built-in transports. |
| `MemoryTransportOptions`, `RedisTransportOptions`, `RabbitMqTransportOptions`, `KafkaTransportOptions` | interfaces | Their options. |
| `RedisConnectionOptions` | interface | `{ url?, host?, port?, username?, password?, db?, tls?, prefix? }`. Used by messaging, queues, the cache and the rate limit store. |
| `RabbitMqConnectionOptions` | interface | `{ url, exchange?, prefetch?, heartbeat? }`. |
| `KafkaConnectionOptions` | interface | `{ brokers, clientId?, ssl?, sasl?, topicPrefix?, numPartitions?, replicationFactor?, connectionTimeout?, rdkafka? }`. |
| `PublishOptions`, `SubscribeOptions`, `Subscription`, `DeliveryHandler` | types | The `Transport` contract. |
| `createEnvelope`, `encodeEnvelope`, `decodeEnvelope` | functions | Build, encode (with the size limit) and decode CloudEvents envelopes. |
| `OutboxRelay` | class | Publishes what `megh_outbox` holds. Started by the app when `outbox` is set. |
| `MemoryDedupeStore`, `RedisDedupeStore`, `DatabaseDedupeStore` | classes | Where processed message IDs are kept. |
| `DedupeStore` | interface | `claim(group, id)`, `complete(group, id)`, `release(group, id)`. |
| `LockStore` | interface | `{ name; acquire(key, ttlMs, owner): Promise<boolean> }`. Scheduler tick locks. |
| `MemoryLockStore`, `DatabaseLockStore`, `RedisLockStore` | classes | The built-in lock stores. |
| `MessagingStore`, `OutboxRecord`, `MessagingTable` | types | The database side of messaging, which Megh ORM provides. |
| `setMessagingStore`, `getMessagingStore` | functions | Register or read the `MessagingStore`. Megh ORM registers one when it connects. |
| `OUTBOX_TABLE`, `LOCKS_TABLE`, `DEDUPE_TABLE` | consts | `"megh_outbox"`, `"megh_locks"`, `"megh_dedupe"`. |

## Mail

Guide: [Mail](/advanced/mail).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `Mailable` | abstract class | One kind of email. `envelope()`, `content()` (required), `attachments()`; each may be async. |
| `Mailer` | class | Injectable. `to()`, `cc()`, `bcc()`, `send()`, `queue()`, `later(delay, mail)`, `mailer(name)`. Static: `configure()`, `fake()`, `restore()`, `close()`, `reset()`. |
| `PendingMail` | class | Returned by `mailer.to()`: add recipients, then `send()`, `queue()` or `later()`. |
| `MailFake` | class | Returned by `Mailer.fake()`. `assertSent`, `assertNotSent`, `assertNothingSent`, `assertSentCount`, `assertQueued`, `assertNotQueued`, `assertNothingQueued`, `sentOf`, `queuedOf`, `sent`, `queued`, `restore`. |
| `SentMail` | class | A recorded message: `mailer`, `mailable`, `message`, `delay`, `hasTo()`, `hasCc()`, `hasBcc()`, `hasFrom()`. |
| `MailConfig` | interface | `{ default?, from?, mailers?, queue?, allowFileAccess?, allowUrlAccess?, attachmentRoot? }` for `useMail()`. URL attachments are off unless `allowUrlAccess` is `true`. |
| `MailQueueConfig` | interface | `{ name?, transport?, sync?, redis?, worker?, jobOptions? }`. |
| `MailerConfig` | type | One mailer's settings: `{ transport: "smtp" \| "sendgrid" \| "mailgun" \| "postmark" \| "resend" \| "failover" \| "log" \| "array", ... }`, or a `MailTransport`. |
| `MailTransport` | interface | `{ send(message: MailMessage): Promise<{ messageId?, response? } \| void>; close?() }`. Implement it for your own mailer. |
| `MailMessage` | interface | A built message: `from`, `to`, `cc`, `bcc`, `replyTo`, `subject`, `html?`, `text?`, `attachments`, `headers`. |
| `MailEnvelope`, `MailContent`, `MailAttachment`, `MailAddress`, `MailAddressLike` | types | What a `Mailable` returns, and address forms. |
| `SentMessage`, `QueuedMessage` | types | What `send()` and `queue()`/`later()` resolve to. |
| `SmtpMailTransport`, `SendGridMailTransport`, `MailgunMailTransport`, `PostmarkMailTransport`, `ResendMailTransport`, `FailoverMailTransport`, `LogMailTransport`, `ArrayMailTransport` | classes | The built-in transports. |
| `MailQueue` | class | The `MeghQueue` behind `queue()` and `later()`. |
| `MailError` | class | A misconfiguration, or a mailable that cannot be built. |
| `MailTransportError` | class | A provider refused the message: `provider`, `status`, `body`. |
| `mailConfigFromEnv`, `resolveMailConfig`, `mailerProblem` | functions | Read `MAIL_*`, merge options over it, and check a mailer's settings. |
| `ResolvedMailConfig` | interface | A `MailConfig` with every gap filled from the environment: `{ default, from?, mailers, queue?, attachments }`. |
| `SmtpMailerConfig` | interface | SMTP through Nodemailer (`npm install nodemailer`): `{ transport, host?, port?, encryption?, username?, password?, options? }`. |
| `LogMailerConfig` | interface | Writes messages to the Megh logger instead of sending them: `{ transport }`. |
| `ArrayMailerConfig` | interface | Keeps messages in memory, for tests: `{ transport }`. |
| `SendGridMailerConfig` | interface | Twilio SendGrid. EU subusers use `endpoint: "https://api.eu.sendgrid.com"`: `{ transport, apiKey? }`. |
| `MailgunMailerConfig` | interface | Mailgun. EU domains use `endpoint: "https://api.eu.mailgun.net"`: `{ transport, apiKey?, domain? }`. |
| `PostmarkMailerConfig` | interface | Postmark: `{ transport, token?, messageStream? }`. |
| `ResendMailerConfig` | interface | Resend: `{ transport, apiKey? }`. |
| `FailoverMailerConfig` | interface | Tries other mailers in order until one sends: `{ transport: "failover", mailers: ["sendgrid", "smtp"] }`. `MAIL_FAILOVER=sendgrid,smtp` sets up one named `failover`: `{ transport, mailers }`. |
| `AttachmentAccess` | interface | What an attachment `path` may read: `{ allowFileAccess, allowUrlAccess, attachmentRoot? }`. |
| `DEFAULT_MAIL_JOB_OPTIONS` | const | Three attempts, 10s then 20s apart; sent jobs are removed (they hold addresses). |
| `QueuedMailPayload` | interface | What a queued-mail job carries: the mailer to use and the built message: `{ mailer, message }`. |
| `MailTransportResult` | interface | What a transport reports back after sending: `{ messageId?, response? }`. |
| `SentNotification` | interface | One delivery, recorded by `Notifier.fake()`: `{ notifiable, notification, channel }`. |
| `NotificationFake` | class | Records notifications instead of sending them. |

## Scheduler

Guide: [Scheduler](/advanced/scheduler).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `ScheduledTask` | decorator | `@ScheduledTask()`. Mark a class as holding scheduled jobs and register it for DI. |
| `Cron` | decorator | `@Cron(expression: string, options?: { name?, disabled?, perInstance?, timezone?, runOnInit? })`. Run the method on a cron expression (node-cron), once per tick across replicas unless `perInstance`. |
| `Interval` | decorator | `@Interval(ms: number, options?: { name?, disabled?, perInstance? })`. Run the method every `ms` milliseconds, once per period across replicas unless `perInstance`. |
| `Timeout` | decorator | `@Timeout(ms: number, options?: { name?, disabled? })`. Run the method once, `ms` milliseconds after start, on each instance. |
| `MeghScheduler` | class | Runs the jobs of registered task classes: `addTaskClasses(tasks)`, `start()`, `stopAll()`, `setLockStore(store)`. The application creates one for `useScheduler()`. |
| `SchedulerScanOptions` | type | Options for `useScheduler({ path })`: scan a folder for task classes: `{ path? }`. |

Register task classes with `app.useScheduler([...])`.

## Cache

Guide: [Caching](/advanced/caching).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `CacheManager` | class | Key/value cache with tag invalidation, backed by memory or Redis. TTLs are in seconds. |
| `CacheManagerOptions` | type | `CacheOptions` fields (`provider?`, `redis?: RedisConnectionOptions`) plus `sweepIntervalMs?`. |
| `DEFAULT_CACHE_MAX_ENTRIES` | const | The most entries an in-memory store keeps by default. |

<!-- no-check: signatures -->
```ts
CacheManager.configure(options?: CacheManagerOptions): void   // defaults for new instances
CacheManager.close(): Promise<void>                           // static: close every instance
get<T>(key: string): Promise<T | null>
set<T>(key: string, value: T, ttl?: number, tags?: string[]): Promise<void>  // ttl defaults to 3600
delete(key: string): Promise<void>
invalidateTags(tags: string | string[]): Promise<void>
sweep(): number
close(): Promise<void>
```

Enable it with `app.useCache(options?)`.

## Storage and uploads

Guide: [File uploads](/advanced/file-uploads).

| Export | Kind | Description |
| --- | --- | --- |
| `FileStorage` | class | Saves uploaded files under a root directory (`<cwd>/storage/uploads` by default) with an upload policy. Injectable. |
| `UploadFileFromRequest` | function | `UploadFileFromRequest(req: HttpRequest, options?)`. Save the request's file. Options: `saveAs?`, `dest?`, `preserveFilename?`, `allowedExtensions?`. `dest` defaults to `<cwd>/storage/uploads`. |
| `MultipartFile` | type | An uploaded file from `@fastify/multipart`. |
| `UploadRejectedError` | class | Thrown by `save` / `saveAll` for a file the client has to change. `statusCode` is 415, 413 or 400. |
| `FileStorageInterface` | interface | `transform`, `save`, `saveAll`, `remove`. |
| `FileStorageOptions` | interface | `UploadPolicy` plus `baseDir?`. |
| `UploadPolicy` | interface | `{ allowedExtensions?, allowedMimeTypes?, maxFileSize? }`. `allowedExtensions` defaults to `DEFAULT_ALLOWED_UPLOAD_EXTENSIONS`; `allowedMimeTypes` checks the client's type, the extension and the content, and is off by default; `maxFileSize` defaults to 50 MB. |
| `DEFAULT_ALLOWED_UPLOAD_EXTENSIONS` | const | `readonly string[]`. The file extensions (with the dot) uploads accept by default: common images, documents, archives, audio and video. Spread it to extend the list. |
| `SaveOptions` | interface | `UploadPolicy` plus `overwrite?`, `to?`, `transform?`. |
| `SaveOptionsSingle` | interface | `SaveOptions` for `save()`. |
| `SavedFileInfo` | interface | `{ filename, originalFilename, size, uploadPath, staticPath }`. |
| `TransformOptions` | interface | Image transform: `{ resize?, format?, quality? }`. |
| `normalizeKey` | function | Turn a user-supplied path into a clean object key; refuses `..`, null bytes and an empty result. |
| `createDisk` | function | Build a disk from its settings. |
| `S3Disk` | class | Amazon S3 and S3-compatible services: Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2, Wasabi. Needs `@aws-sdk/client-s3` (and `@aws-sdk/s3-request-presigner` for `temporaryUrl()`). |
| `AzureDisk` | class | Azure Blob Storage. Needs `@azure/storage-blob`. Visibility is set on the container in Azure, so `put()` ignores it. |
| `GcsDisk` | class | Google Cloud Storage. Needs `@google-cloud/storage`. |
| `FakeDisk` | class | An in-memory disk for tests, returned by `Storage.fake()`. It behaves like a real disk and adds assertions that throw a descriptive error when they fail (any test runner works). |
| `FakeFile` | interface | A file kept by `FakeDisk`: `{ content, contentType, visibility?, lastModified }`. |
| `Visibility` | type | `public` files can be read by anyone with the URL; `private` ones can't. |
| `DiskContent` | type | What `put()` accepts. |
| `PutOptions` | interface | Options for a disk's `put()`: `{ contentType?, visibility? }`. |
| `LocalDiskConfig` | interface | Files on the server's disk: `{ driver, root?, signer? }`. |
| `S3DiskConfig` | interface | Amazon S3 and S3-compatible services (R2, MinIO, Spaces, B2, Wasabi): `{ driver, bucket, region?, endpoint?, forcePathStyle?, credentials?, root?, options?, client? }`. |
| `AzureDiskConfig` | interface | Azure Blob Storage: `{ driver, container, connectionString?, accountName?, accountKey?, credential?, endpoint?, root?, client? }`. |
| `GcsDiskConfig` | interface | Google Cloud Storage: `{ driver, bucket, projectId?, keyFilename?, credentials?, apiEndpoint?, root?, options?, client? }`. |
| `DiskConfig` | type | A disk's settings, or a disk of your own. |

```ts
configure(options: FileStorageOptions): this
transform(options: TransformOptions): FileStorage
save(file: MultipartFile, options?: SaveOptionsSingle): Promise<SavedFileInfo>
saveAll(files: MultipartFile[], options?: SaveOptions): Promise<SavedFileInfo[]>
remove(filepath: string): Promise<void>
getUploadFile(filePath: string)
download(filepath: PathLike)
downloadAs(filepath: PathLike, filename: string)
```

Upload parameters are declared with [`@UploadFile` and `@UploadFiles`](#parameters).

## Realtime

Guide: [WebSocket](/microservices/websocket).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `SocketIoServer` | const | `Token<Server>`. The Socket.IO server, registered by `useSocketIo()`. |
| `Subscribe` | decorator | `@Subscribe(event: string)`. Handle a Socket.IO event. |
| `PrivateChannel` | decorator | `@PrivateChannel(channelResolver?: (socket) => string)`. Mark a subscriber method as private. |
| `DispatchNow` | decorator | `@DispatchNow(event: string, options?: SocketDispatchOptions)`. Emit the method's return value as `event` after it runs. |
| `SocketEventDispatcher` | class | `dispatch(event: string, data, options?: SocketDispatchOptions)`. Emit an event over Socket.IO. |
| `SocketContextService` | class | The socket of the event being handled: `getSocket()`. |
| `SocketDispatchOptions` | type | `{ room?, broadcast?, transports?, retry?, retryDelay? }`. |
| `BroadcastMessage` | interface | A message for Socket.IO: sent on `event` to `room` (or everyone): `{ event?, room?, data }`. |

## OpenAPI

Guide: [OpenAPI](/microservices/openapi).

### Decorators

| Export | Kind | Signature / description |
| --- | --- | --- |
| `OpenApi` | decorator | `@OpenApi(options: OpenApiOptions)`. Document a controller, route or property. |
| `ApiResponse` | decorator | `@ApiResponse(status: number, type?: ResponseType \| ApiResponseOptions, description?: string)`. Document a response of a route or every route of a controller. Doesn't change what is sent; `@Returns` does. |
| `OpenApiProperty` | decorator | `@OpenApiProperty(options?)`. Document a DTO property (`ParamSchema` fields plus `isArray`, `items`, `nullable`, `readOnly`, …). |
| `OpenApiSchema` | decorator | `@OpenApiSchema()`. Add the class to `components.schemas`. |
| `OpenApiResponse` | function | Deprecated. `OpenApiResponse(code, model, description?)`. Documents a `{ code, status, data }` wrapper Megh doesn't send. Use `@ApiResponse`. |
| `OpenApiOk` | function | Deprecated. `OpenApiResponse(200, model, "Success")`. |

### Functions

| Export | Kind | Description |
| --- | --- | --- |
| `registerSchemaProvider` | function | `registerSchemaProvider(provider: SchemaProvider)`. Describe classes the DTO reader doesn't. |
| `generateClassSchema` | function | `generateClassSchema(classType, options?: ClassSchemaOptions)`. JSON schema for a DTO class. |
| `generateSwaggerSchema` | function | `generateSwaggerSchema(classes, extraClasses?)`. `components.schemas` for `@OpenApiSchema` classes. |
| `inlineSchemaRefs` | function | Replace `#/components/schemas/*` refs with inline schemas. |
| `normalizeParamsToJsonSchema` | function | `normalizeParamsToJsonSchema(params, requiredKeys?)`. Turn a `ParamsSchemaMap` into an object schema. |

### Options

| Export | Kind | Description |
| --- | --- | --- |
| `OpenApiUiOptions` | type | Options for `useOpenApi()`: `info`, `routePrefix` (default `/swagger`), `provider` (`"default"` or `"scalar"`), `auth`, `servers`, `tags`, `security`, `components`, `uiConfig`, `scalar`, `logo`, `theme`, `openapi`, `paths`. |
| `OpenApiOptions` | type | Options for `@OpenApi()` on a route: `summary`, `description`, `tags`, `params`, `query`, `headers`, `requestBody`, `response`, `exclude`, `deprecated`, `security`, … |
| `OpenApiAuth` | type | `"bearer" \| "apiKey" \| SecuritySchemeObject`. |
| `ApiResponseOptions` | interface | `{ type?, description?, contentType?, example? }`. |
| `ResponseType` | type | A DTO class, `[Class]`, `Paginated(Class)`, a JSON schema or a `$ref`. |
| `PaginatedType` | interface | What `Paginated(Class)` returns. |
| `SchemaProvider` | type | `(cls) => SchemaObject \| undefined`. |
| `ClassSchemaOptions` | type | `{ inline?, components? }` for `generateClassSchema`. |
| `SchemaClass` | type | A DTO class. |
| `ParamSchema` | type | Schema of one parameter. |
| `ParamsSchemaMap` | type | `Record<string, ParamSchema>`. |
| `RequestBodyOptions` | type | Options for `requestBody`. |
| `RequestBodyMediaTypeOptions` | type | A media type whose `schema` may be a DTO class. |
| `ResponseBodyOptions` | type | A response described as a JSON schema. |
| `ResponsesOptions` | type | Responses keyed by status code. |
| `SwaggerUiConfig` | interface | Swagger UI settings. |
| `SwaggerUiLogo` | interface | Swagger UI top-bar logo. |
| `SwaggerUiTheme` | interface | Swagger UI page title, CSS, scripts and favicon. |
| `SwaggerUiThemeFile` | interface | A theme file. |
| `SwaggerUiFavicon` | interface | A favicon file. |
| `ScalarConfig` | interface | Scalar settings. |

### OpenAPI document types

Types for the OpenAPI 3 document: `InfoObject`, `ContactObject`,
`LicenseObject`, `ServerObject`, `ServerVariableObject`, `PathsObject`,
`PathItemObject`, `OperationObject`, `ExternalDocumentationObject`,
`ParameterObject`, `ParameterBaseObject`, `HeaderObject`, `SchemaObject`,
`ArraySchemaObject`, `NonArraySchemaObject`, `BaseSchemaObject`,
`ArraySchemaObjectType`, `NonArraySchemaObjectType`, `DiscriminatorObject`,
`XMLObject`, `ReferenceObject`, `ExampleObject`, `MediaTypeObject`,
`EncodingObject`, `RequestBodyObject`, `ResponsesObject`, `ResponseObject`,
`LinkObject`, `CallbackObject`, `SecurityRequirementObject`,
`ComponentsObject`, `SecuritySchemeObject`, `HttpSecurityScheme`,
`ApiKeySecurityScheme`, `OAuth2SecurityScheme`, `OpenIdSecurityScheme` and
`TagObject`.

## Logging

Guide: [Logging](/advanced/logging).

| Export | Kind | Signature / description |
| --- | --- | --- |
| `LoggerService` | class | Application logger backed by one shared pino instance. Injectable. `info`, `error`, `warn`, `debug`, `fatal`, `trace` take `(message: string, obj?: any)`; `getLogger()` returns the pino logger. |
| `LoggerConfig` | interface | `{ level?, pretty?, destination?, redact? }`. `redact` adds field names to the [redacted ones](/advanced/logging#secrets); `false` turns redaction off. |
| `buildLoggerOptions` | function | `buildLoggerOptions(config?, env?): pino.LoggerOptions`. The pino options Megh uses. |
| `getRequestId` | function | `getRequestId(): string \| undefined`. The ID of the request being handled. |
| `requestContext` | object | Per-request values: `get`, `getOrThrow`, `has`, `set`, `delete`, `user`, `getUser<T>()`, `requestId`, `active`, `run(fn, init?)`. See [Request Context](/core-concept/request-context). |
| `createContextKey` | function | `createContextKey<T>(name): ContextKey<T>`. A typed key for `requestContext`. |
| `ContextKey`, `RequestContextInit` | types | A typed key, and `{ requestId?, user?, values? }` for `requestContext.run()`. |
| `DEFAULT_REQUEST_ID_HEADER` | const | `"x-request-id"`. |
| `RequestIdOptions` | type | `false \| { header?, generate? }`, for the `requestId` application option. |
| `TracingOptions` | interface | Options for `app.useTracing()`. Megh only creates spans through `@opentelemetry/api`; set up the SDK and exporter yourself (e.g. `@opentelemetry/sdk-node`) before the app starts: `{ name?, ignore? }`. |
| `MonitorOptions` | interface | Options for `app.useMonitor()`: `{ path?, token?, history?, logBuffer?, logRequests?, traces? }`. |
| `MonitorSample` | interface | One second of metrics. |
| `MonitorLog` | interface | A log line in the monitor: `{ t, level, msg, data?, trace? }`. |
| `MonitorService` | interface | A service the monitor lists, and whether it's on: `{ name, enabled, detail? }`. |
| `MonitorRoute` | interface | One route's request count, errors and average time: `{ method, url, count, errors, avgMs }`. |
| `SpanAttributes` | type | Values a span can carry. |
| `MonitorSpan` | interface | One timed step inside a request, as `megh monit` shows it: `{ id, parent, name, kind, start, duration, attrs?, error? }`. |
| `MonitorTrace` | interface | One request with its spans and the logs written while it ran: `{ spans, logs, errorStack? }`. |
| `MonitorTraceSummary` | interface | One request, as the trace list shows it. |

<!-- no-check: signatures -->
```ts
LoggerService.getPino(): pino.Logger                       // the shared instance
LoggerService.configure(config?: LoggerConfig): pino.Logger // replace it
LoggerService.child(bindings: pino.Bindings): pino.Logger
```

## Health

Guide: [Health checks](/advanced/health).

| Export | Kind | Description |
| --- | --- | --- |
| `HealthCheck` | type | `() => unknown \| Promise<unknown>`. Passes unless it throws, rejects or returns `false`. |
| `HealthOptions` | interface | `{ path?, readyPath?, checks?, timeout? }`. Defaults: `/health`, `/ready`, 5000 ms. |
| `HealthCheckResult` | interface | `{ status: "up" \| "down"; durationMs; error? }`. |
| `ReadinessReport` | interface | `{ status: "ok" \| "error"; checks }`. |
| `HealthRegistry` | class | Runs readiness checks and serves the health routes. The application creates one. |
| `SKIP_GLOBAL_MIDDLEWARE` | const | Route config flag that makes `useMiddlewares` skip a route. |

Enable with `app.useHealth(options?)` and add checks with `app.addHealthCheck(name, check)`.

## Plugins

Guide: [Plugins](/advanced/plugins).

| Export | Kind | Description |
| --- | --- | --- |
| `definePlugin` | function | `definePlugin(plugin: MeghPlugin): MeghPlugin`. Identity helper that type-checks a plugin. |
| `MeghPlugin` | interface | `{ name: string; dependsOn?: string[]; register(ctx: PluginContext): void }`. |
| `PluginContext` | interface | `{ app, container, http, logger, extend(name, method), onInit, onReady, onClose, addHealthCheck }`. |
| `PluginOptions` | type | `{ plugins?: MeghPlugin[]; autoloadPlugins?: boolean }`, part of `MeghApplicationOptions`. |

## Testing

Guide: [Testing](/advanced/testing).

| Export | Kind | Description |
| --- | --- | --- |
| `MeghTest` | class | Static test helpers (below). |
| `TestApplication` | interface | Test client: `get`, `post`, `put`, `patch`, `delete`, `options` take `(url, options?: InjectOptions)`; plus `getController(controller, deps?)`, `app`, `ready()` and `close()`. |
| `TestStartOptions` | type | `{ errorDetails?: boolean; scheduler?: boolean }`: show 5xx details (default `true`), start scheduled tasks (default `false`). |
| `TestAppOptions` | type | `TestStartOptions & { controllers: Constructor[] }`. |
| `ContainerResetOptions` | type | `{ all?: boolean }`, for `MeghContainer.reset()` and `MeghTest.clean()`. |
| `TestResponse` | type | The Fastify inject response, or a promise of it. |

`Messaging.fake()` and `MessagingFake`, for asserting on events, messages and
jobs, are under [Messaging](#messaging).

<!-- no-check: signatures -->
```ts
MeghTest.createTestApplication(options: TestAppOptions): TestApplication
MeghTest.from(app: MeghApplication, options?: TestStartOptions): TestApplication
MeghTest.getController<T>(controller: Constructor<T>, deps?: any[]): T
MeghTest.getProvider<T>(service: Constructor<T>, deps?: any[]): T
MeghTest.clean(options?: ContainerResetOptions): void   // reset the container
```

`from()` starts the app like `run()` without listening; calling it again for
the same app shares that startup.

`getController` and `getProvider` register `deps` in place of the class's
constructor dependencies, in order.

## Helper types

Guide: [Helpers](/core-concept/helpers).

| Export | Kind | Description |
| --- | --- | --- |
| `FluentString` | class | A string in a chain. Each step returns a new `FluentString`; end with `asString()`. |
| `StringHelperType` | type | Type of `StringHelper`. |
| `NumberFormatOptions` | type | Options for the number format methods: `{ locale?, decimals?, maxDecimals? }`. |
| `FluentNumber` | class | A number in a chain. Each step returns a new `FluentNumber`; end with `asNumber()` or a format method. |
| `FormattedNumber` | class | The text a format method produced; end with `asString()`. |
| `NumberHelperType` | type | Type of `NumberHelper`. |
| `DateInput` | type | What the date helper accepts: `Date \| number \| string \| FluentDate`. |
| `DateUnit` | type | `"millisecond"` to `"year"`. |
| `DateFormatOptions` | type | Options for `format()`: `{ locale? }`. |
| `WeekOptions` | type | The day a week starts on; 0 is Sunday: `{ weekStartsOn? }`. |
| `FluentDate` | class | A date in a chain. Each step returns a new `FluentDate`; end with `asDate()`, `asIso()` or `format()`. |
| `FormattedDate` | class | The text `format()` produced. End with `asString()`, or `asDate()` to go back to the date. |
| `DateHelperType` | type | Type of `DateHelper`. |
| `FileInfo` | type | What the path helper reports about a file. |
| `FluentPath` | class | A path in a chain. Each step returns a new `FluentPath`; end with `asString()`. |
| `PathHelperType` | type | Type of `PathHelper`. |

## Types

| Export | Kind | Description |
| --- | --- | --- |
| `HttpRequest` | interface | The request type handlers and middleware receive: Fastify's request with Megh's additions. |
| `HttpReply` | interface | Fastify's reply. |
| `Constructor` | type | `new (...args: any[]) => T`. |

## AI

From `@meghjs/ai`. Guides: [Tools](/ai/tools) and [Agents](/ai/agents), which
cover the functions and decorators. This table lists the rest.

| Export | Kind | Description |
| --- | --- | --- |
| `ToolOptions` | interface | Options for `@Tool()`: `{ description, name?, confirm?, tags?, maxOutput? }`. |
| `ToolsConfig` | interface | Settings from `app.useTools(...)`: `{ maxOutput?, forwardHeaders?, logArguments? }`. |
| `ToolCallOptions` | interface | Options for calling a tool: `{ request?, headers?, confirmed?, user? }`. |
| `ToolResult` | interface | What a tool call returns: `{ ok, status, data?, content, truncated?, needsConfirmation? }`. |
| `ToolDefinition` | interface | A route exposed as a tool. |
| `ToolFilter` | interface | Pick tools by tag (any of), name, or whether they need approval. With none, every tool: `{ tags?, names?, confirm? }`. |
| `JsonSchema` | type | JSON Schema object, as sent to a model. |
| `aiPlugin` | const | The plugin that adds `useTools()`, `useMcp()` and `useAgents()`. Loaded for you. |
| `McpOptions` | interface | Options of `app.useMcp(...)`. |
| `AgentOptions` | interface | Options for `@Agent()`: `{ name?, model, system?, tools?, limits?, queue?, attempts? }`. |
| `AgentModelConfig` | interface | Which model an agent runs on: `{ provider, id, maxTokens?, baseURL?, apiKey? }`. |
| `AgentLimits` | interface | Hard limits for one run. Reaching one fails the run, with the limit's name as `error.reason`: `{ steps?, tokens?, duration?, toolCalls? }`. |
| `AgentClass` | type | A class that extends `MeghAgent`. |
| `AgentsOptions` | interface | Settings from `app.useAgents(agents, options)`: `{ store?, worker?, models? }`. |
| `AgentStartOptions` | interface | Options for `agents.start()`: `{ user?, model? }`. |
| `AgentRun` | class | A run, as `agents.start()` and `agents.get()` return it. In the process that runs it, it follows the run as it advances; elsewhere call `refresh()` or `agents.get(id)` for the latest state. |
| `AgentRunToolCall` | interface | A tool call a run made, as `AgentRun.toolCalls` lists it: `{ tool, args, status, httpStatus?, content? }`. |
| `FakeAgentModel` | class | Returned by `AgentModel.fake`. |
| `FakeModelResponse` | interface | One scripted answer of `AgentModel.fake`: `{ text?, toolCalls?, usage?, delay?, error? }`. |
| `FakeModelStep` | type | A `FakeModelResponse`, or a function of the request that returns one. |
| `AnthropicModel` | class | Runs agents on the Anthropic Messages API. Needs `@anthropic-ai/sdk`. |
| `AnthropicModelOptions` | interface | Options for `new AnthropicModel()`: `{ apiKey?, baseURL?, client? }`. |
| `AnthropicClientLike` | interface | The part of the `@anthropic-ai/sdk` client the adapter uses: `{ messages }`. |
| `OpenAIModel` | class | Runs agents on the OpenAI Chat Completions API, or a compatible server. Needs `openai`. |
| `OpenAIModelOptions` | interface | Options for `new OpenAIModel()`: `{ apiKey?, baseURL?, client? }`. |
| `OpenAIClientLike` | interface | The part of the `openai` client the adapter uses: `{ chat }`. |
| `MemoryAgentRunStore` | class | Keeps runs in this process. For tests and local development, with the memory queue transport: runs are lost on restart and other processes can't see them. |
| `AgentRunPatch` | type | Fields of a run that `update` changes. Steps are saved with `saveStep`. |
| `AgentRunListOptions` | interface | Filters for listing runs: `{ agent?, status?, limit? }`. |
| `AgentMessage` | type | One message of a run's conversation, in a provider-neutral shape. |
| `AgentModelAdapter` | interface | A model an agent can call. Megh ships adapters for Anthropic and OpenAI (and OpenAI-compatible servers); write your own by implementing `generate`: `{ provider, generate() }`. |
| `AgentRunError` | interface | Why a run failed: a limit's name, `approval`, `interrupted`, `agent` or `error`: `{ reason, message }`. |
| `AgentRunRecord` | interface | A run as the store keeps it. |
| `AgentRunStatus` | type | `"queued"`, `"running"`, `"waiting_approval"`, `"succeeded"`, `"failed"`, `"cancelled"` or `"expired"`. |
| `AgentStep` | type | One saved step of a run: a model call or a tool call. |
| `AgentToolCall` | interface | A tool call the model asked for: `{ id, name, args, invalidArguments? }`. |
| `ModelRequest` | interface | What a model adapter is asked to do: one call: `{ model, system?, messages, tools, maxTokens, signal? }`. |
| `ModelResponse` | interface | What a model adapter returns: `{ text, toolCalls, usage, stopReason?, raw? }`. |
| `ModelTool` | interface | A tool as a model sees it: `{ name, description, inputSchema }`. |
| `TokenUsage` | interface | Tokens a run or a model call used: `{ inputTokens, outputTokens }`. |

## OAuth

From `@meghjs/oauth`. Guide: [Social sign-in](/advanced/oauth), which covers the
providers and `OAuthManager`. This table lists the rest.

| Export | Kind | Description |
| --- | --- | --- |
| `RedirectOptions` | interface | Options for starting a sign-in: `{ returnTo?, codeChallenge?, scopes?, params? }`. |
| `OAuthErrorReason` | type | Why a sign-in failed. Safe to log and to branch on. |
| `MemoryCodeStore` | class | Codes in this process's memory: the default. With several app instances behind a load balancer, use a shared store such as `RedisCodeStore`. |
| `OAuthCodeStore` | interface | Where codes are kept. Keys are SHA-256 hashes of the codes, never the codes themselves. `take` must read and delete in one step, so a code works once even when two requests race: `{ set(), take() }`. |
| `RedisCodeClient` | interface | The node-redis (v4+) client methods `RedisCodeStore` uses: `{ set(), getDel() }`. |
| `OAuthOptions` | interface | Options for `app.useOAuth()`: `{ providers, baseUrl?, callbackPath?, secret?, stateMaxAge?, timeoutMs?, allowedReturnOrigins?, codeStore?, codeTtl? }`. |
| `OAuthCallbackResult` | interface | What `OAuthManager.callback()` returns: `{ profile, tokens, returnTo?, codeChallenge? }`. |
| `OAuthProfile` | interface | The signed-in visitor, the same shape for every provider: `{ provider, id, email, emailVerified, name, username, avatar, raw }`. |
| `OAuthProvider` | interface | A provider, as `github()`, `google()` or `oauth2()` build it. Pass it to `useOAuth({ providers })`. |
| `OAuthTokens` | interface | The tokens a provider returned for an authorization code: `{ accessToken, tokenType, refreshToken?, expiresIn?, scope?, idToken?, idTokenClaims?, raw }`. |
| `AccessTokenContext` | interface | What `verifyAccessToken()` gets: `{ clientId, clientSecret, request() }`. |
| `MobileTokens` | interface | What `OAuthManager.verifyToken()` takes from a mobile app: `{ idToken?, accessToken?, nonce? }`. |
| `OidcSettings` | interface | OpenID Connect settings for a provider; `oidc()` and `google()` fill them in: `{ issuer, issuers?, jwksUri?, userinfoUrl?, algorithms?, checkClaims?() }`. |
| `ProfileContext` | interface | What else `profile()` gets besides the tokens and `http`: `{ params, clientId, clientSecret }`. |
| `ProviderHttp` | interface | Fetches JSON from a provider's API; given to `profile()`: `{ getJson(), userinfo() }`. |
| `OAuth2ProviderOptions` | interface | Options for `oauth2()`. |
| `ProviderOptions` | interface | Settings shared by every provider factory: `{ clientId?, clientSecret?, scopes?, authorizeParams?, pkce?, audiences? }`. |
| `GitHubOptions` | interface | Options for `github()`: `{ enterpriseUrl? }`. |
| `GoogleOptions` | interface | Options for `google()`: `{ hostedDomain? }`. |
| `MICROSOFT_CONSUMERS_TENANT` | const | The tenant every personal Microsoft account belongs to. |
| `MicrosoftOptions` | interface | Options for `microsoft()`: `{ tenant? }`. |
| `appleClientSecret` | function | The ES256 JWT Apple takes as the client secret. |
| `AppleOptions` | interface | Options for `apple()`: `{ clientId?, teamId?, keyId?, privateKey? }`. |
| `FacebookOptions` | interface | Options for `facebook()`: `{ graphVersion? }`. |
| `standardProfile` | function | The profile from standard OpenID claims: the verified ID token first, then the userinfo endpoint for anything it leaves out. |
| `OidcProviderOptions` | interface | Options for `oidc()`. |

## MCP server

From `@meghjs/mcp`. Guide: [MCP server](/ai/mcp).

| Export | Kind | Description |
| --- | --- | --- |
| `ServerOptions` | type | Options for `createServer()`: `{ projectRoot?, version?, readOnly?, docs? }`. |
| `DocPage` | type | A page of the Megh docs: `{ path, title, description }`. |
| `DocHit` | type | A search result: a `DocPage` with its score and matching text. |

## Other exports

These are exported for plugins and other `@meghjs` packages. Prefer the APIs
above.

| Export | Kind | Description |
| --- | --- | --- |
| `loadPackageFromClient` | function | Load an optional dependency from the app's `node_modules`. |
| `PackageLoader` | type | Type of `loadPackageFromClient`. |

Exports marked `@internal` in the source, and shown so by your editor, aren't
listed here. They aren't part of the API and can change in any release.

Metadata keys, registries, router metadata types and the helpers Megh uses
internally are not exported. See
[Upgrading to 0.9](/getting-started/upgrading-0.9#internal-exports-are-removed)
for the list that was removed.
