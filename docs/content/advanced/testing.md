---
title: Testing
description: Unit testing controllers and services, and sending requests to your routes with MeghTest.
---

# Testing

`MeghTest` helps with two kinds of test:

- **Unit tests**: build a controller or service with its dependencies, and call
  its methods.
- **Route tests**: send requests to your app without opening a port.

The examples use [Vitest](https://vitest.dev), which `megh new` sets up.

## Setup

Megh's constructor injection needs decorator metadata, which Vitest's default
transform (esbuild) doesn't emit. Use SWC instead:

```sh
npm i -D vitest unplugin-swc @swc/core
```

```ts [vitest.config.mts]
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
  },
});
```

`megh new` generates this file, plus `vitest.e2e.config.mts` for
`test/**/*.e2e-spec.ts`.

::: tip Generated tests
`megh make:service`, `make:controller`, `make:resource` and the other
generators write a `.spec.ts` next to the file they create, and
`megh make:test <name>` writes one for a file you already have. See
[CLI: Tests](/cli/generators#tests).
:::

## Unit tests

`MeghTest.getController` and `MeghTest.getProvider` resolve a class through
[dependency injection](/core-concept/dependency-injection), with its
dependencies built for you:

```ts [src/controllers/home.controller.spec.ts]
import { beforeAll, describe, expect, it } from 'vitest';
import { MeghTest } from '@meghjs/core';
import { HomeController } from './home.controller';

describe('HomeController', () => {
  let controller: HomeController;

  beforeAll(() => {
    controller = MeghTest.getController(HomeController);
  });

  it('returns a greeting', () => {
    expect(controller.sayHello()).toEqual({ message: 'Hello World!' });
  });
});
```

### Replacing dependencies

Pass stand-ins as the second argument, in constructor parameter order:

```ts [src/services/user.service.spec.ts]
import { afterEach, expect, it, vi } from 'vitest';
import { MeghTest } from '@meghjs/core';
import { UserService } from './user.service';

// constructor(private users: UserRepository, private mailer: MailerService)
const users = { create: vi.fn(async (data) => ({ id: 1, ...data })) };
const mailer = { send: vi.fn() };

afterEach(() => MeghTest.clean());

it('sends a welcome mail', async () => {
  const service = MeghTest.getProvider(UserService, [users, mailer]);

  await service.register('a@example.com');

  expect(mailer.send).toHaveBeenCalledWith('a@example.com', 'Welcome!');
});
```

How this works matters:

- Every call builds a **new** instance. The stand-ins are used for that
  instance only; nothing is registered in the shared container, so other
  classes and other tests never see them.
- Parameters you don't pass are resolved from the container as usual.
- Only constructor parameters are matched. For `inject()` fields, register
  the stand-in with `MeghContainer.set(MailerService, fake)` before resolving
  the class.

`MeghTest.clean()` drops every built instance in the container, so the next
test starts fresh. Values set for tokens and strings are kept. To remove
those too, so a mock registered with `MeghContainer.set(TOKEN, mock)` doesn't
leak into the next test, pass `all: true`:

```ts
afterEach(() => MeghTest.clean({ all: true }));
```

`MeghContainer.reset({ all: true })` does the same. Anything else set on a
token, such as a database client an `onInit` hook registered, is removed as
well, so use it between tests that build their own app. See
[Testing in Dependency Injection](/core-concept/dependency-injection#testing).

::: info Before 0.6.5
Stand-ins were registered in the shared container, and a class that was
already built was returned as-is, ignoring them.
:::

## Route tests

`MeghTest.from(app)` wraps an app so you can send requests to it. Requests go
through Fastify's `inject()`, so no port is opened:

```ts [test/users.e2e-spec.ts]
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MeghTest, TestApplication } from '@meghjs/core';
import app from '../src/app';

describe('Users API', () => {
  let http: TestApplication;

  beforeAll(async () => {
    http = MeghTest.from(app);
  });

  afterAll(() => http.close());

  it('lists users', async () => {
    const res = await http.get('/users');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toBeInstanceOf(Array);
  });

  it('rejects an invalid body', async () => {
    const res = await http.post('/users', { payload: { email: 'nope' } });

    expect(res.statusCode).toBe(400);
  });
});
```

This uses the app exported from `src/app.ts`, so middleware, authentication,
exception filters and other `use*` settings apply. Keep `app.run()` in
`src/serve.ts`, as `megh new` does, so importing the app doesn't start it.

`TestApplication` has `get`, `post`, `put`, `patch`, `delete` and `options`.
Each takes a URL and Fastify's inject options (`payload`, `headers`, `query`,
`cookies`, ...). The response has `statusCode`, `headers`, `body` (a string)
and `json()`.

```ts
await http.get('/me', { headers: { authorization: `Bearer ${token}` } });
await http.get('/users', { query: { page: '2' } });
```

It also has:

| Member | Does |
| --- | --- |
| `http.app` | The app under test |
| `http.ready()` | Resolves once the app has started; rejects with the startup error |
| `http.close()` | Shuts the app down, like `app.close()` |
| `http.getController(Controller, deps?)` | Same as `MeghTest.getController` |

### How the app starts

`MeghTest.from(app)` starts the app the way `app.run()` does, without opening
a port or installing SIGTERM/SIGINT handlers:

1. Environment and config schemas are validated.
2. The OpenAPI document is set up, if you called `useOpenApi()`.
3. `onInit` hooks run (MeghORM connects here).
4. Controllers are mapped, including those found by
   `useControllers({ auto: true })`, then inline routes (`app.mapGet`, ...).
5. Rate limiting, the error handler and Socket.IO are set up, and
   `@Listener` classes start.
6. `onReady` hooks run.

Each request waits for this, and a startup error (a failing `onInit` hook, a
class that isn't an `@Controller`) is thrown by every request and by
`http.ready()`. After `from()`, the app counts as started: `onInit()`,
`onReady()` and `run()` throw, as they do after `run()`.

Scheduled tasks are found and registered but **not started**, so cron jobs
don't fire in the middle of a test. Test a task by calling its method (build
it with `MeghTest.getProvider`), or pass `scheduler: true` to start them;
`close()` stops them:

```ts
const http = MeghTest.from(app, { scheduler: true });
```

Calling `from()` again for the same app is safe: it returns another client for
the same started app, and nothing is mapped twice. Calling it after
`app.run()` sends requests to the running app.

### Error details

Vitest sets `NODE_ENV` to `test`, which Megh treats as production, so a 5xx
response would say only "Internal Server Error". Under `MeghTest`, 5xx
responses include the error's `message`, `error` (its name) and the first
lines of its `stack`, as in development, so a failing test shows why:

```ts
const res = await http.get('/crash');
res.json(); // { code: 500, status: 'Error', message: 'db down', error: 'Error', stack: [...] }
```

Only the error response changes: `app.isDevelopment()` stays `false`. To test
the response production sends, pass `errorDetails: false`:

```ts
const http = MeghTest.from(app, { errorDetails: false });
```

### Just a few controllers

`MeghTest.createTestApplication` builds a fresh app with only the controllers
you list, started like `from()`. It takes the same `errorDetails` and
`scheduler` options:

```ts
const http = MeghTest.createTestApplication({ controllers: [UserController] });
const res = await http.get('/users');

await http.close();
```

Use `MeghTest.from(app)` when you need middleware, a database, or the rest of
your app's setup.

### One feature

Pass `features` to start one [feature](/core-concept/features) with its
prefix, middleware and hooks, and nothing else. `setup` configures the app
before it starts:

```ts
const http = MeghTest.createTestApplication({
  features: [billingFeature],
  setup: (app) => app.setGlobalPrefix('/api'),
});
```

::: info 0.8.0 and earlier
`from()` mapped only the controllers listed in `useControllers([...])`: inline
routes answered 404, and `onInit`/`onReady` hooks, auto-discovered
controllers, OpenAPI and Socket.IO were skipped. Calling `from()` twice
failed, `createTestApplication` gave no way to `close()` the app, and 5xx
details were hidden.
:::

## Teardown

Call `http.close()` (or `app.close()`) after the tests. It closes the Fastify
instance, scheduled tasks, queue workers, listeners, messaging, the cache and
the database connection (through the `onClose` hooks), so the test process can
exit:

```ts
afterAll(() => http.close());
```

## Events, messages and jobs

`Messaging.fake()` records events, messages and queue jobs instead of sending
them. Listeners and workers don't run, and no broker is needed. Assert on what
the code did, then call `Messaging.restore()`:

```ts
import { Messaging } from '@meghjs/core';

afterEach(() => Messaging.restore());

it('places an order', async () => {
  const messaging = Messaging.fake();

  await orders.place(cart);

  messaging.expectDispatched(OrderPlaced, (e) => e.payload.total === 42);
  messaging.expectQueued(EmailQueue, 'receipt');
  messaging.expectNotDispatched(OrderCancelled);
});
```

| Assertion | Passes when |
| --- | --- |
| `expectDispatched(Event, check?)` | An `Event` was dispatched (and passed `check`) |
| `expectDispatched(Event, n)` | An `Event` was dispatched exactly `n` times |
| `expectNotDispatched(Event, check?)` | No `Event` (passing `check`) was dispatched |
| `expectNothingDispatched()` | No event was dispatched |
| `expectPublished(type, check?)` | A message of `type` was sent with `Messaging.publish()` |
| `expectQueued(Queue, jobName?, check?)` | A job was added to `Queue` (a class or a queue name) |
| `expectNothingQueued()` | No job was added to any queue |

`Event` is the event class, or the wire type of a distributed event. A failed
assertion throws a `MessagingAssertionError` that lists what was recorded, so
it works with any test runner.

`dispatched(Event, check?)`, `published(type, check?)` and
`queued(Queue, jobName?, check?)` return the recorded items themselves.
`all()` returns everything, and `clear()` forgets it.

The fake records every dispatch, local events included. To run the listeners
instead, don't fake: on the default `memory` transport, distributed events are
delivered in-process. `@Listener` classes start when `MeghTest.from()` (or
`app.run()`) starts the app, and stop on `close()`. Without an app, start them
with `await startListeners()` (and `await stopListeners()` after).
`await Messaging.whenIdle()` waits until the events are handled.

## Queues in tests

Queues run on the `memory` transport by default, so tests need no Redis.
Jobs run asynchronously in-process and honour `delay`. To run each job inside
`add()` instead, ignoring `delay`, use `sync`:

```ts
import { setQueueTransport } from '@meghjs/core';

setQueueTransport('memory', { sync: true });
```

The transport is picked when a queue is created. If `src/app.ts` calls
`useWorker([...])`, its queues are created as soon as the app is imported, so
call `setQueueTransport()` before importing it. If your `.env` sets
`MEGH_QUEUE_TRANSPORT` or `MEGH_MESSAGING_TRANSPORT`, override it for tests:

```ts [vitest.e2e.config.mts]
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    include: ['test/**/*.e2e-spec.ts'],
    env: { MEGH_QUEUE_TRANSPORT: 'memory', MEGH_MESSAGING_TRANSPORT: 'memory' },
  },
});
```

Without `sync`, wait for jobs to finish and reset between tests:

```ts
import { resetMemoryQueues, waitForMemoryQueues } from '@meghjs/core';

afterEach(() => resetMemoryQueues());

it('sends a welcome mail on signup', async () => {
  await http.post('/signup', { payload: { email: 'a@example.com' } });
  await waitForMemoryQueues();

  expect(mailer.sent).toHaveLength(1);
});
```

## Environment

`MeghTest` doesn't change `NODE_ENV`. Vitest sets it to `test`, which Megh
treats as production: `app.isDevelopment()` is false, so development-only
features stay off. 5xx responses still carry their details under `MeghTest`;
see [Error details](#error-details).

`.env` is loaded in tests the same way as in the app. See
[Configuration](/core-concept/configuration).
