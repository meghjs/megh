---
title: Logging
description: Structured logging with LoggerService.
---

# Logging

`LoggerService` wraps [pino](https://getpino.io). Inject it anywhere:

```ts [services/orders.service.ts]
import { AppService, LoggerService } from '@meghjs/core';

@AppService
export class OrdersService {
  constructor(private readonly logger: LoggerService) {}

  place(order: Order) {
    this.logger.info('order placed', { orderId: order.id });
  }

  fail(error: Error) {
    this.logger.error('order failed', error); // logged as { err }
  }
}
```

## Output format

| `NODE_ENV` | Output |
|------------|--------|
| `development`, with `pino-pretty` installed | Pretty, colored lines |
| anything else, including unset | One JSON object per line |

Install `pino-pretty` as a dev dependency for readable local logs:

```sh
npm i -D pino-pretty
```

Megh's own logs (events, queues, workers, scheduler) go through the same
logger, so they share its format and level.

## Configuring

All `LoggerService` instances share one pino root. Configure it once at
startup:

```ts
import { LoggerService } from '@meghjs/core';

LoggerService.configure({ level: 'debug' });     // also: pretty, destination, redact

const log = LoggerService.child({ module: 'billing' });
log.info('invoice sent');
```

## Secrets

Fields that usually hold secrets are written as `[Redacted]`, however deep they
are in the object:

```ts
this.logger.info('signed in', { email, password, session: { accessToken } });
// {"email":"ana@example.com","password":"[Redacted]","session":{"accessToken":"[Redacted]"}}
```

- **Redacted names:** `authorization`, `proxy-authorization`, `cookie`,
  `cookies`, `set-cookie`, and names ending in `password`, `passwd`,
  `passphrase`, `token`, `secret`, `apiKey` or `privateKey`. Password hashes and
  confirmations count too. Case, `-` and `_` don't matter, so `X-Api-Key` and
  `newPassword` match.
- **Where:** nested objects, arrays, class instances, `child()` fields, and the
  fields other libraries add to errors, such as the request headers on an Axios
  error.
- **Kept as they are:** `true`, `false`, `null` and empty strings, so
  `hasPassword: true` stays readable.

Add your own names, or turn redaction off:

```ts
LoggerService.configure({ redact: ['nationalId', 'iban'] }); // on top of Megh's
LoggerService.configure({ redact: false });                  // writes secrets
```

::: warning
Redaction goes by field name. It can't find a secret inside text, so don't put
one in a log message or an error message:

```ts
throw new Error(`Login failed for ${email} with ${password}`); // ends up in the log
```
:::

## Request IDs

Every request gets an ID. Megh reuses the incoming `x-request-id` header
when it is short and log-safe (letters, digits, `_ . : -`, at most 128
characters), so an ID set by a proxy or the calling service carries
through; otherwise it generates a UUID. The ID is sent back in the
`x-request-id` response header.

Log lines written while a request is handled get a `reqId` field, from
`LoggerService` and from Megh's own logs alike:

```json
{"level":30,"reqId":"7f9c…","msg":"charging card"}
```

Read the ID anywhere in the request's call chain with `getRequestId()`,
for example to pass it to another service:

```ts
import { getRequestId } from '@meghjs/core';

await fetch(url, { headers: { 'x-request-id': getRequestId() ?? '' } });
```

Change the header or the generator, or turn request IDs off, when you
create the app:

```ts
Megh.createApplication({
  requestId: { header: 'x-correlation-id', generate: () => nanoid() },
});
Megh.createApplication({ requestId: false });
```

`server.genReqId` in the Fastify options overrides Megh's generator.

## Fastify request logs

Megh does not pass this logger to Fastify. To route Fastify's request logs
through the same pino instance, use `LoggerService.getPino()`:

```ts
Megh.createApplication({ server: { loggerInstance: LoggerService.getPino() } });
```

They record the path without the query string, because links such as
`/reset-password?token=…` carry secrets there. The same goes for Fastify's own
logger (`server: { logger: true }`). To log something else, write your own
serializer:

```ts
Megh.createApplication({
  server: { logger: { serializers: { req: (req) => ({ url: req.url }) } } },
});
```
