---
title: Features
description: Split a large app into features, each with its own controllers, route prefix, middleware, tasks and hooks, and test each one on its own.
---

# Features

A small app registers its controllers in `app.ts`. Once there are dozens of
them, that file turns into a long list that nobody owns. Routes in the same
area of the app repeat the same prefix and middleware, and a feature's tasks,
workers and health checks end up registered far away from its controllers.

A **feature** is one slice of the app, such as `users` or `billing`. It is
declared in its own file, and `app.ts` only lists the features.

```sh
npx megh make:feature billing
npx megh make:controller invoice --feature billing
```

The CLI writes the feature, adds it to `src/app.ts` and adds new controllers,
tasks and workers to the feature file. See
[Generators](/cli/generators#feature).

```ts [src/features/billing/billing.feature.ts]
import { Megh } from '@meghjs/core';
import { RequireAuth } from '../../middlewares/require-auth';
import { InvoicesController } from './invoices.controller';
import { PaymentsController } from './payments.controller';
import { InvoiceReminderTask } from './invoice-reminder.task';

const billingFeature = Megh.createFeature('billing');

billingFeature
  .usePrefix('/billing')
  .useAuthorization({ roles: ['billing'] })
  .useMiddlewares([TenantMiddleware])
  .useControllers([InvoicesController, PaymentsController])
  .useScheduler([InvoiceReminderTask])
  .addHealthCheck('stripe', () => stripe.ping());

export default billingFeature;
```

```ts [app.ts]
import { Megh } from '@meghjs/core';
import billingFeature from './features/billing/billing.feature';
import usersFeature from './features/users/users.feature';

const app = Megh.createApplication();
app.setGlobalPrefix('/api');
app.useFeatures([usersFeature, billingFeature]);

export default app;
```

`@Controller('/invoices')` in the billing feature is served at
`/api/billing/invoices`.

## Finding features automatically

`useFeatures({ auto: true })` imports every file under `src/features` and adds
each feature it exports. Pass `path` to scan a different folder:

```ts
app.useFeatures({ auto: true });
app.useFeatures({ auto: true, path: 'src/modules' });
```

A feature can also find its own controllers. `path` defaults to
`src/features/<name>`, the folder `make:feature` writes:

```ts
billingFeature.useControllers({ auto: true }); // src/features/billing
billingFeature.useControllers({ auto: true, path: 'src/modules/billing' });
```

## What a feature applies

| Method | Applies to |
| --- | --- |
| `usePrefix(prefix)` | the feature's routes, after the global prefix |
| `useAuthentication(schemes)` | named authentication handler(s) for the feature's routes |
| `useAuthorization(options?)` | protects every route in the feature unless overridden by `@Public()` |
| `useMiddlewares([...], options?)` | the feature's routes only (runs after auth by default; `{ beforeAuth: true }` to run before) |
| `useInterceptors([...])` | the feature's routes only, around the handler |
| `useVersion(version)` | the feature's routes, unless `@Version()` sets one |
| `useExceptionFilters(...)` | the feature's routes only |
| `useControllers([...])` / `({ auto, path? })` | the feature's controllers |
| `useScheduler([...])` | scheduled tasks, started with the app's scheduler |
| `useWorkers([...])` | queue workers |
| `addHealthCheck(name, check)` | `GET /ready`, reported as `billing.stripe` |
| `onInit` / `onReady` / `onClose` | run with the app's hooks |

The order for a route in a feature:

- **Path:** global prefix → version (URI versioning) → feature prefix →
  controller path → route path.
- **Middleware:** global → feature → controller (`@UseMiddlewares`) → route.
- **[Interceptors](/core-concept/interceptors):** global → feature → controller → route,
  and back in reverse.
- **Exception filters:** route → controller → feature → global.

## Rules

- **A controller belongs to one feature.** If you list it in two features, or
  in a feature and in `app.useControllers([...])`, the app fails at startup
  with an error that names both places. The app's
  `useControllers({ auto: true })` scan skips controllers that a feature
  already owns, so you can keep both scans.
- **Feature names are unique.** The name is used in error messages and health
  check names.
- **Configure a feature before you add it.** After `useFeatures()`, calling
  `usePrefix()` or any other `use*` method on the feature throws.
- **`useVersion()` needs `app.useVersioning()`.** A feature that sets a
  version in an app without versioning fails at startup instead of serving
  unversioned routes.
- **The DI container is shared.** A feature groups registrations; it doesn't
  hide its services. A service that billing uses can also be injected in users.

## Testing a feature on its own

`MeghTest.createTestApplication` takes `features`, so each feature can be
started without the rest of the app. Use `setup` to configure what the feature
expects from the app around it, such as a global prefix, authentication or
versioning:

```ts [src/features/billing/billing.feature.test.ts]
import { MeghTest } from '@meghjs/core';
import billingFeature from './billing.feature';

const http = MeghTest.createTestApplication({
  features: [billingFeature],
  setup: (app) => app.setGlobalPrefix('/api'),
});

it('lists invoices', async () => {
  const res = await http.get('/api/billing/invoices');
  expect(res.statusCode).toBe(200);
});

afterAll(() => http.close());
```
