---
title: Upcoming changes
description: "Changes on main since 0.8.0 that will ship in the next release: megh serve compiles into .megh/build instead of dist/."
---

# Upcoming changes

Changes that will ship in the next release are listed here as they land.
Each item says how to tell whether it affects you.

Upgrading from 0.7? See [Upgrading to 0.8](/getting-started/upgrading-0.8).

## `megh serve` compiles into `.megh/build`

`megh serve` used to compile `src/` into the tsconfig `outDir` (`dist/`),
the same folder `megh build` writes. Serving after a build replaced the
production output with the dev build, and a build while the dev server ran
deleted the folder it ran from. Now `megh serve` compiles into
`.megh/build/`, a folder Megh owns, recreates on every start and you can
delete at any time. `dist/` only holds what `megh build` produced.
`megh build` and `megh start` don't change.

`megh migrate` and `megh route:list` also compile into `.megh/` now
(`.megh/migrate/`, `.megh/route-list/`) instead of `node_modules/.cache/megh`,
so everything Megh generates is in one folder.

**Affects you if** your project is in git (`.megh/` must not be committed),
or something you run during development expects `megh serve` to have filled
`dist/`.

- Add `.megh/` to `.gitignore`, and to `.dockerignore` if you have one.
  `megh upgrade` adds it to `.gitignore` for you; `megh new` already does.
- `"megh": { "entry": "dist/serve.js" }` keeps working: under `megh serve` it
  runs `.megh/build/serve.js`.
- Auto-registered controllers (`useControllers({ auto: true })`) and
  scheduled tasks (`useScheduler()`) are loaded from `.megh/build/` under
  `megh serve`, which passes the folder to the app as `MEGH_BUILD_DIR`, and
  from `dist/` under `megh start`.
- If you start the compiled app some other way during development and rely
  on `dist/` holding the dev build, run `megh build` first, or point
  `MEGH_BUILD_DIR` at the folder you compiled into.
