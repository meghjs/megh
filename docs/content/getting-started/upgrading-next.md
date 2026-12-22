---
title: Upcoming changes
description: "Changes on main since 0.10.1 that will ship in the next release."
---

# Upcoming changes

These changes are on `main` and will ship in the next release.

## May need a change in your app

- **Validation errors for `@Param`, `@Query` and `@Header`** have the same
  shape as body errors: `errors: [{ path, location, constraints }]`. A missing
  field reports one message instead of one per rule. Errors that only have a
  message no longer repeat it in `data`.
- **Numbers in the URL** must be plain decimals. `0x10`, `1e3` and an empty
  value used to be converted and now get a 400.
- **`Megh.createApplication()`** returns a new application on every call. Code
  that called it again to get the same app should import the app instead.
- **An unset `NODE_ENV` counts as production** in every check, as documented.
  `useMonitor()` without a token, Redis or RabbitMQ without TLS, and a leftover
  Vite `hot` file are now treated the same with `node dist/serve.js` as with
  `megh start`. Set `NODE_ENV=development` to run a build locally.
- **`megh make:model`** writes a Megh ORM model when the project has
  `@meghjs/orm`. Pass `--plain` for a plain class.

## New

- ORM: `whereContains()`, `whereStartsWith()` and `sortBy()` take user input
  safely. See [Queries](/advanced/orm/queries).
- CLI: `make:notification`, `make:gate` and `make:policy`.
- CLI: `make:model --fields` adds the relations of its foreign keys.
- CLI: `make:test` takes a path, `make:test src/shop/catalog.service.ts`.
- CLI: `route:list` shows feature, global and version prefixes, and reports
  conflicts.
- CLI: `megh-env.d.ts` follows the plugins in `package.json`. Run
  `npx megh doctor` to update it.
- CLI: migration names use UTC. A new one still sorts after your existing
  migrations.
- Mail: `Mailer.fake()` no longer needs a sender to be configured.

## New projects

`megh new` uses Vitest 5, needs Node.js 22.12 or later, puts `@meghjs/cli` in
`devDependencies`, and starts with `node --enable-source-maps dist/serve.js`.
Existing projects don't change. To do the same in yours, see
[Starting](/production/deployment#starting).

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).
