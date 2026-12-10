---
title: Upgrading to 0.9
description: "What changes in Megh 0.9.0: schema-based validation (Zod, Valibot, ArkType), features, helpers, broadcast listeners, megh worker:run and the list commands, traces in megh monit; megh serve compiles into .megh/build, internal exports removed from @meghjs/core, renamed exports, nested make:* names inside the type folder, and queue workers that start with the app."
---

# Upgrading to 0.9

The `@meghjs` packages share one version number. Upgrade them together:

```sh
npm i @meghjs/core@~0.9.0
npm i -D @meghjs/cli@~0.9.0
npm i @meghjs/ai@~0.9.0   # if you use @meghjs/ai
```

0.9.0 has breaking changes. Read this page before upgrading, or let
`megh upgrade` make most of them for you.

Upgrading from 0.7? See [Upgrading to 0.8](/getting-started/upgrading-0.8)
first.

::: tip Upgrade with one command
Commit your work, then run:

```sh
npx @meghjs/cli@latest upgrade
```

[`megh upgrade`](/cli/basic#upgrade) renames the exports listed under
[Renamed exports](#renamed-exports), leaves a `TODO(megh-upgrade)` comment
on every import of a [removed export](#internal-exports-are-removed), and adds
`.megh/` to `.gitignore` ([below](#megh-serve-compiles-into-megh-build)). Add
`--dry-run` to see the changes first.
:::

Each item below says how to tell whether it affects you.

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

## Renamed exports

Some `@meghjs/core` exports had a typo, duplicated another export, or were
named inconsistently. The old names are removed.

| Before | After |
| --- | --- |
| `ValidateOptons` | `ValidateOptions` |
| `IsArrayNotEmpty` | `ArrayNotEmpty` (see [below](#isarraynotempty-is-now-arraynotempty)) |
| `Utility` | `Injectable` |
| `Helper` | `Injectable` |
| `GetSchema` | `generateSwaggerSchema` |
| `DispatchOption` (events, `EventDispatcher.dispatch`) | `EventDispatchOptions` |
| `DispatchOptions` (Socket.IO, `SocketEventDispatcher`, `@DispatchNow`) | `SocketDispatchOptions` |

**Affects you if** your code imports any name in the left column. Rename the
import and its uses:

```ts
// Before
import { Utility, GetSchema, type DispatchOption } from '@meghjs/core';

@Utility()
export class Slugger {}

// After
import { Injectable, generateSwaggerSchema, type EventDispatchOptions } from '@meghjs/core';

@Injectable()
export class Slugger {}
```

`OpenApiResponse` and `OpenApiProperty` are unchanged; they were exported
twice, and now once.

### `IsArrayNotEmpty` is now `ArrayNotEmpty`

`@IsArrayNotEmpty()` was the same check as `@ArrayNotEmpty()` with its own
constraint key and message. With `@ArrayNotEmpty()`, a failed check reports
the key `arrayNotEmpty` and the message `items should not be empty`, instead
of `isArrayWithAtLeastOneElement` and `items must contain at least one item.`

**Affects you if** a client or test reads that key or message. Pass
`{ message }` to keep your own text.

## Internal exports are removed

`@meghjs/core` exported about 60 names that Megh uses internally. They are no
longer exported, so 1.0 doesn't promise them:

- **Metadata keys**: `ROUTE_META_KEY`, `CONTROLLER_META_KEY`,
  `PARAM_META_KEY`, `QUERY_META_KEY`, `REQUEST_BODY_META_KEY`,
  `REQUEST_BODY_FILE_KEY`, `REQUEST_BODY_FILES_KEY`, `REQUEST_USER_META_KEY`,
  `REQUEST_HEADER_META_KEY`, `REQUEST_SESSION_META_KEY`,
  `DATASOURCE_META_KEY`, `AUTHORIZATION_META_KEY`, `PUBLIC_META_KEY`,
  `API_CONTROLLER_METADATA_KEY`, `REQUEST_METADATA_KEY`,
  `HTTP_CODE_META_KEY`, `REDIRECT_META_KEY`, `RESPONSE_HEADERS_META_KEY`,
  `CATCH_META_KEY`, `FILTERS_META_KEY`.
- **Registries**: `registerController`, `getRegisteredControllers`,
  `isController`, `registerService`, `getRegisteredServices`,
  `createControllerDecorator`, `getDeclaredFilters`,
  `registerSocketSubscriber`, `getSocketSubscribers`, `isPrivate`,
  `getPrivateChannelResolver`, `EventSubscriberRegistry`.
- **Compiled-validation helpers**: `checkHelpers`, `stringLength`, `isLength`.
- **Router types**: `ParamMetaOptions`, `ParamMetaFilesOptions`,
  `MethodParamMeta`, `IRoute`, `FuncRoute`.
- **Helpers**: `isConstructor`, `formatUrl`, `parsedPath`, `normalizePath`,
  `sleep`, `pick`, `exclude`, `autoCast`, `normalizeQueryDeep`,
  `transformObjectByInstanceToObject`, `jsonToJs`, `jsonToInstance`,
  `getDataType`, `isValidType`, `isValidJsonString`, `isClassValidatorClass`,
  `validateObjectByInstance`, `REQUEST_VALIDATION_OPTIONS`,
  `formatValidationMessage`.

**Affects you if** your code imports one of them. Use the public API instead:
`transformAndValidate` or `validateDto` to validate a value against a DTO,
`@Controller` for controllers, `@UseFilters` for filters. For a small helper
such as `sleep` or `pick`, write your own.

## `MeghTest` starts the app like `run()`

`MeghTest.from(app)` and `MeghTest.createTestApplication()` now start the app
through the same steps as `app.run()`, without listening on a port. Inline
routes (`app.mapGet()` and friends), `onInit`/`onReady` hooks,
`useControllers({ auto: true })`, OpenAPI and Socket.IO all work in tests.
See [Testing](/advanced/testing).

**Affects you if** your tests rely on what was skipped before:

- A 5xx response under `MeghTest` now includes `message`, `error` and `stack`,
  as in development. Pass `MeghTest.from(app, { errorDetails: false })` to
  test the production response.
- Scheduled tasks are registered but don't fire unless you pass
  `{ scheduler: true }`.
- After `MeghTest.from(app)`, the app counts as started: calling `onInit()`,
  `onReady()` or `run()` on it throws, as it does after `run()`.

## Nested names go inside the type folder

`megh make:service admin/report` writes `src/services/admin/report.service.ts`
again, as before 0.6.3, instead of `src/admin/services/report.service.ts`.
`--root` replaces the type folder, so `make:model admin/user --root domain`
writes `src/domain/admin/user.model.ts`. To keep one area of the app in its
own folder, use a [feature](/core-concept/features) and `--feature <name>`.
Feature files are flat: `make:service invoice --feature billing` writes
`src/features/billing/invoice.service.ts`.

**Affects you if** you generate files with a nested name. Files you already
have don't move, and `make:resource`, `make:factory` and `sync:model` still
find a model in `src/<folder>/models/`.

## Queue workers start with the app

`app.useWorker([...])` used to start each worker as soon as it was called,
while `src/app.ts` was being imported and before the `onInit` hooks connected
the database. Now it registers them, and they start when the app starts
(`run()`, `MeghTest`, or the new `megh worker:run`), after the `onInit`
hooks. A worker registered after the app started starts at once.

**Affects you if** something expects a worker to be running right after
`useWorker()`, before the app starts, such as a script that imports
`src/app.ts` without calling `run()`. Call `app.runWorkers()` there instead,
or `.start()` on the worker.

## Added

- Schema-based validation: `@Body()`, `@Query()`, `@Param()` and `@Header()`
  take a [Standard Schema](https://standardschema.dev) (Zod, Valibot,
  ArkType) instead of a DTO class, for the whole value or one key:
  `@Body(CreateUser)`, `@Param('id', z.coerce.number())`. Class-based DTOs
  stay the default. `validateEnv()` and `@AppConfig({ schema })` accept a
  schema too. See [Validation (Schema-based)](/core-concept/schema-validation).
- Features: one slice of the app (such as `billing`) with its own
  controllers, route prefix, middleware, tasks and hooks, declared with
  `Megh.createFeature()` and registered with `app.useFeatures()`.
  `megh make:feature` and `--feature` on the `make:*` commands write them.
  See [Features](/core-concept/features).
- `StringHelper`, `NumberHelper`, `DateHelper` and `PathHelper`. See
  [Helpers](/core-concept/helpers).
- `@Listener(Event, { broadcast: true })`: every replica handles each
  distributed event, in a group of its own, for work such as clearing an
  in-memory cache. See [Broadcast](/advanced/messaging#broadcast).
- `megh worker:run [workers...]` runs queue workers in a process of their
  own, without the HTTP server, after the app's `onInit` hooks.
  `app.runWorkers()` does the same in code. See
  [Running workers on their own](/advanced/queue#running-workers-on-their-own).
- `megh event:list`, `listener:list`, `queue:list`, `worker:list`,
  `task:list`, `feature:list` and `agent:list` print what the app declares,
  like `route:list` does for routes; `--json` for JSON. See
  [Listing what the app declares](/cli/basic#listing-what-the-app-declares).
- `HttpExceptions.notAcceptable()` (406), `HttpExceptions.requestTimeout()`
  (408), `HttpExceptions.badGateway()` (502) and
  `HttpExceptions.gatewayTimeout()` (504), next to the exception classes they
  build.
- `DEFAULT_ALLOWED_UPLOAD_EXTENSIONS`, the extensions uploads accept by
  default, so you can extend the list:

  ```ts
  storage.configure({
    allowedExtensions: [...DEFAULT_ALLOWED_UPLOAD_EXTENSIONS, '.heic'],
  });
  ```
- Traces in `megh monit`: the app keeps a trace of each recent request, with
  its lifecycle steps, ORM queries, logs and error, shown as a waterfall in
  the new Traces tab. `withSpan(name, fn, attributes?)` adds your own spans.
  Turn traces off with `app.useMonitor({ traces: 0 })`. See
  [Monitoring → Traces](/advanced/monitoring#traces).
