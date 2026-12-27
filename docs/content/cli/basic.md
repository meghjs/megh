---
title: CLI
description: "The megh command: create, run, monitor and build apps, run dedicated workers, generate code and manage the database."
---

# CLI

Install the CLI globally, or run it with `npx`:

```sh
npm i -g @meghjs/cli
```

## Command Overview

| Command | Aliases | Description |
|---------|---------|-------------|
| `new <name>` | | Create a new application (`.` for the current directory) |
| `add <feature> [framework]` | | Add `views`, `vite` or `inertia` (`vue`, `react`, `svelte`) to an existing project |
| `serve` | | Start the dev server: SWC watch compile into `.megh/build/`, `tsc --noEmit --watch`, and Vite HMR |
| `build` | | Compile with `tsc` (`tsconfig.build.json`, else `tsconfig.json`) and copy non-TS assets |
| `start` | | Run the compiled app in production (`NODE_ENV=production`, `--enable-source-maps`) |
| `worker:run [workers...]` | `work` | Run queue workers in their own process, without the HTTP server |
| `monit` | | Open a live dashboard for a running app: metrics, traces, logs, routes, services and health |
| `doctor` | | Check Node.js, `@meghjs/core`, `reflect-metadata` and decorator settings, and update `megh-env.d.ts` |
| `upgrade [version]` | | Move the project to a new Megh version: bump packages, run codemods, list manual steps |
| `self-update` | | Update the globally installed `megh` CLI |
| `make:feature <name>` | `m:feat` | Create a feature in `src/features/<name>/` and register it in `src/app.ts` |
| `make:model <name>` | `m:m` | Create a model: MeghORM model (the default with `@meghjs/orm`), plain class (`--plain`), or TypeORM entity (`--typeorm`) |
| `model:sync <name>` | | Sync a model's columns with its migrations, keeping relations and methods |
| `make:resource <name>` | `m:r`, `m:res` | Create a REST resource for a model: DTOs, CRUD service, controller and specs |
| `make:controller <name>` | `m:c` | Create a controller in `src/controllers/` (or `--feature`) |
| `make:service <name>` | `m:s` | Create a service in `src/services/` (or `--feature`) |
| `make:config <name>` | `m:cnf`, `m:cfg` | Create an `@AppConfig` class in `src/config/` |
| `make:middleware <name>` | `m:mlwr`, `m:mdlr` | Create a middleware in `src/middlewares/` |
| `make:mail <name>` | `m:mail` | Create a `Mailable` in `src/mail/` |
| `make:notification <name>` | `m:n` | Create a notification in `src/notifications/` |
| `make:gate <name>` | `m:g` | Create a gate in `src/gates/` |
| `make:policy <name>` | `m:pol` | Create the view, create, update and delete gates of a model in `src/policies/` |
| `make:event <name>` | `m:ev` | Create an event in `src/events/` |
| `make:listener <name>` | `m:lsn` | Create an event listener in `src/listeners/` (`--event` to type it) |
| `make:queue <name>` | `m:q` | Create a queue with a job handler in `src/queues/` |
| `make:worker <name>` | `m:w` | Create a worker for a queue in `src/workers/` |
| `make:task <name>` | `m:task`, `make:scheduler` | Create a scheduled task in `src/tasks/` (`--cron`, `--interval`) |
| `make:agent <name>` | `m:agent` | Create an `@Agent` in `src/agents/` (`--provider`, `--model`, `--tags`, `--queue`) |
| `make:dto <name>` | `m:dto` | Create a DTO in `src/dtos/` |
| `make:class <name>` | `m:cls` | Create a plain class in `src/classes/` |
| `make:view <name>` | `m:v` | Create a Megh Template `.megh.html` view (or `-c` component) in `views/` |
| `make:page <name>` | `m:p` | Create an Inertia page (Vue, React or Svelte) in `frontend/pages/` |
| `make:test <name>` | `m:t`, `m:test` | Create a unit test (`<name>.spec.ts`) for an existing file |
| `make:migration <name>` | `m:mig` | Create a database migration in `src/database/migrations/` |
| `messaging:table` | | Create the migration for messaging tables (outbox, scheduler locks, dedupe) |
| `make:seeder <name>` | `m:sd` | Create a database seeder in `src/database/seeders/` |
| `make:factory <model>` | `m:f` | Create a model factory with Faker values in `src/database/factories/` |
| `migrate` | | Run pending migrations (`--seed`, `--force`, `--compiled`) |
| `migrate:status` | | Show which migrations have run (`--json`, `--compiled`) |
| `migrate:rollback` | | Undo the last migration (`--step <n>`, `--compiled`) |
| `migrate:reset` | | Undo every migration (`--compiled`) |
| `migrate:refresh` | | Undo every migration, then run them all again (`--seed`, `--force`, `--compiled`) |
| `db:seed` | | Run seeders (`-s`/`--seeder <name>`, `--force`, `--compiled`) |
| `messaging:failed [action] [id]` | | List dead letters (`list`), or `retry` / `discard` them (`--all`, `--limit`, `--json`) |
| `scaffold:domain [domain]` | `sc:domain` | Create the tables and models (or resources) of a business domain |
| `scaffold:auth` | `sc:auth` | Add sign-up and sign-in with JWTs and/or API keys, optionally with roles and permissions |
| `scaffold:rbac` | `sc:rbac` | Add roles and permissions to an app's users |
| `template:list [domain]` | `templates` | List the model templates by domain (`--json`) |
| `route:list` | `routes` | List the app's routes (`--json`, `--static`) |
| `event:list` | `events` | List the app's events and the listeners of each (`--json`) |
| `listener:list` | `listeners` | List the event listeners and the event each handles (`--json`) |
| `queue:list` | `queues` | List the queues and their job handlers (`--json`) |
| `worker:list` | `workers` | List the queue workers (`--json`) |
| `task:list` | `tasks` | List the scheduled tasks (`@Cron`, `@Interval`, `@Timeout`) (`--json`) |
| `feature:list` | `features` | List the [features](/core-concept/features) (`--json`) |
| `agent:list` | `agents` | List the [agents](/ai/agents) (`@meghjs/ai`) (`--json`) |
| `agents:init` | | Write `AGENTS.md` (and a `CLAUDE.md` importing it) for coding agents (`-f`) |
| `hash:make [value]` | | Hash a value or verify against a hash (`--verify`) |

