---
title: Upcoming changes
description: "Changes on main since 0.9.0 that will ship in the next release."
---

# Upcoming changes

Changes on `main` since 0.9.0 that will ship in the next release.

Upgrading from 0.8? See [Upgrading to 0.9](/getting-started/upgrading-0.9).

These changes ship in 0.10, together with the new `@meghjs/orm` package and
the optional messaging clients. [Upgrading to 0.10](/getting-started/upgrading-0.10)
covers all of them.

## Breaking changes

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
