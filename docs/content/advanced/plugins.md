---
title: Plugins
description: Add features to a Megh app with plugins, write your own, inspect routes with RouteDescriptor, load optional peer dependencies, and publish them as packages.
---

# Plugins

A plugin adds a feature to a Megh app: a new `app.use*` method, a service in
the container, lifecycle hooks, health checks, or Fastify hooks that run on
every request. First-party packages such as [`@meghjs/ai`](/ai/tools)
(`app.tools()`, `app.useTools()`, `app.useMcp()`, `app.useAgents()`) and
[`@meghjs/data`](/advanced/database) (`app.useKnex()`, `app.useTypeORM()`) are
plugins, and so is the built-in `@meghjs/orm` (`app.useMeghORM()`).

Write a plugin when the feature has to hook into the app itself. For code your
routes call, a [service](/core-concept/dependency-injection) is enough, and for
code that runs before some routes, [middleware](/core-concept/middleware) is.

| You want to... | Use |
|---|---|
| Share logic between routes | A service |
| Run code before routes of a feature, controller or route | Middleware |
| Add `app.useX()`, run on every request, react to every route, or ship as a package | A plugin |

## Using a plugin

Install it. Megh discovers plugins among the app's dependencies when
`Megh.createApplication()` runs, so there is nothing to register by hand:

```sh
npm install @acme/megh-redis
```

```ts [src/app.ts]
const app = Megh.createApplication();

app.useRedis({ url: process.env.REDIS_URL });
```

`app.getPlugins()` returns the names of the installed and explicitly passed
plugins in registration order. Core's built-in plugins (`@meghjs/orm`) are
registered automatically unless replaced by a plugin of the same name, and are
omitted from `app.getPlugins()`.