Every `make:*` command that writes files accepts `-f` / `--force` to overwrite
existing files and `-y` / `--yes` to apply changes without interactive diff
confirmation. Generators that write tests also accept `--notest` (or
`--no-test`), and `--rest` is the same as `--resource`. A short flag means the
same thing in every command: `-m` is `--model`, `-t` is `--table` and `-p` is
`--port`.

## Pages

| Page | Commands |
|---|---|
| [Generators](/cli/generators) | `make:feature`, `make:resource`, `make:controller`, `make:service`, `make:model`, `model:sync`, `make:middleware`, `make:config`, `make:mail`, `make:view`, `make:page`, `make:event`, `make:listener`, `make:queue`, `make:worker`, `make:task`, `make:agent`, `make:dto`, `make:class`, `make:test` |
| [Database Commands](/cli/database) | `make:migration`, `messaging:table`, `migrate*`, `make:seeder`, `db:seed`, `make:factory` |
| [Messaging](/advanced/messaging#retries-and-dead-letters) | `messaging:failed` |
| [Monitoring](/advanced/monitoring) | `monit` |
| [Scaffold](/cli/scaffold/) | `--template`, `--fields`, `scaffold:domain`, `scaffold:auth`, `scaffold:rbac`, `template:list` |

## Version and info

```sh
npx megh -v       # CLI version, e.g. 0.10.3 (also --version)
npx megh --info   # logo, CLI, Node.js and OS versions, and the project's Megh packages (also -i)
```

The logo appears only with `--info`; `-v`, `--help` and the other commands
print without it. `--info` also shows the installed `@meghjs/core`,
`@meghjs/data` and TypeScript versions when run inside an app.

## Application (`megh new`) {#application}

<span id="application-megh-new"></span>

```sh
npx @meghjs/cli new myapi
npx @meghjs/cli new .          # scaffold into the current directory
```

Interactively, you are first asked for the app type: **Web API**, **MVC +
views**, **MVC + Inertia + Vue**, **MVC + Inertia + React**, **MVC + Inertia +
Svelte**, or **Minimal** (the same as `--mvc`, `--inertia <framework>` and
`--minimal`; no flag means Web API). Then you are prompted for a package manager (`npm`, `yarn`, `pnpm`),
a module system (`commonjs` or `esm`), and optional features. With `orm` you
also pick a database (`postgres`, `mysql`, `sqlite`, `mssql`), and with `ai` an
LLM provider for agents (`anthropic`, `openai`, or `none`).

| Feature | What it sets up |
| --- | --- |
| `openapi` | OpenAPI spec and Swagger UI at `/docs` in development (on by default) |
| `cors` | `app.useCors()` |
| `orm` | MeghORM: `app.useMeghORM()`, the database driver, `DATABASE_URL` in `.env`, migrations and seeders folders |
| `ai` | [`@meghjs/ai`](/ai/tools): the API home route becomes an example `@Tool()`, plus the provider's SDK and its API key line in `.env` |
| `mcp` | `app.useMcp()`: an [MCP server](/ai/tools#serve-the-tools-over-mcp) at `/mcp` serving `@Tool({ tags: ['public'] })` routes, and `@modelcontextprotocol/sdk`. Turns on `ai` |
| `assistant` | The [Megh MCP server](/ai/mcp) for coding assistants: `@meghjs/mcp` as a dev dependency, `.mcp.json` (Claude Code, Cursor) and `.vscode/mcp.json` |

Before it writes anything, `megh new` shows a summary of your choices: the app
type (for example "MVC + Inertia + React"), module system, package manager, which
features are on (OpenAPI, CORS, MeghORM and its database, AI and its provider,
the MCP server, the coding assistant setup), and whether it runs
`git init` and the install. Then choose:

- **Yes, create it**: write the files, then run `git init` and the install.
- **Go back and change my choices**: ask every question again, with your
  earlier answers (or the flags you passed) as the defaults.
- **Cancel**: stop. Nothing is created.

`--yes`, or running outside a terminal (CI, a script), skips the questions and
the summary.

| Option | Description |
| --- | --- |
| `--minimal` | Minimal app: a single inline route, no controllers, services or tests |
| `--mvc` | Server-rendered Megh Template views in `views/`, with HTML form method override |
| `--inertia [framework]` | Inertia.js app (`vue` default, `react`, or `svelte`) in `frontend/pages/`, built by Vite |
| `-y, --yes` | Skip prompts and the confirmation, and use defaults (`npm`, `commonjs`, `openapi`; `sqlite` when `orm` is selected) |
| `--pm <manager>` | Package manager: `npm`, `yarn`, `pnpm` |
| `--module <format>` | Module system: `commonjs` (default, alias `cjs`) or `esm` |
| `--features <list>` | Comma-separated features: `openapi`, `cors`, `orm`, `ai`, `mcp`, `assistant` |
| `--database <name>` | Enable MeghORM (`orm`) with `postgres`, `mysql`, `sqlite`, or `mssql` |
| `--ai-provider <name>` | Enable `ai` with `anthropic` (default), `openai`, or `none` (no LLM SDK) |
| `-f, --force` | Scaffold into a non-empty directory, overwriting generated files |
| `--skip-install` | Skip dependency installation (or set `MEGH_SKIP_INSTALL=1`) |
| `--skip-git` | Skip `git init` (or set `MEGH_SKIP_GIT=1`) |

Examples:

```sh
# Non-interactive API with PostgreSQL + MeghORM (CommonJS default)
npx @meghjs/cli new myapi --yes --database postgres

# ESM project ("type": "module")
npx @meghjs/cli new myapi --yes --module esm

# Server-rendered MVC app (Megh Template)
npx @meghjs/cli new myapp --mvc

# API whose @Tool routes are served to AI clients over MCP, with the
# Megh MCP server set up for your coding assistant
npx @meghjs/cli new myapi --yes --features openapi,mcp,assistant --ai-provider anthropic

# Full-stack Inertia.js app (Vue default, or react / svelte)
npx @meghjs/cli new myapp --inertia
npx @meghjs/cli new myapp --inertia react
```

- `--mvc` adds `app.useViews()` and `app.useMethodOverride()`,
  `views/layouts/app.megh.html`, `views/pages/home.megh.html`, and a
  `HomeController`. Cannot be combined with `--minimal`.
- `--inertia` adds `useViews()`, `useVite()`, `useSession()` (with a random
  `SESSION_SECRET` in `.env`), `useInertia()`, `views/app.megh.html`,
  `frontend/app.ts` (`app.tsx` for React), `frontend/pages/Home.*`,
  `frontend/css/app.css`, `frontend/tsconfig.json`, and `vite.config.mts`.
  Cannot be combined with `--minimal` or `--mvc`.
- Every new project also gets `AGENTS.md` and `CLAUDE.md` (`@AGENTS.md`) for
  coding agents (regenerate anytime with `npx megh agents:init [-f]`).

## Add to a project (`megh add`) {#add-to-a-project}

<span id="add-to-a-project-megh-add"></span>

Start plain and add frontend layers later without moving existing code:

```sh
npx megh add views                         # server-rendered Megh Template .megh.html in views/
npx megh add vite                          # browser code in frontend/, built by Vite
npx megh add inertia [vue|react|svelte]    # Inertia pages in frontend/pages/ (adds vite)
```

| Command | Adds |
| --- | --- |
| `add views` | `views/layouts/app.megh.html`, `useViews()` and `useMethodOverride()` |
| `add vite` | `frontend/` (`app.ts`, `css/`, `tsconfig.json`), `vite.config.mts`, `useVite()`, `vite` and `@fastify/static`, `public/build/` in `.gitignore` |
| `add inertia` | Vite if missing, framework packages & Vite plugin, `frontend/app.ts` (`app.tsx`), `frontend/pages/Home.*`, `views/app.megh.html`, `useViews()`, `useSession()` + `SESSION_SECRET`, `useInertia()` |

| Option | Effect |
| --- | --- |
| `-f, --force` | Replace Megh-generated files even if edited (shows diff first) |
| `-y, --yes` | Apply edits to existing files without prompting |
| `--dry-run` | Show the diff without keeping changes |

## Development Server (`megh serve`)

```sh
npx megh serve
```

Compiles `src/` with SWC into `.megh/build/`, runs `tsc --noEmit --watch`
alongside the server, and restarts on changes. Entry comes from `megh.entry` in
`package.json`, falling back to `main`.

`.megh/` is owned by Megh and should stay in `.gitignore`. `dist/` only holds
production output from `megh build`, so `megh build` and `megh serve` never
clobber each other (`megh serve` passes `MEGH_BUILD_DIR=.megh/build` to the
running app).

When a `vite.config.*` file is present, `serve` also starts Vite's dev server
(prefixed `[VITE]`) with hot module replacement.

| Option | Default | Effect |
| --- | --- | --- |
| `--entry <file>` | `megh.entry` / `main` | Override the entry file |
| `--no-type-check` | type-check on | Disable `tsc --noEmit --watch` alongside the server |
| `--debounce <ms>` | `200` | Wait this many ms before reloading after file changes |
| `--no-vite` | Vite on | Don't start Vite automatically |
| `--no-hmr` | HMR on | Run `vite build --watch` instead of Vite's dev server |

## Build and Start (`megh build`, `megh start`)

```sh
npx megh build
npx megh start
```

- **`megh build`** deletes `outDir` (usually `dist/`), compiles using
  `tsconfig.build.json` (falling back to `tsconfig.json`), and copies non-TS
  assets from `rootDir` into `outDir`. Pass `--project <file>` to use a
  specific tsconfig.
- **`megh start`** runs the compiled entry with Node's `--enable-source-maps`
  and sets `NODE_ENV=production` unless already set. Forwards `SIGINT` and
  `SIGTERM` for graceful shutdown. Pass `--entry <file>` to override the entry.

## Running Queue Workers (`megh worker:run`)

Run queue workers in a dedicated process without starting the HTTP server,
scheduled tasks, or `@Listener` classes:

```sh
npx megh worker:run                       # all workers registered via app.useWorkers([...])
npx megh worker:run EmailWorker           # filter by worker class name
npx megh worker:run email reports         # filter by queue name
npx megh build && npx megh worker:run --build
```

Alias: `megh work`. Runs env validation, features, and `onInit` hooks (DB,
config), starts the selected workers, and runs `onClose` hooks on
`SIGINT`/`SIGTERM`.

| Option | Default | Effect |
| --- | --- | --- |
| `[workers...]` | all | Worker class names or queue names to run |
| `--build` | off | Run compiled output from `megh build` (`NODE_ENV=production` unless set) instead of compiling `src/` |
| `--app <module>` | `app` | Module exporting the app, relative to `src/` |

See [Queue → Running workers on their own](/advanced/queue#running-workers-on-their-own).

## Live Dashboard (`megh monit`)

Open the live monitoring UI for an app that calls `app.useMonitor()`:

```sh
npx megh monit --open
MEGH_MONITOR_TOKEN=... npx megh monit --url https://api.example.com
```

| Option | Default | Effect |
| --- | --- | --- |
| `--url <url>` | `MEGH_MONITOR_URL`, else `http://localhost:$PORT` (4000) | Running app's base URL |
| `-p, --port <port>` | `4545` | Port for the local dashboard server |
| `--host <host>` | `127.0.0.1` | Interface the dashboard listens on |
| `--token <token>` | `MEGH_MONITOR_TOKEN` | Monitor token for remote apps |
| `--path <path>` | `/_megh/monitor` | App's monitor endpoint path |
| `-o, --open` | off | Open the dashboard in your default browser |

See [Monitoring](/advanced/monitoring).

## Doctor (`megh doctor`)

```sh
npx megh doctor
```

Verifies Node.js (`>= 22`), project `package.json`, `@meghjs/core` (and
major/minor version alignment with `@meghjs/cli`), `reflect-metadata`, and
`tsconfig.json` (`experimentalDecorators` and `emitDecoratorMetadata`). Exits
with code `1` if any check fails. If `megh-env.d.ts` doesn't match the plugins
in `package.json`, it is rewritten. Also checks npm at most once a day for newer
Megh releases (`MEGH_NO_UPDATE_CHECK=1` disables this).

## Listing what the app declares

Each `*:list` command inspects your decorators by compiling `src/` with SWC
into `.megh/` and loading only the matching files in a child process (so
`src/app.ts` never executes). Every command accepts `--json`.

```sh
npx megh route:list
npx megh event:list
npx megh feature:list --json
```

| Command | Alias | Reads | Shows |
| --- | --- | --- | --- |
| `route:list` | `routes` | `*.controller.ts` | method, path, auth (`authorized`, `public`, `default`), handler, `@Tool` (`--static` scans source without loading) |
| `event:list` | `events` | `*.event.ts`, `*.listener.ts` | event, `@DistributedEvent` wire type, listeners |
| `listener:list` | `listeners` | `*.listener.ts` | listener, event, registration (`@Listener` / `EventRegistry`), consumer group / broadcast |
| `queue:list` | `queues` | `*.queue.ts` | queue name, class, `@JobHandler` jobs, worker & concurrency, transport |
| `worker:list` | `workers` | `*.worker.ts` | worker, queue, concurrency, transport |
| `task:list` | `tasks` | `*.task.ts` | `@Cron`, `@Interval`, `@Timeout` methods, schedule, timezone, flags |
| `feature:list` | `features` | `*.feature.ts` | feature, prefix, version, controllers, tasks, workers |
| `agent:list` | `agents` | `*.agent.ts` | agent name, class, model, queue |

`route:list` shows the full path: the [feature](/cli/generators#feature)
prefix, the global prefix and the version prefix are included when `src/app.ts`
sets them with literal values. A route versioned another way (by header, for
example) has its version in the `VERSION` column. Two handlers for the same
method, path and version are reported as a conflict.

## Upgrade (`megh upgrade`) {#upgrade}

<span id="upgrade-megh-upgrade"></span>

```sh
npx megh upgrade                 # to the latest release
npx megh upgrade 0.10.0          # to a specific version
npx megh upgrade --tag next      # to the latest prerelease
npx megh upgrade --dry-run       # preview diffs and install commands without writing
```

1. Refuses to run with uncommitted git changes (override with `--force`).
2. Resolves target version (argument, else npm `latest` or `--tag next`).
3. Runs all codemods between the current and target versions in order.
4. Updates installed `@meghjs/*` packages using your package manager (`npm`,
   `pnpm`, `yarn`, or `bun`), and adds the ones a release introduced that your
   code needs, such as `@meghjs/orm` in 0.10.
5. Shows file diffs and lists any remaining manual steps (marked with
   `// TODO(megh-upgrade):`).

| Option | Description |
| --- | --- |
| `[version]` | Target version, e.g. `0.10.0` or `0.11.0-next.1` |
| `--tag <tag>` | npm dist-tag: `latest` (default) or `next` |
| `--dry-run` | Preview changes and install commands without modifying files |
| `-f, --force` | Run even with uncommitted changes or outside git |
| `--from <version>` | Treat project as starting from this version (to re-run codemods) |
| `-y, --yes` | Skip confirmation prompt |

## Self-update (`megh self-update`)

```sh
megh self-update
megh self-update --tag next
```

Updates a globally installed `megh` using the package manager that installed it
(`npm`, `pnpm`, `yarn`, or `bun`).

## Hashing a value (`megh hash:make`) {#hashing-a-value}

<span id="hashing-a-value-megh-make-hash"></span>

```sh
megh hash:make < password.txt
printf %s "$ADMIN_PASSWORD" | megh hash:make -
megh hash:make --verify '$argon2id$v=19$m=19456,t=2,p=1$...' < password.txt
```

Uses the project's `@meghjs/core` `Hash` driver (read from
`src/config/hashing.config.ts` or `app.useHashing({ ... })`, else `scrypt`).
Pipe stdin instead of passing secrets as arguments so values stay out of shell
history. One trailing newline is trimmed from stdin.

| Option | Effect |
| --- | --- |
| `--scrypt`, `--bcrypt`, `--argon2` | Override the hashing driver |
| `--rounds <n>` | `bcrypt` cost (4–31) or `argon2` iterations |
| `--verify <hash>` | Verify instead of hashing: prints `match` (exit 0) or `no match` (exit 1) |

## `package.json` configuration (`"megh"`)

You can customize CLI paths and entry points in your project's `package.json`:

```json [package.json]
{
  "megh": {
    "entry": "dist/serve.js",
    "migrations": "src/database/migrations",
    "seeders": "src/database/seeders",
    "factories": "src/database/factories",
    "database": {
      "dialect": "postgres"
    }
  }
}
```
