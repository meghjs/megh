---
title: Upgrading to 0.10
description: "What changes in Megh 0.10.5, 0.10.3, 0.10.2, 0.10.1 and 0.10.0: 0.10.5 adds refresh tokens, password reset and email verification to the auth scaffold and turns on strict in new apps; 0.10.3 adds CSRF protection, redacts secrets in logs and sends security headers in new apps; 0.10.2 fixes 16 bugs in validation, uploads, the CLI and new projects; 0.10.1 closes security gaps (mass assignment, page size, cache size, generated controllers and login routes, AI tool paths); 0.10.0 moves the ORM to its own package, @meghjs/orm; the Redis, RabbitMQ and BullMQ clients become optional installs; fail-closed authorize(), middleware after authentication, @Public() precedence; Kafka transport, ESM apps, multi-handler authentication."
---

# Upgrading to 0.10

The `@meghjs` packages share one version number. Upgrade them together:

```sh
npm i @meghjs/core@~0.10.5
npm i @meghjs/orm@~0.10.5    # if you use the ORM: new in 0.10
npm i -D @meghjs/cli@~0.10.5
npm i @meghjs/ai@~0.10.5     # if you use @meghjs/ai
npm i @meghjs/oauth@~0.10.5  # if you use social sign-in: new in 0.10
```

0.10.0 has breaking changes. Read this page before upgrading, or let
`megh upgrade` make most of them for you.

Upgrading from 0.8? See [Upgrading to 0.9](/getting-started/upgrading-0.9)
first.

