---
title: Upcoming changes
description: "Changes on main since 0.10.4 that will ship in the next release."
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

## Fixed

- `app.mapGet('/', (req) => ...)` and the other inline routes type `req` and
  `res`. An untyped `req` was `never`.
- A middleware's `invoke()` may return the request without being `async`.
- `MeghTest` warns when a request gets options it doesn't know, such as a body
  passed without `payload`.
