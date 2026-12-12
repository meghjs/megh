# Megh samples

Small, complete apps built with Megh. Each one is a normal Megh project,
scaffolded with `megh new`, with its own `package.json`, tests and README.

| Sample | Shows |
|---|---|
| [`todo-api`](./todo-api) | Controllers, services, DTO validation (body and query string), pagination, OpenAPI docs, unit and e2e tests. No database. |
| [`inertia-vue`](./inertia-vue) | An Inertia.js single-page app with Vue: `Results.Inertia()` pages, shared props, client-side navigation, form validation errors through the session, flash messages, partial reloads and asset versioning. |
| [`inertia-angular`](./inertia-angular) | The `inertia-vue` app with Angular 22 pages in the Megh UI kit style, compiled by the Analog Vite plugin, and an Angular Inertia adapter (`createInertiaApp`, signal inputs, `inertiaLink`, `useForm`). Its README lists what works and the known issues. |
| [`vite`](./vite) | Plain Vite without views or Inertia: a controller sends the page with `Vite.tags()` and `Results.Html()`, a strict Content Security Policy that still allows the Vite dev server, a JSON API called with `fetch()`. |
| [`admin-dashboard`](./admin-dashboard) | Server-rendered views (Bulma, light and dark), sessions, sign-up and login, roles and permissions with `@Authorized` and gates, managing users, roles and permissions, forms with validation errors and method override. Megh ORM on SQLite. |
| [`social-login`](./social-login) | Sign in with GitHub in a server-rendered app: `@meghjs/oauth`, sessions (`regenerate()` on sign-in, `intended()` to return to the page wanted, flash messages for a cancelled sign-in), linking accounts by verified email, views in the Megh UI kit. End-to-end tests against a fake GitHub. No database. |
| [`blog-orm`](./blog-orm) | The Megh ORM on SQLite: migrations, models generated from them with `megh make:model`, relations, eager loading, `whereHas`, `withCount`, scopes, offset and cursor pagination, aggregates, soft deletes, transactions, seeding. |
| [`shop-events`](./shop-events) | An app that runs as several processes, in Docker Compose with Redis and Postgres: distributed events, a listener shared by the replicas and a `broadcast` one that runs on each, queues and a worker process (`megh worker:run`), an `@Interval` that runs once across replicas. Megh views in the Megh UI kit show what ran where. |

## Running a sample

```bash
cd samples/todo-api
npm install
npm run start:dev      # http://localhost:4000, API docs at /docs
npm test && npm run test:e2e
```

Build the packages once first (`npm install && npm run build` in the repo
root): the samples depend on this repo's `@meghjs/core` and `@meghjs/cli`
through `file:` links, so they always run against the current source.

## Using a sample outside this repo

Copy the folder, then in its `package.json` replace the `file:` versions of
`@meghjs/core` and `@meghjs/cli` with a published version (e.g. `^0.6.0`).
In `blog-orm`, also drop the `baseUrl` / `paths` entries from
`tsconfig.json`; they only work around the linked package.
