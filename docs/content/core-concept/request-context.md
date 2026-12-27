---
title: Request Context
description: Per-request values (the user, a tenant, a request ID) readable anywhere in the request, without passing them through every call.
---

# Request Context

`requestContext` is a small store that belongs to one request. Put a value in
it early (who the user is, which tenant they belong to, which language they
want), and any code that runs for that request can read it back: services,
repositories, event listeners, helpers. You don't pass anything through
function arguments.

Each request gets its own store, and it's thrown away when the request ends.
Two requests running at the same time never see each other's values.

## Why you need it

A controller has the request. The code it calls usually doesn't:

```ts
@Controller('/invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get('/')
  list(@MeghRequest() req: HttpRequest) {
    return this.invoices.list(); // which tenant? the service can't see req
  }
}
```

You could add a `tenant` parameter to `list()`, then to the repository it
calls, then to the helper the repository calls. That works for one value in
one place. It gets tiring when every method in the chain has to carry the
same few values just to hand them on.

Services are singletons: one instance serves every request. So you can't
store the tenant in a field on the service either: the next request would
overwrite it. `requestContext` gives each request its own place to keep it.

## Quick start

Three steps: create a key, set the value, read it.

**1. Create a key.** A key names the value and gives it a type:

```ts [context.ts]
import { createContextKey } from '@meghjs/core';

export const TENANT = createContextKey<string>('tenant');
```

**2. Set the value** early in the request, usually in middleware:

```ts [middlewares/tenant.middleware.ts]
import { AppMiddleware, HttpRequest, MeghMiddleware, requestContext } from '@meghjs/core';
import { TENANT } from '../context';

@AppMiddleware
export class TenantMiddleware extends MeghMiddleware {
  invoke(req: HttpRequest) {
    requestContext.set(TENANT, String(req.headers['x-tenant'] ?? 'public'));
    return req;
  }
}
```

```ts [app.ts]
app.useMiddlewares([TenantMiddleware]);
```

**3. Read it** wherever you need it:

```ts [services/invoice.service.ts]
import { AppService, requestContext } from '@meghjs/core';
import { TENANT } from '../context';

@AppService
export class InvoiceService {
  list() {
    const tenant = requestContext.get(TENANT); // string | undefined
    return Invoice.where('tenant', tenant).get();
  }
}
```

The controller stays as it was, and `list()` needs no extra parameter.

## What Megh puts there for you

Some values are in the context without any setup:

