---
title: Upcoming changes
description: "Changes on main since 0.9.0 that will ship in the next release."
---

# Upcoming changes

Changes on `main` since 0.9.0 that will ship in the next release.

Upgrading from 0.8? See [Upgrading to 0.9](/getting-started/upgrading-0.9).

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