To pass plugins yourself or turn off discovery, see
[Registering plugins explicitly](#registering-plugins-explicitly).

## How a plugin works

A plugin is an object with a `name`, optional `dependsOn`, and a synchronous
`register(ctx)` function, created with `definePlugin`:

```ts
import { definePlugin } from '@meghjs/core';

export default definePlugin({
  name: '@acme/hello',
  register(ctx) {
    ctx.extend('useHello', function (name: string) {
      ctx.onReady(() => ctx.logger.info(`Hello, ${name}`));
      return ctx.app;
    });
  },
});
```

`register(ctx)` runs once when `Megh.createApplication()` is called. It **must
be synchronous** — returning a Promise throws a `SystemUseError` — so the
methods it adds exist immediately when `createApplication()` returns. Put async
setup (such as opening network or database connections) in `ctx.onInit()`.

### `PluginContext`

| Member | Type / Behaviour |
| --- | --- |
| `ctx.app` | The `MeghApplication` instance being configured |
| `ctx.container` | Core's DI container (`get`, `set`, `has`, …) |
| `ctx.http` | The underlying Fastify instance, for hooks (`onRequest`, `onRoute`, `onResponse`, …) |
| `ctx.logger` | A Pino child logger tagged with `{ plugin: plugin.name }` |
| `ctx.extend(name, fn)` | Adds `app[name]` (non-writable, non-enumerable). Throws if `fn` is not a function, or if `app` or another plugin already defines `name` |
| `ctx.onInit(hook)` | Same as `app.onInit`: runs during `app.run()`, before listening |
| `ctx.onReady(hook)` | Same as `app.onReady`: runs once the server is listening |
| `ctx.onClose(hook)` | Same as `app.onClose`: runs on shutdown, in reverse registration order |
| `ctx.addHealthCheck(name, check)` | Same as `app.addHealthCheck`: readiness check reported by [`GET /ready`](/advanced/health) |

## How discovery works

Unless `autoloadPlugins: false` is passed to `Megh.createApplication()`, Megh
reads `<cwd>/package.json` and scans both `dependencies` and `devDependencies`
in alphabetical order:

1. For each package name, it locates `node_modules/<name>/package.json` walking
   up parent directories (so hoisted monorepo dependencies work). Uninstalled
   entries — such as `devDependencies` in a production container — are skipped.
2. If that package's `package.json` contains `"megh": { "plugin": "./dist/plugin.js" }`,
   Megh loads that entry file with `require()`. CommonJS entries and, on Node
   22.12 or later, ESM entries work. An entry with top-level `await` can't load
   while the app is being created: Megh throws a `SystemUseError` naming the
   plugin. Import such a plugin yourself and pass it in
   `createApplication({ plugins: [...] })`.
3. The plugin object is read from `mod.default ?? mod.plugin ?? mod` and
   validated (`name` must be a non-empty string and `register` a function).

An explicit plugin in `createApplication({ plugins: [...] })` replaces a
discovered or built-in plugin with the same `name`.

## Example: maintenance mode (in-app plugin)

A plugin doesn't have to be an npm package. This one lives inside your app and
turns every request into a `503` while you run maintenance, except for allowed
paths:

```ts [src/plugins/maintenance.plugin.ts]
import { definePlugin } from '@meghjs/core';

export type MaintenanceOptions = {
  /** Defaults to MAINTENANCE=true in the environment. */
  enabled?: boolean;
  /** Paths that keep working, and everything under them. */
  allow?: string[];
  /** Seconds, sent as Retry-After. */
  retryAfter?: number;
  message?: string;
};

declare module '@meghjs/core' {
  interface MeghApplication {
    /** Answer 503 to every request except `allow`, while maintenance is on. */
    useMaintenance(options?: MaintenanceOptions): this;
  }
}

export const maintenancePlugin = definePlugin({
  name: 'maintenance',
  register(ctx) {
    let settings: Required<MaintenanceOptions> | undefined;

    // Runs before routing, authentication and body parsing.
    ctx.http.addHook('onRequest', async (request, reply) => {
      if (!settings?.enabled) return;
      const path = request.url.split('?')[0];
      if (settings.allow.some((p) => path === p || path.startsWith(`${p}/`))) return;
      return reply
        .code(503)
        .header('Retry-After', settings.retryAfter)
        .send({ code: 503, status: 'Error', message: settings.message });
    });

    ctx.extend('useMaintenance', function (options: MaintenanceOptions = {}) {
      settings = {
        enabled: options.enabled ?? process.env.MAINTENANCE === 'true',
        allow: options.allow ?? ['/health', '/ready'],
        retryAfter: options.retryAfter ?? 300,
        message: options.message ?? "We're down for maintenance. Back soon.",
      };
      if (settings.enabled) ctx.logger.warn('Maintenance mode is on');
      return ctx.app;
    });
  },
});
```

Because the app itself is not a discovered package, pass the plugin to
`createApplication`:

```ts [src/app.ts]
import { Megh } from '@meghjs/core';
import { maintenancePlugin } from './plugins/maintenance.plugin';

const app = Megh.createApplication({ plugins: [maintenancePlugin] });

app.useMaintenance({ allow: ['/health', '/ready', '/admin'] });
```

```sh
MAINTENANCE=true npm start
curl -i localhost:4000/orders   # 503, Retry-After: 300
```

Things to notice:

- The hook is added in `register()`, but stays inert until `useMaintenance()`
  turns it on. Plugins should do nothing until the app opts in.
- The 503 uses Megh's standard error body (`{ code, status, message }`), so
  clients handle it like any other error.
- `declare module '@meghjs/core'` gives `app.useMaintenance()` TypeScript types.
  Return `this` from the declared method so calls chain.

## Example: a publishable package (Redis client)

This plugin connects to Redis on startup, makes the client injectable via a
[`Token`](/core-concept/dependency-injection#tokens), accepts either a plain
options object or an `@AppConfig` class, reports readiness in `/ready`, and
closes the connection on shutdown.

```
megh-redis/
├── src/
│   ├── index.ts     # what apps import: token, types
│   ├── token.ts
│   └── plugin.ts    # entry listed in package.json → megh.plugin
└── package.json
```

```ts [src/token.ts]
import { Token } from '@meghjs/core';
import type { createClient } from 'redis';

export type RedisClient = ReturnType<typeof createClient>;

/** Inject with @Inject(REDIS). */
export const REDIS = new Token<RedisClient>('REDIS');
```

```ts [src/plugin.ts]
import {
  Environment,
  MeghConfig,
  definePlugin,
  loadPackageFromClient,
  type MeghConfigClass,
  type PluginContext,
} from '@meghjs/core';
import type * as RedisPkg from 'redis';
import { REDIS } from './token';

export type RedisOptions = {
  /** Defaults to REDIS_URL, else redis://localhost:6379. */
  url?: string;
};

declare module '@meghjs/core' {
  interface MeghApplication {
    /** Connect to Redis on start, and make the client injectable as REDIS. */
    useRedis(options?: RedisOptions | MeghConfigClass<RedisOptions>): this;
  }
}

function resolveOptions<T>(ctx: PluginContext, options: T | MeghConfigClass<T>): T {
  if (typeof options === 'function' && options.prototype instanceof MeghConfig) {
    const cfg = ctx.container.get<MeghConfig<T>>(options as MeghConfigClass<T>);
    return cfg.config(ctx.container.get(Environment));
  }
  return options as T;
}

export default definePlugin({
  name: '@acme/megh-redis',
  register(ctx) {
    ctx.extend('useRedis', function (options: RedisOptions | MeghConfigClass<RedisOptions> = {}) {
      // Load optional peer dependency from the app's node_modules (throws a clear install hint if missing)
      const { createClient } = loadPackageFromClient<typeof RedisPkg>('redis');
      const resolved = resolveOptions(ctx, options);

      const client = createClient({
        url: resolved.url ?? process.env.REDIS_URL ?? 'redis://localhost:6379',
      });
      client.on('error', (err) => ctx.logger.error({ err }, 'Redis error'));

      // Register in DI now so services can resolve it before app.run()
      ctx.container.set(REDIS, client);

      ctx.onInit(async () => {
        await client.connect();
        ctx.logger.info('Connected to Redis');
      });
      ctx.addHealthCheck('redis', () => client.ping());
      ctx.onClose(() => client.close());
      return ctx.app;
    });
  },
});
```

```ts [src/index.ts]
export { REDIS, type RedisClient } from './token';
export type { RedisOptions } from './plugin';
```

`megh.plugin` in `package.json` tells Megh which compiled file to load:

```json [package.json]
{
  "name": "@acme/megh-redis",
  "version": "1.0.0",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": {
    ".": "./dist/index.js",
    "./plugin": "./dist/plugin.js"
  },
  "megh": { "plugin": "./dist/plugin.js" },
  "peerDependencies": {
    "@meghjs/core": "^0.10.0",
    "redis": "^6.0.0"
  }
}
```

List `@meghjs/core` as a **peer dependency**, not a regular dependency. That
way the plugin shares the app's copy of core and its DI container. With its own
copy of core, tokens registered by the plugin would live in a different
container from the one the app reads.

Using `loadPackageFromClient('redis')` (the same helper `@meghjs/data` uses for
`knex`, `typeorm`, and database drivers) loads optional packages from the host
app's `node_modules` and prints an install hint if the package is missing.

In an app, install the package, call `useRedis()`, and inject the client:

```ts [src/app.ts]
app.useRedis();
```

```ts [src/services/visit-counter.service.ts]
import { AppService, Inject } from '@meghjs/core';
import { REDIS, type RedisClient } from '@acme/megh-redis';

@AppService
export class VisitCounter {
  constructor(@Inject(REDIS) private readonly redis: RedisClient) {}

  hit(page: string) {
    return this.redis.incr(`visits:${page}`);
  }
}
```

`GET /ready` now includes `redis` and returns `503` while Redis is unreachable.

## Inspecting routes with `RouteDescriptor`

Plugins that inspect routes (such as `@meghjs/ai` reading `@Tool()` routes, or
an audit log reading a custom `@Audited()` decorator) attach a Fastify `onRoute`
hook and call `getRouteDescriptor(route)` (stored under
`ROUTE_DESCRIPTOR_CONFIG_KEY`, `'meghRoute'`):

| Property | Type | Description |
| --- | --- | --- |
| `controller` | `Function` | The controller class |
| `handler` | `string` | Name of the handler method on the controller |
| `params` | `{ name: string; type: string }[]` | Path parameters from `:name` segments, in order |
| `query` | `ParameterObject[]` | `@Query()` (and schema-validated `@Param`/`@Header`) OpenAPI parameter objects |
| `body()` | `() => Record<string, any> \| undefined` | Lazy JSON Schema of the `@Body()` DTO, Standard Schema, or `@OpenApi` raw body |
| `authorized` | `boolean` | `true` when the route requires authorization (`@Authorized`, feature auth, or global `default`) |

`getRouteDescriptor(route)` returns `undefined` for inline routes (`mapGet()`
etc.) and non-Megh Fastify routes.

::: tip Deduplicating routes in `onRoute`
Fastify automatically registers a `HEAD` route for every `GET` route, and
versioned routes can register multiple URLs for the same controller method.
If your plugin should process each controller handler once (like `@meghjs/ai`
does), skip `HEAD` and track seen descriptors in a `WeakSet<RouteDescriptor>`:

```ts
const seen = new WeakSet<RouteDescriptor>();

ctx.http.addHook('onRoute', (route) => {
  const descriptor = getRouteDescriptor(route);
  if (!descriptor || seen.has(descriptor)) return;
  const method = (Array.isArray(route.method) ? route.method[0] : route.method).toUpperCase();
  if (method === 'HEAD') return;
  seen.add(descriptor);
  // Inspect descriptor.controller, descriptor.handler, descriptor.body(), ...
});
```
:::

### Example: an audit log for chosen routes

```ts [src/audit.ts]
import 'reflect-metadata';
import { Token } from '@meghjs/core';

export type AuditEntry = {
  action: string;
  userId: string | null;
  status: number;
  requestId: string;
  durationMs: number;
  at: Date;
};

/** Where entries go: a table, a queue, a log service. */
export interface AuditSink {
  write(entry: AuditEntry): Promise<void>;
}

export const AUDIT_SINK = new Token<AuditSink>('AUDIT_SINK');
export const AUDITED = Symbol.for('acme:audited');

/** Record each call of this route as `action`. */
export function Audited(action: string): MethodDecorator {
  return (target, key) => Reflect.defineMetadata(AUDITED, action, target, key);
}
```

```ts [src/plugin.ts]
import { definePlugin, getRouteDescriptor } from '@meghjs/core';
import { AUDITED, AUDIT_SINK, type AuditEntry, type AuditSink } from './audit';

declare module '@meghjs/core' {
  interface MeghApplication {
    /** Record @Audited routes. Without a sink, entries are logged. */
    useAudit(options?: { sink?: AuditSink }): this;
  }
}

export default definePlugin({
  name: '@acme/megh-audit',
  register(ctx) {
    // "POST /orders/:id/refund" → "order.refund"
    const actions = new Map<string, string>();

    ctx.http.addHook('onRoute', (route) => {
      const descriptor = getRouteDescriptor(route);
      if (!descriptor) return;
      const action = Reflect.getMetadata(
        AUDITED,
        descriptor.controller.prototype,
        descriptor.handler,
      );
      if (!action) return;
      for (const method of [route.method].flat()) {
        if (method === 'HEAD') continue;
        actions.set(`${method} ${route.url}`, action);
      }
    });

    // Runs after the response is sent, so it never delays the client.
    ctx.http.addHook('onResponse', async (request, reply) => {
      const action = actions.get(`${request.method} ${request.routeOptions.url}`);
      if (!action || !ctx.container.has(AUDIT_SINK)) return;
      const user = (request as { user?: { id?: string } }).user;
      const entry: AuditEntry = {
        action,
        userId: user?.id ?? null,
        status: reply.statusCode,
        requestId: request.id,
        durationMs: Math.round(reply.elapsedTime),
        at: new Date(),
      };
      try {
        await ctx.container.get(AUDIT_SINK).write(entry);
      } catch (err) {
        ctx.logger.error({ err, action }, 'Could not write the audit entry');
      }
    });

    ctx.extend('useAudit', function (options: { sink?: AuditSink } = {}) {
      ctx.container.set(
        AUDIT_SINK,
        options.sink ?? {
          async write(entry) {
            ctx.logger.info({ audit: entry }, entry.action);
          },
        },
      );
      return ctx.app;
    });
  },
});
```

```ts [src/controllers/orders.controller.ts]
import { Controller, Post, Param, Authorized } from '@meghjs/core';
import { Audited } from '@acme/megh-audit';

@Controller('/orders')
export class OrdersController {
  constructor(private readonly orders: OrderService) {}

  @Post('/:id/refund')
  @Authorized()
  @Audited('order.refund')
  refund(@Param('id') id: string) {
    return this.orders.refund(id);
  }
}
```

```ts [src/app.ts]
import { AuditLog } from './models/audit-log.model';

app.useAudit({
  sink: { write: (entry) => AuditLog.create(entry).then(() => undefined) },
});
```

`request.user` is the user from [`useAuthentication()`](/core-concept/authentication),
so the entry records who attempted the refund even when authorization denied it
(`status: 403`).

## Plugin dependencies (`dependsOn`)

If a plugin requires another plugin to register first, list its name in
`dependsOn`. Megh topologically sorts plugins before running `register()`, and
`createApplication()` throws if a dependency is missing or if there is a
dependency cycle (`A -> B -> A`):

```ts
definePlugin({
  name: '@acme/megh-rate-counter',
  dependsOn: ['@acme/megh-redis'],
  register(ctx) {
    // @acme/megh-redis has already registered, so app.useRedis exists.
  },
});
```

## Testing a plugin

Pass the plugin explicitly, turn off discovery so unrelated installed plugins
stay out, send requests with [`MeghTest.from`](/advanced/testing), and close
the app after tests:

```ts [tests/maintenance.test.ts]
import { afterAll, describe, expect, it } from 'vitest';
import { Megh, MeghTest } from '@meghjs/core';
import { maintenancePlugin } from '../src/plugins/maintenance.plugin';
import { OrdersController } from '../src/controllers/orders.controller';

describe('maintenancePlugin', () => {
  const app = Megh.createApplication({
    plugins: [maintenancePlugin],
    autoloadPlugins: false,
  });
  app.useMaintenance({ enabled: true });
  app.useControllers([OrdersController]);

  const http = MeghTest.from(app);
  afterAll(() => http.close());

  it('answers 503 during maintenance, except /health', async () => {
    expect((await http.get('/orders')).statusCode).toBe(503);
    expect((await http.get('/health')).statusCode).not.toBe(503);
  });
});
```

## Registering plugins explicitly

Discovery reads `<cwd>/package.json`, which a single-file bundle doesn't have
at runtime. Pass plugins directly in that case, for in-app plugins, and in
tests:

```ts
import { Megh } from '@meghjs/core';
import redis from '@acme/megh-redis/plugin';
import { maintenancePlugin } from './plugins/maintenance.plugin';

const app = Megh.createApplication({
  plugins: [redis, maintenancePlugin],
  autoloadPlugins: false, // optional: skip package.json discovery
});
```

- Listing two plugins with the same `name` in `plugins: [...]` throws.
- An explicit plugin overrides a discovered or built-in plugin with the same
  `name`.

## Guidelines

- **Name it after its npm package**, such as `@acme/megh-redis`. Names must be
  unique across an app's plugins.
- **Keep `register` synchronous and quiet.** Add methods and hooks there, and
  wait for `app.use*()` before doing work. Connect in `onInit`, never at import
  time.
- **Close what you open** in `onClose`, so tests and graceful shutdown exit
  cleanly.
- **Don't fail requests for background plugin errors** (such as a failed audit
  write); log them with `ctx.logger`.
- **Use Megh's error shape**, `{ code, status: 'Error', message }`.
- **Type your methods** with `declare module '@meghjs/core'`, and return `this`.
- **Declare `@meghjs/core` as a peer dependency** matching the Megh versions
  you support, such as `^0.10.0`.
