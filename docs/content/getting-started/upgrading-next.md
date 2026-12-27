---
title: Upcoming changes
description: "Changes on main since 0.10.3 that will ship in the next release."
---

# Upcoming changes

Nothing here breaks an existing app.

## New

- **`find()` on ORM queries.** `Post.withTrashed().find(id)` and
  `User.with('posts').find(id)` work, with `findOrFail()` next to it. An
  `orWhere()` in the query can't widen the lookup.
- **One style for test fakes.** `Messaging.fake()` has `assert*` methods like
  the other fakes (`expect*` still works), and every fake has `restore()`. See
  [Fakes](/advanced/testing#fakes).
- **`mailer` helper**, for sending mail outside a class, next to `notifier`.

## Fixed

- `app.mapGet('/', (req) => ...)` and the other inline routes type `req` and
  `res`. An untyped `req` was `never`.
- A middleware's `invoke()` may return the request without being `async`.
- `MeghTest` warns when a request gets options it doesn't know, such as a body
  passed without `payload`.