| Value | Read it with | Set by |
|---|---|---|
| The logged-in user | `requestContext.getUser<User>()` | `useAuthentication()` |
| The request ID | `getRequestId()` or `requestContext.requestId` | Megh, on every request (see [Logging](/advanced/logging#request-ids)) |
| The session | `currentSession()` | `useSession()` (see [Sessions](/advanced/sessions)) |

Megh reads them too. [Gates](/core-concept/gates) check the user from the
context, `@auth` in views reads it, and every log line written during a
request gets its `reqId`.

## When to use it

Use it for small facts about **the current request** that many layers need:

- the logged-in user, to record who created or changed a row;
- a tenant or organisation ID in a multi-tenant app;
- the user's language or time zone;
- a request or correlation ID to send on to other services;
- a feature flag decided once per request.

Don't use it for:

- **Data a function really works on.** If `createInvoice()` needs an amount,
  pass the amount. Arguments make it clear what a function depends on, and
  they're easier to test.
- **App-wide settings.** Configuration that doesn't change per request
  belongs in [configuration](/core-concept/configuration) or a service.
- **Big objects.** Store an ID, not a whole list of records.

A simple rule: if the value would be the same for every function called
during the request, the context is a good home for it. If it changes from
call to call, pass it as an argument.

## Common recipes

### Who did it

Record the logged-in user on the rows they create, without passing the user
down from the controller:

```ts
@AppService
export class CommentService {
  create(postId: number, body: string) {
    const user = requestContext.getUser<User>();
    return Comment.create({ postId, body, authorId: user?.id });
  }
}
```

### The user's language

```ts
export const LOCALE = createContextKey<string>('locale');

@AppMiddleware
export class LocaleMiddleware extends MeghMiddleware {
  invoke(req: HttpRequest) {
    const header = String(req.headers['accept-language'] ?? '');
    requestContext.set(LOCALE, header.split(',')[0] || 'en');
    return req;
  }
}

// anywhere later
const price = new Intl.NumberFormat(requestContext.get(LOCALE) ?? 'en', {
  style: 'currency',
  currency: 'USD',
}).format(amount);
```

### Calling another service

Send the request ID along, so both services' logs show the same ID:

```ts
import { getRequestId } from '@meghjs/core';

await fetch('https://billing.internal/charge', {
  method: 'POST',
  headers: { 'x-request-id': getRequestId() ?? '' },
  body: JSON.stringify(charge),
});
```

### A value that must be there

`get()` returns `undefined` when nothing was set. When a missing value is a
bug, use `getOrThrow()`. It fails loudly at the line that needed the value,
instead of a query quietly running without a tenant:

```ts
const tenant = requestContext.getOrThrow(TENANT); // string, never undefined
```

## Where to set values

Set a value before the code that reads it runs. The best place depends on
what you need:

| Where | Can read the user? | Good for |
|---|---|---|
| Global middleware (`app.useMiddlewares([...])`) | No, it runs before authentication | Tenant from a header or subdomain, locale |
| Global middleware with `{ afterAuth: true }` | Yes | Values that depend on the user, like the tenant they belong to |
| Feature, controller or route middleware | Yes | Values only some routes need |
| Your authenticator | It's deciding who the user is | Values that come with the user, like their organisation |
| A controller or service | Yes | Values worked out partway through the request |

See [Middleware](/core-concept/middleware) for the full order.

The user is `undefined` for anonymous requests, in global middleware that
runs before authentication, and outside a request.

## What keeps the context

The context follows the request's async chain:

- awaited calls, promises and timers started in the request;
- event listeners, including `dispatch(event, { queue: true })` and delayed
  dispatches on the in-memory queue. Each queued event runs in the context it
  was dispatched in.

It does **not** cross process boundaries. Queue jobs on Redis or RabbitMQ,
and distributed events, are handled in another process, so put
what the job needs (a tenant ID, a user ID) in the job data, and use `run()`
in the worker if the code you call reads the context:

```ts
@AppWorker({ queue: 'invoices' })
export class InvoiceWorker extends MeghWorker<{ tenant: string }> {
  private readonly invoices = inject(InvoiceService);

  process(job: Job<{ tenant: string }>) {
    return requestContext.run(() => this.invoices.generate(), {
      values: [[TENANT, job.data.tenant]],
    });
  }
}
```

Socket.IO handlers aren't requests either. They have their own context (see
[WebSocket](/microservices/websocket)).

## Common mistakes

**Reading it in a constructor or a field.** Services are created once, when
the app starts, outside any request. A value read there is `undefined`, and
it stays that way for every request:

```ts
@AppService
export class InvoiceService {
  private tenant = requestContext.get(TENANT); // ✗ read once at startup: undefined

  list() {
    const tenant = requestContext.get(TENANT); // ✓ read per request
  }
}
```

**Keeping it in a field.** The reverse mistake: copying a context value into
`this.something` during a request. The service is shared, so the next
request sees the previous request's value. Read from the context each time.

**Setting a value outside a request.** `set()` throws when no request is
running, for example in a script, a test or a cron job. Wrap that code in
`requestContext.run()` (see below).

**Expecting it in another process.** A Redis or RabbitMQ worker doesn't have
the request's context. Send what it needs in the job data.

## Tests and scripts

Code that reads the context works outside a request too: `get` returns
`undefined`. To give it values, wrap the call in `run()`:

```ts
const invoices = await requestContext.run(() => service.list(), {
  values: [[TENANT, 'acme']],
  user: { id: 1 },
});
```

`run()` starts a new, empty context, so values from one test never leak into
the next.

## API

| | |
|---|---|
| `createContextKey<T>(name)` | A typed key. Two keys with the same name are still different keys, so libraries can't clash. Plain strings work too, typed as you pass them. |
| `get(key)` | The value, or `undefined`. |
| `getOrThrow(key)` | The value; throws when it isn't set or outside a request. |
| `has(key)`, `delete(key)` | Check for or remove a value. |
| `set(key, value)` | Set a value for the rest of this request. Throws outside a request. |
| `user`, `getUser<T>()` | The authenticated user. |
| `requestId` | Same as `getRequestId()`. `undefined` when request IDs are off. |
| `active` | `true` inside a request or `run()`. |
| `run(fn, init?)` | Run `fn` in a fresh context, with optional `{ requestId, user, values }`. |

## How it works

`requestContext` is built on Node's
[`AsyncLocalStorage`](https://nodejs.org/api/async_context.html#class-asynclocalstorage).
When a request arrives, Megh starts a new store and runs the rest of the
request inside it. Node carries that store through every `await`, promise
and timer that the request starts, which is why code far down the call chain
can still find it. You don't need to know this to use it, but it explains
the rules above: the context follows async work started by the request, and
stops at the edge of the process.
