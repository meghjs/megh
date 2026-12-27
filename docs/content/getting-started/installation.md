---
title: Installation
description: Creating a Megh project with the CLI, or setting one up by hand.
---

# Installation

Megh requires **Node.js 22 or newer**.

## Using the CLI

If you already installed @meghjs/cli globally then run the following command:

```sh
megh new myapi
```

else you can install using npx:

::: code-group
```sh [npm]
npx @meghjs/cli new myapi
```
```sh [pnpm]
pnpm dlx @meghjs/cli new myapi
```
```sh [yarn]
yarn dlx @meghjs/cli new myapi
```
:::

The CLI asks which package manager and module system (ESM or CommonJS) to use
and which features to include — OpenAPI docs, CORS and MeghORM — then scaffolds
the project and installs its dependencies. The install can take a minute.

To skip the questions, in a script or CI, pass `--yes`. It uses the defaults
for anything you don't give as an option:

```sh
npx @meghjs/cli new myapi --yes
npx @meghjs/cli new myapi --yes --pm pnpm --features openapi,orm --database postgres
```

See [CLI: New](/cli/basic) for every option.

```sh
cd myapi
npm run start:dev
```

The app starts on `http://localhost:4000`, and with OpenAPI enabled the docs are
served at `/docs`.

### What you get

```
myapi/
├── src/
│   ├── controllers/     # Route controllers, with a .spec.ts next to each
│   ├── services/        # Business logic
│   ├── config/          # App configuration
│   ├── app.ts           # App setup
│   └── serve.ts         # Entry point
├── public/              # Static files
├── .env                 # Settings for this machine; not in git
├── megh-env.d.ts        # Types of the installed plugins; generated
├── AGENTS.md            # Instructions for coding agents
├── CLAUDE.md            # Points Claude Code to AGENTS.md
├── tsconfig.json
├── tsconfig.build.json  # What `megh build` compiles: no tests
├── vitest.config.mts    # Unit tests: src/**/*.spec.ts
├── vitest.e2e.config.mts # Route tests: test/**/*.e2e-spec.ts
└── package.json
```

There is no `test/` folder yet. Create it with your first
[route test](/advanced/testing#route-tests), such as
`test/users.e2e-spec.ts`.

`tsconfig.json` has `strict` on and covers `src/` and `test/`, so your editor
and `npm run typecheck` check the tests too. `strictPropertyInitialization` is
off, because Megh fills in the fields of DTOs and models, not a constructor.

`megh serve` compiles into `.megh/build/` and `megh build` into `dist/`.
Both are generated and ignored by git.

| Script | Description |
|--------|-------------|
| `start:dev` | Start the dev server with hot reload |
| `build` | Compile TypeScript to JavaScript |
| `start` | Start the production server |
| `typecheck` | Check the types of the app and its tests |
| `test` | Run unit tests |
| `test:e2e` | Run the route tests in `test/` |

## Manual setup

Go to your desired project directory and run the following commands:

::: code-group
```sh [Bash]
mkdir myapi && cd myapi &&  mkdir src 
```
```powershell [Powershell]
New-Item -ItemType Directory -Name myapi
Set-Location myapi
New-Item -ItemType Directory -Name src

```
:::

::: code-group
```sh [npm]
npm init -y
npm i @meghjs/core reflect-metadata
npm i --save-dev typescript @types/node
npx tsc --init
```
```sh [pnpm]
pnpm init
pnpm i @meghjs/core reflect-metadata
pnpm i --save-dev typescript @types/node
pnpm tsc --init
```
```sh [yarn]
yarn init -y
yarn add @meghjs/core reflect-metadata
yarn add --dev typescript @types/node
yarn tsc --init
```
:::

[Validation decorators](/core-concept/validation) come from `@meghjs/core`, so
`class-validator` and `class-transformer` are not needed. They are optional
peers: install them only to keep DTOs written with their decorators.

Ensure `experimentalDecorators` and `emitDecoratorMetadata` are enabled in
tsconfig.json — Megh's decorators do not work without them.

```json{3-4}
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

With `strict` on, also set `strictPropertyInitialization` to `false`, or every
DTO field needs a `!`.

Then add a minimal entry point:

```ts [src/app.ts]
import { Megh } from '@meghjs/core';

const app = Megh.createApplication();
app.useSecurityHeaders();

app.mapGet('/', () => 'Welcome to Megh.');

app.run();
```

`useSecurityHeaders()` sends a Content Security Policy, HSTS and other headers
that protect browsers. Apps made with `megh new` call it too. See
[Security](/production/security#add-security-headers).

You can still use the CLI's generators and dev server in a manually created
project by installing it locally:

```sh
npm i -D @meghjs/cli
npx megh serve
```

## Optional dependencies

Install these only for the features you use. Without them the package still
imports, and you get a clear install hint the moment a feature needs one:

| Feature | Package |
|---------|---------|
| CORS (`useCors`) | `@fastify/cors` |
| File uploads (`useMultipart`, `@UploadFile`) | `@fastify/multipart` |
| Static files (`useStaticFiles`) | `@fastify/static` |
| OpenAPI with Swagger UI | `@fastify/swagger`, `@fastify/swagger-ui` |
| OpenAPI with Scalar | `@fastify/swagger`, `@scalar/fastify-api-reference` |
| `@IsUUID`, `@IsUrl`, `@IsEmail(options)` | `validator` |
| Models and migrations (`useMeghORM`) | `@meghjs/orm` + a driver: `pg`, `mysql2`, `better-sqlite3`, or `tedious` + `tarn` |
| TypeORM (alternative to MeghORM) | `@meghjs/data`, `typeorm` + a driver (`pg`, `mysql2`, `sqlite3`, `better-sqlite3`, `mssql`) |
| Knex (alternative to MeghORM) | `@meghjs/data`, `knex` + a driver |
| Websockets | `socket.io`, `fastify-socket.io` |
| Redis [messaging](/advanced/messaging), the Redis cache and rate limit store | `@redis/client` |
| [Queues](/advanced/queue) on Redis | `bullmq`, `@redis/client` |
| RabbitMQ [messaging](/advanced/messaging) and queues | `amqplib` |
| Kafka [messaging](/advanced/messaging#kafka) | `@confluentinc/kafka-javascript` |
| `@react` islands in [views](/advanced/views#react) | `@swc/core` |
| Image transforms | `sharp` |
| Pretty dev logs | `pino-pretty` (dev dependency) |

Before 0.10, BullMQ, the Redis client and the RabbitMQ client came with
`@meghjs/core`. Now they are optional like the rest: install the one your
transport uses.

## Trying the next release

`npm install` gives you the latest release. Before a new release is final,
prereleases of it (versions like `0.11.0-next.0`) are published under the
`next` tag:

```sh
npx @meghjs/cli@next new myapi     # a new project on the next release
npm install @meghjs/core@next @meghjs/cli@next   # move a project to it
```

The [docs for the next release](https://meghjs.github.io/next/) cover the new
APIs, and its upgrade guide lists the breaking changes. A version range such
as `^0.10.0` never installs a prerelease, so `npm update` keeps you on the
latest release until you choose `@next`.

## Module format

Megh apps support both **ESM** (`"type": "module"`) and **CommonJS**. Pick your
preferred format when running `megh new` (or pass `--module esm` / `--module commonjs`).
`@meghjs/core` ships a single runtime build whose named exports work in both
ESM (`import { ... } from '@meghjs/core'`) and CommonJS projects. Only the
documented entry points are exported: deep imports such as
`@meghjs/core/dist/...` are not supported.