Already on 0.10.3? 0.10.5 is safe to install: it breaks nothing. It adds refresh
tokens, password reset and email verification to `megh sc:auth`; see
[Changed in 0.10.5](#changed-in-0-10-5).

Already on 0.10.2? 0.10.3 is about security: CSRF protection, secrets kept out
of logs, and security headers in new apps. It changes what logs contain and
some default headers, so read [Changed in 0.10.3](#changed-in-0-10-3) first.

Already on 0.10.1? 0.10.2 fixes bugs and adds a few features. Some fixes
change what a request or a command returns, so read
[Fixed in 0.10.2](#fixed-in-0-10-2) first.

Already on 0.10.0? 0.10.1 is a security release: it closes gaps where a
client could set columns it shouldn't, ask for huge pages, fill the memory
cache, call generated routes without signing in, guess passwords without
limit, or steer an AI tool call to another route. It has no breaking API
changes, but a few defaults are now stricter. Read
[Fixed in 0.10.1](#fixed-in-0-10-1); each item says how to tell whether it
affects you.

::: tip Upgrade with one command
Commit your work, then run:

```sh
npx @meghjs/cli@latest upgrade
```

[`megh upgrade`](/cli/basic#upgrade) moves your ORM imports from
`@meghjs/core` to `@meghjs/orm` and installs it
([below](#the-orm-is-its-own-package)), and tells you which messaging client
to install if your app uses Redis or RabbitMQ
([below](#messaging-drivers-are-optional)), and renames `registerFastifyPlugin()`
([below](#registerfastifyplugin-is-now-usefastifyplugin)). Add `--dry-run` to see the
changes first.
:::

Each item below says how to tell whether it affects you.

## The ORM is its own package

MeghORM moves out of `@meghjs/core` into `@meghjs/orm`: models and their
decorators, `DB`, `Schema`, migrations, seeders, factories and
`useMeghORM()`. Apps that don't use a database install less, and the ORM can
change without touching core.

**Affects you if** your app calls `useMeghORM()` or `useDatabase()`, or
imports any ORM name (`Model`, `Table`, `Column`, `DB`, `Schema`,
`defineMigration`, `defineSeeder`, `defineFactory`, `Row`, …) from
`@meghjs/core`.

1. Install it, at the same version as core:

   ```sh
   npm i @meghjs/orm@~0.10.5
   ```

2. Import the ORM from `@meghjs/orm`. Everything else stays in core:

   ```ts
   // Before
   import { AppService, Column, Model, Table, type Row } from '@meghjs/core';

   // After
   import { AppService } from '@meghjs/core';
   import { Column, Model, Table, type Row } from '@meghjs/orm';
   ```

`app.useMeghORM()` keeps working without importing anything: `@meghjs/orm` is
a Megh plugin, and installing it is enough. An app created with
`autoloadPlugins: false` passes the plugin itself:

```ts
import { ormPlugin } from '@meghjs/orm';

const app = Megh.createApplication({ autoloadPlugins: false, plugins: [ormPlugin] });
```

`megh migrate`, `megh db:seed` and the `make:*` generators use
`@meghjs/orm` from your project. `kysely` comes with `@meghjs/orm` now, and
`@faker-js/faker` (for factories) is an optional dependency of it.

::: warning One copy of core
`@meghjs/orm` uses your app's `@meghjs/core`, so install matching versions.
If two copies of core end up installed (`npm ls @meghjs/core` shows both), the
app refuses to start with `Two copies of @meghjs/core are installed`.
:::

`megh upgrade` rewrites the imports, splitting mixed import lines and keeping
`type` imports, and adds `@meghjs/orm` to `package.json`. It leaves a
`TODO(megh-upgrade)` comment where it can't be sure: an ORM name used through
`import * as megh from '@meghjs/core'`, or re-exported from your own module.

## Messaging drivers are optional

`@meghjs/core` no longer installs the Redis client (`@redis/client`), BullMQ
or the RabbitMQ client (`amqplib`). Megh loads them the first time a
transport needs them, like Kafka's client already was. An app that doesn't
use them installs about 15 MB less.

**Affects you if** your app uses the `redis` or `rabbitmq` transport for
messaging or queues, the Redis cache, or the Redis rate limit store. Install
the client it uses:

::: code-group
```sh [redis]
npm install @redis/client           # messaging, cache, rate limit
npm install bullmq @redis/client    # queues on Redis
```
```sh [rabbitmq]
npm install amqplib
```
:::

Without it, the app throws when it first uses the transport, naming the
package to install. `megh upgrade` checks `MEGH_MESSAGING_TRANSPORT`,
`MEGH_QUEUE_TRANSPORT` and `transport: 'redis'` in your code, and prints the
command.

## Authentication and authorization

### `authorize()` is fail-closed

Authorization handlers must explicitly return `true` to allow a request (or
throw an `HttpExceptions` error such as `HttpExceptions.unauthorized()`).
Returning `undefined`, `null`, the `request` object, or any value other than
`true` now denies with `403 Forbidden`.

```ts
// Before (implicitly allowed when returning nothing or `req`)
authorize(req: IRequest) {
  if (!req.user) throw HttpExceptions.unauthorized();
}

// After
authorize(req: IRequest) {
  if (!req.user) throw HttpExceptions.unauthorized();
  return true;
}
```

### Feature, controller and route middleware run after authentication

`@UseMiddleware()` and `feature.useMiddlewares()` now run **after**
`useAuthentication()` so they can read `request.user` and `requestContext.user`
(for tenant context, audit logging, and user-scoped checks). Global middleware
registered with `app.useMiddlewares([...])` still runs before authentication.

- Pass `{ beforeAuth: true }` to `@UseMiddleware()`, `feature.useMiddlewares()`,
  or inline `.useMiddleware()` to keep a route/controller middleware before
  authentication.
- Pass `{ afterAuth: true }` to `app.useMiddlewares([...], { afterAuth: true })`
  to run a global middleware after authentication.

### `@Public()` overrides controller and feature authorization

Narrower scope now wins: putting `@Public()` on a method inside an
`@Authorized()` controller (or a feature with `feature.useAuthorization()`)
makes that route public instead of warning and keeping it protected. Putting
`@Authorized()` on a method inside a `@Public()` controller protects that
method without warning. A conflict warning is logged only when both `@Public()`
and `@Authorized()` are placed on the same method or same class.

### `@Public()` is not inherited

`@Public()` now opens only the class or method it is written on. A controller
that extends a `@Public()` base class, or a method that overrides a `@Public()`
method, gets its usual authorization (method, class, feature or the global
`default`) unless it adds `@Public()` itself. Before, both silently inherited
the parent's `@Public()`, so a subclass in a feature with
`feature.useAuthorization()` was left open.

### Auth settings after startup throw

`useAuthentication()`, `useAuthorization()` and `useMiddlewares()` now throw
when called after routes are built: in an `onReady` hook or after `run()`.
Before, they were silently ignored, so a late
`useAuthorization(..., { default: 'authenticated' })` left every route public.
Call them before `run()`, or in an `onInit` hook.

## `registerFastifyPlugin()` is now `useFastifyPlugin()`

**Affects you if** your app calls `app.registerFastifyPlugin()`. Rename it,
or let `megh upgrade` do it; the arguments are the same. It also takes an array, to load several plugins
in order:

```ts
// Before
app.registerFastifyPlugin(etag);

// After
app.useFastifyPlugin(etag);
app.useFastifyPlugin(etag, { weak: true });
app.useFastifyPlugin([etag, helmet]);
```

## Added

- **Multi-handler `useAuthentication()` and `@Authenticate()`:** pass an
  ordered array (`app.useAuthentication([SessionAuth, JwtAuth])`) or a named
  map (`app.useAuthentication({ session: SessionAuth, jwt: JwtAuth })`). Select
  schemes per feature, controller, route, or inline route with
  `@Authenticate('jwt')`, `feature.useAuthentication('jwt')`, or
  `.authenticate('jwt')`. Socket.IO handshakes also try every registered
  authentication handler in order.
- **Typed `@Authorized` options:** augment `MeghAuthorizationOptions` to type
  `@Authorized({...})` globally, or create strategy-bound typed decorators with
  `createAuthorizedDecorator<TOptions>(name?)`.
- **Feature-level auth:** `feature.useAuthorization(options?)` and
  `feature.useAuthentication(schemes)`.
- **App-scoped & async gates:** gates are isolated per `MeghApplication`
  instance (`app.gate`), and async gate checks work with `gate.allowsAsync()`,
  `gate.deniesAsync()`, and `gate.authorizeAsync()`.
- **Skip authentication on public routes:** `@Public({ skipAuth: true })` and
  inline `.public({ skipAuth: true })` skip `useAuthentication()` in addition
  to authorization.
- **Kafka messaging transport:** set `MEGH_MESSAGING_TRANSPORT=kafka` and
  `MEGH_MESSAGING_URL=kafka-1:9092,kafka-2:9092` (or `kafkas://user:pass@...`
  for TLS and SASL), then install `@confluentinc/kafka-javascript`. Events use
  one topic per message type and one consumer group per listener group, with
  dead letters in a compacted `megh.dlq` topic. Kafka carries events only:
  queues refuse it, and it has no delayed delivery. See
  [Kafka](/advanced/messaging#kafka).
- **ESM and CommonJS apps:** `megh new --module esm` (or `commonjs`, the
  default) scaffolds either kind, generators write `.js` extensions on relative
  imports in ESM projects, and discovery, migrations and workers load ES modules
  (including top-level `await`). `megh doctor` checks that `package.json` and
  `tsconfig.json` agree. See [ESM or CommonJS?](/reference/faq#esm-or-commonjs).
- **`megh new` confirms before it writes:** in a terminal it shows a summary of
  your choices (app type, module system, package manager and each feature) and
  asks to create, go back and change them, or cancel. `--yes` skips it.
- **AI features in `megh new`:** `--features ai` installs `@meghjs/ai` and an
  LLM SDK (`--ai-provider anthropic`, `openai` or `none`), `mcp` serves your
  `@Tool()` routes at `/mcp` with `app.useMcp()`, and `assistant` sets up the
  Megh MCP server for Claude Code, Cursor and VS Code. See
  [Application (`megh new`)](/cli/basic#application-megh-new).
- **Social sign-in with `@meghjs/oauth`:** a new package for sign-in with
  Google, GitHub, Microsoft, Apple, LinkedIn, Facebook, X and Discord, or any
  OpenID Connect or OAuth 2.0 provider. It covers server-rendered apps,
  single-page apps (one-time codes) and mobile apps (token sign-in), and links
  several providers to one account. Install it with
  `npm i @meghjs/oauth@~0.10.0`. See [Social Sign-in](/advanced/oauth).
- **`megh sc:auth --social`:** scaffolds social sign-in next to JWT or API-key
  auth, e.g. `npx megh sc:auth --strategy jwt --social google,github`. See
  [Social Sign-in](/cli/scaffold/auth#social-sign-in).

## Fixed

- **`useSession()` reads form posts:** a plain `<form method="post">` sends
  `application/x-www-form-urlencoded`, which was answered
  `415 Unsupported Media Type` unless the app also called
  `useMethodOverride()`. Apps with `useSession()` now parse it. A parser you
  register yourself, such as `@fastify/formbody`, still takes precedence.

## Changed in 0.10.5

0.10.5 has no breaking changes. It also contains 0.10.4, which was tagged on
GitHub but not published to npm.

New:

- **Refresh tokens and logout** in `megh sc:auth` with JWTs. Access tokens now last
  15 minutes instead of a day, and `/auth/refresh`, `/auth/logout` and
  `/auth/logout-all` are generated. An app you already scaffolded doesn't change;
  see [Running it again](/cli/scaffold/auth#running-it-again) to add them.
- **Password reset and email verification**, with `megh sc:auth --password-reset
  --verify-email`. See
  [Password reset and email verification](/cli/scaffold/auth#password-reset-and-email-verification).
- **`find()` on ORM queries.** `Post.withTrashed().find(id)` and
  `User.with('posts').find(id)` work, with `findOrFail()` next to it. An
  `orWhere()` in the query can't widen the lookup.
- **One style for test fakes.** `Messaging.fake()` has `assert*` methods like
  the other fakes (`expect*` still works), and every fake has `restore()`. See
  [Fakes](/advanced/testing#fakes).
- **`mailer` helper**, for sending mail outside a class, next to `notifier`.
- **Warning for a query in a loop.** In development, the ORM logs a `select` that
  one request runs 10 times, with the line it came from. Set
  `warnRepeatedQueries` in `useMeghORM()` to change the limit, or to `false`.
  See [Queries in a loop](/advanced/orm/relations#queries-in-a-loop).
- **`strict` in new apps.** `megh new` turns on TypeScript's `strict`, checks the
  types of `test/`, and adds a `typecheck` script. An existing app keeps its
  settings; to do the same, set `"strict": true` and
  `"strictPropertyInitialization": false` in `tsconfig.json`, add `test/**/*` to
  its `include`, and move `rootDir` to `tsconfig.build.json` with
  `"include": ["megh-env.d.ts", "src/**/*"]`.
- **The [API reference](/reference/api) lists every public export**, including
  those of `@meghjs/ai`, `@meghjs/oauth` and `@meghjs/mcp`. Exports marked
  `@internal` still work, but aren't part of the API. Don't use them in new code.

Fixed:

- `app.mapGet('/', (req) => ...)` and the other inline routes type `req` and
  `res`. An untyped `req` was `never`.
- A middleware's `invoke()` may return the request without being `async`.
- `MeghTest` warns when a request gets options it doesn't know, such as a body
  passed without `payload`.

## Changed in 0.10.3

### Logs redact secrets

Fields named like a secret, such as `password`, `accessToken` or
`authorization`, are written as `[Redacted]`, at any depth. Fastify's request
logs, if you turned them on, leave out the query string.

**Affects you if** you search or alert on those fields, or read query strings
from the request logs. Add names with
`LoggerService.configure({ redact: ['iban'] })`, or turn redaction off with
`redact: false`. To log the query string, set your own `req` serializer. See
[Logging](/advanced/logging#secrets).

### `useSecurityHeaders()` has new defaults

- `Referrer-Policy` is `same-origin`, not `no-referrer`. The old value sent
  Inertia forms with validation errors to `/` instead of back to the form.
  Other sites still never see the URL.
- `upgrade-insecure-requests` is sent over HTTPS only. Over plain HTTP it
  stopped the page's own CSS and scripts from loading.
- `@react` and Vite's dev server work with the default policy.

**Affects you if** your app calls `app.useSecurityHeaders()`. Behind a proxy
that handles HTTPS, set [`trustProxy`](/production/security#terminate-https-at-a-proxy)
to keep `upgrade-insecure-requests`. For the old referrer policy, pass
`referrerPolicy: 'no-referrer'`.

### `@Matches` doesn't run on a value that is too long

When `@MaxLength` or `@Length` on the same property already fails because the
value is too long, the error lists only that, not `matches` as well.

**Affects you if** a client or a test expects both messages.

### New in 0.10.3

- **CSRF protection.** `app.useCsrf()` checks the token that `@csrf` prints, and
  answers 403 without a valid one. It's opt-in: put `@csrf` in every form that
  posts to your app, then call it. Inertia forms need no changes. `@SkipCsrf()`
  or `useCsrf({ except })` leaves out webhooks and other callers that can't
  send a token. See
  [Turn on CSRF protection](/production/security#turn-on-csrf-protection).
- **Security headers in new apps.** `megh new` calls `app.useSecurityHeaders()`
  in `src/app.ts`. Existing apps don't change; add the line to get them. The
  policy blocks your own inline scripts, so check your pages afterwards. See
  [Add security headers](/production/security#add-security-headers).
- **A warning for slow `@Matches` patterns.** At startup, Megh names regular
  expressions that a short input can use to block the server. Nothing stops
  working. See [Slow patterns](/core-concept/validation#slow-patterns).

## Fixed in 0.10.2

### Parameter validation errors match body errors

A failed `@Param`, `@Query` or `@Header` rule now answers with an `errors`
list, like a failed DTO: `errors: [{ path, location, constraints }]`. A
missing field reports one message instead of one per rule, and an error that
only has a message no longer repeats it in `data`.

**Affects you if** a client or a test reads the body of a 400, or reads
`data.message` of an error. Use `message` and `errors` instead. See
[Error handling](/core-concept/error-handling).

### Number parameters accept plain decimals only

`0x10`, `1e3` and an empty value used to be converted. They now get a 400.

**Affects you if** clients send numbers in another notation than `42`, `-1` or
`3.14`.

### `Megh.createApplication()` returns a new app

Every call creates an application. Later calls used to return the first one
and ignore their options.

**Affects you if** your code calls it again to get the same app. Export the
app from `src/app.ts` and import it instead.

### An unset `NODE_ENV` is production everywhere

Most of Megh already treated it that way. Now `useMonitor()` without a token,
Redis or RabbitMQ on another host without TLS, and a leftover Vite `hot` file
do too.

**Affects you if** you start a build with plain `node dist/serve.js` and
don't set `NODE_ENV`. Set `NODE_ENV=development` to run a build locally.
`megh start` and `megh serve` work as before.

### Rejected uploads answer 4xx

A file of the wrong type gets a 415, one that is too large a 413, and a
missing file or an unsafe name a 400. They were all a 500. See
[File uploads](/advanced/file-uploads).

### `Collection` fixes

`max()` and `min()` on an empty collection return `undefined`, or the fallback
you pass, instead of `-Infinity` and `Infinity`. `update()` leaves a field set
to `undefined` as it was; `null` still clears it.

**Affects you if** you do arithmetic on `max()`: write `max('id', 0) + 1`.

### `megh make:model` writes a Megh ORM model

It does so when the project has `@meghjs/orm`. Pass `--plain` for a plain
class.

### Also fixed

- `Mailer.fake()` works without a sender address.
- An OAuth provider without its keys is left off with a warning in development
  and tests, instead of stopping the app. Production still refuses to start.
- `sc:auth` installs the packages it needs, and `make:resource` registers its
  controller.
- `route:list` shows feature, global and version prefixes, and reports routes
  declared twice.
- `make:test` accepts a file path, and `make:model --fields` adds the
  relations of its foreign keys.
- `megh-env.d.ts` follows the plugins in `package.json`; `npx megh doctor`
  updates it.
- Migration names use UTC. A new one still sorts after your existing ones.

### New in 0.10.2

- ORM: `whereContains()`, `whereStartsWith()` and `sortBy()` take user input
  safely. See [Queries](/advanced/orm/queries).
- CLI: `make:notification`, `make:gate` and `make:policy`.
- `megh new` uses Vitest 5, needs Node.js 22.12 or later, puts `@meghjs/cli`
  in `devDependencies`, and starts with plain Node. Existing projects don't
  change. See [Starting](/production/deployment#starting).

## Fixed in 0.10.1

### `fill()` and `create()` respect `fillable` / `guarded`

`Model.fill()` and `Model.create()` assigned every key they were given, so
`post.fill(req.body)` let a client set any column: the primary key, an owner
such as `user_id`, timestamps or `deleted_at`.

Models can now declare `static fillable` (only these columns come from
input) or `static guarded` (every column except these). Keys they don't
allow are dropped without an error. `fill()` also always drops the primary
key, the timestamps and `deletedAt`. Use `forceFill()` and `forceCreate()`
for values your own code sets. See
[Mass assignment](/advanced/orm/models#mass-assignment).

**Affects you if** your code calls `fill()` to set the primary key, a
timestamp or `deletedAt`: those keys are now dropped. Use `forceFill()`
instead. Models without `fillable` or `guarded` behave as before otherwise.
Add one to every model that takes a request body.

### `paginate()` caps the page size at 100

`perPage` and `page` usually come from the query string, so
`?perPage=1000000` loaded a whole table and `?page=1e308` was a database
error. Every `paginate()`, `simplePaginate()` and `cursorPaginate()`, on
models, repositories and collections, now caps `perPage` at 100, treats
junk values as the default, and keeps `page` to a safe integer.

**Affects you if** a client or your code asks for more than 100 rows per
page. Raise the cap once at startup:

```ts
import { setPaginationLimits } from '@meghjs/core';

setPaginationLimits({ maxPerPage: 500 });
```

To read a whole table, use `chunk()` or `lazy()`, which aren't capped. See
[Page size limit](/advanced/orm/queries#page-size-limit).

### The memory cache keeps at most 10000 entries

The memory cache had no size limit, so a cached route keyed on user input
could grow until the process ran out of memory. It now drops the least
recently used entry past 10000 entries. Invalidating a tag also clears its
keys from their other tags, and overwriting a key replaces its tags.

**Affects you if** you rely on more than 10000 entries staying in the memory
cache. Raise the limit, or turn it off with `Infinity`:

```ts
app.useCache({ provider: 'memory', maxEntries: 50_000 });
```

See [Caching](/advanced/caching).

### Generated resource controllers are protected

`megh make:resource` (and `make:controller` / `make:service` with `-m`)
generated controllers with no authentication, and put an owner column such
as `user_id` in their DTOs. Anyone could list, create, re-own and delete
every user's rows.

Now, when `src/app.ts` sets up authentication, the controller gets
`@Authorized()`, and a model with an owner column is limited to the signed-in
user's rows. Without authentication the routes stay public, and the command
says so. New options: `--public`, `--owner <column>` and `--no-owner`. See
[Who can call it](/cli/generators#who-can-call-it).

**Affects you if** you generated resources with 0.10.0 or earlier. They
don't change by themselves: add `@Authorized()` by hand, or run
`npx megh make:resource <name> --force` again once authentication is set up.

### `sc:auth` rate-limits login and register

The auth controller `megh sc:auth` generates had no rate limit on
`POST /auth/login` or `POST /auth/register`, so a client could guess
passwords without limit. Login now allows 5 attempts per client a minute,
and register 5 per 15 minutes. See
[`sc:auth`](/cli/scaffold/auth).

**Affects you if** you scaffolded auth with 0.10.0 or earlier: add
`@RateLimit(...)` to those routes yourself, as the generated controller now
does. Behind a proxy, set `trustProxy`, or every client shares one limit. A
test suite that signs in more than 5 times a minute gets a 429: sign in once
in `beforeAll` and reuse the token.

### AI tool calls stay on their own route

`@meghjs/ai` put path arguments into the route's URL with
`encodeURIComponent`, which leaves `.` and `..` unchanged. A tool call with
`id: ".."` on `/users/:id/profile` reached `/users/profile`, so a
prompt-injected model could call routes that aren't tools, skipping the tool
allowlist and `confirm: true`. The target route's own auth still ran. Path
arguments of `.` or `..` are now refused with an error the model sees.

**Affects you if** you use `@meghjs/ai`. Nothing to change: upgrade.
