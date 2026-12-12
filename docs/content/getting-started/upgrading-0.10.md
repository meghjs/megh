---
title: Upgrading to 0.10
description: "What changes in Megh 0.10.0: the ORM moves to its own package, @meghjs/orm; the Redis, RabbitMQ and BullMQ clients become optional installs; fail-closed authorize(), middleware after authentication, @Public() precedence; Kafka transport, ESM apps, multi-handler authentication."
---

# Upgrading to 0.10

The `@meghjs` packages share one version number. Upgrade them together:

```sh
npm i @meghjs/core@~0.10.0
npm i @meghjs/orm@~0.10.0    # if you use the ORM: new in 0.10
npm i -D @meghjs/cli@~0.10.0
npm i @meghjs/ai@~0.10.0     # if you use @meghjs/ai
```

0.10.0 has breaking changes. Read this page before upgrading, or let
`megh upgrade` make most of them for you.

Upgrading from 0.8? See [Upgrading to 0.9](/getting-started/upgrading-0.9)
first.

::: tip Upgrade with one command
Commit your work, then run:

```sh
npx @meghjs/cli@latest upgrade
```

[`megh upgrade`](/cli/basic#upgrade) moves your ORM imports from
`@meghjs/core` to `@meghjs/orm` and installs it
([below](#the-orm-is-its-own-package)), and tells you which messaging client
to install if your app uses Redis or RabbitMQ
([below](#messaging-drivers-are-optional)). Add `--dry-run` to see the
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
   npm i @meghjs/orm@~0.10.0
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
