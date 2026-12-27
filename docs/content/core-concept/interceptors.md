---
title: Interceptors
description: Run code around a route handler to time it, change its result, catch its errors or wrap it in a transaction.
---

# Interceptors

An interceptor runs around a route handler. It can do something before and
after the handler, change what the handler returned, catch its errors, or
answer without running it. [Middleware](/core-concept/middleware) only runs
before the handler.

## Writing an interceptor

Extend `MeghInterceptor`, mark the class `@AppInterceptor`, and implement
`intercept(req, next)`. `next()` runs the handler and resolves to its result.
What `intercept` returns is sent:

```ts [src/interceptors/timing.interceptor.ts]
import { AppInterceptor, inject, HttpRequest, LoggerService, MeghInterceptor } from '@meghjs/core';

@AppInterceptor
export class TimingInterceptor extends MeghInterceptor {
  private readonly logger = inject(LoggerService);

  async intercept(req: HttpRequest, next: () => Promise<unknown>) {
    const start = performance.now();
    const result = await next();
    this.logger.info('handled', { url: req.url, ms: performance.now() - start });
    return result; // without this, the response is empty
  }
}
```

The class is created once through
[dependency injection](/core-concept/dependency-injection) and serves every
request, so don't keep request data on `this`.

## Applying interceptors

| Scope | How |
| --- | --- |
| Every controller and inline route | `app.useInterceptors([TimingInterceptor])` |
| A [feature](/core-concept/features) | `feature.useInterceptors([TimingInterceptor])` |
| A controller or a route | `@UseInterceptors(TimingInterceptor)` |
| An inline route | `app.mapGet(...).useInterceptors([TimingInterceptor])` |

```ts
@UseInterceptors(TimingInterceptor)
@Controller('/reports')
export class ReportController {
  @UseInterceptors(TransactionInterceptor)
  @Post()
  create(@Body() body: CreateReportDto) {
    return this.reports.create(body);
  }
}
```

Pass a class, or an instance to give it settings:
`@UseInterceptors(new SlowRouteInterceptor(500))`.

## Order

Interceptors run after [middleware, authorization and
validation](/core-concept/middleware#pipeline-order), so a refused request
never reaches them. They nest, with the app's on the outside:

```
app → feature → controller → route → handler
app ← feature ← controller ← route ←
```

In one `@UseInterceptors(A, B)`, `A` is outside `B`. If you stack the
decorator, the lowest one is the outermost, as with `@UseMiddlewares`.

[`@Returns`](/core-concept/validation#returns) filters the response after every
interceptor, so an interceptor can't send a field the DTO doesn't declare.

## Examples

### Run a handler in a transaction

An error from the handler passes through `next()`, so the transaction rolls
back:

```ts
import { AppInterceptor, HttpRequest, MeghInterceptor } from '@meghjs/core';
import { Model } from '@meghjs/orm';

@AppInterceptor
export class TransactionInterceptor extends MeghInterceptor {
  async intercept(_req: HttpRequest, next: () => Promise<unknown>) {
    return Model.transaction(() => next());
  }
}
```

Only a thrown error rolls back. A returned `Results.Error()` commits.

### Change the result

```ts
async intercept(_req: HttpRequest, next: () => Promise<unknown>) {
  const data = await next();
  return { data, servedAt: new Date() };
}
```

The result is what the handler returned, before it becomes JSON: a model, a
`Results.Ok()` object, or a stream (the stream itself, not its content).

### Answer without the handler

Return without calling `next()`:

```ts
async intercept(_req: HttpRequest, next: () => Promise<unknown>) {
  if (this.maintenance.isOn()) {
    return Results.Error(503, 'Down for maintenance');
  }
  return next();
}
```

::: warning Caching
If you store results, put the user in the key when the response depends on who
asks. With only the URL as the key, one user gets another user's data.
:::

### Catch an error

```ts
async intercept(_req: HttpRequest, next: () => Promise<unknown>) {
  try {
    return await next();
  } catch (error) {
    if (error instanceof SearchOfflineError) return { items: [] };
    throw error; // on to the exception filters
  }
}
```

To turn errors into responses for the whole app, use an
[exception filter](/core-concept/error-handling). It also sees errors from
middleware, authorization and validation.

## Rules

- **Call `next()` once.** A second call is an error, because the handler would
  run twice.
- **Return a result.** Forgetting `return` sends an empty response.

## Interceptor or middleware?

| You want to | Use |
| --- | --- |
| Reject a request, or prepare it (tenant, locale) | Middleware |
| Decide who may call a route | [`@Authorized`](/core-concept/authorization) |
| Do something after the handler, or change its result | Interceptor |
| Wrap the handler (timing, transaction, cache) | Interceptor |
| Turn errors into responses | [Exception filter](/core-concept/error-handling) |
| Choose the fields a response has | [`@Returns`](/core-concept/validation#returns) |
