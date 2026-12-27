---
title: Middleware
description: Creating and applying Megh middleware before or after authentication, across global, feature, controller, route and inline scopes.
---

# Middleware

Middleware runs before your route handler to inspect or enrich the request,
attach [request context](/core-concept/request-context), or reject a request
early.

```sh
npx megh make:middleware tenant
```

## Writing middleware

Extend `MeghMiddleware`, mark the class `@AppMiddleware`, and implement
`invoke(req, res?)`. Classes are resolved through
[dependency injection](/core-concept/dependency-injection), so constructor
injection works as usual.

Return `req` (or nothing) to continue; throw an `HttpExceptions` error — or
send a response directly via `res` — to stop the pipeline:

::: code-group
```ts [Post-auth (reads request.user)]
import {
  AppMiddleware,
  HttpExceptions,
  HttpRequest,
  MeghMiddleware,
  createContextKey,
  requestContext,
} from '@meghjs/core';

export const TENANT_ID = createContextKey<string>('tenantId');

@AppMiddleware
export class TenantMiddleware extends MeghMiddleware {
  async invoke(req: HttpRequest) {
    const tenantId = (req.user as { tenantId?: string } | undefined)?.tenantId;
    if (!tenantId) throw HttpExceptions.forbidden('Tenant context required');
    requestContext.set(TENANT_ID, tenantId);
    return req;
  }
}
```

```ts [Pre-auth (early guard)]
import { AppMiddleware, HttpExceptions, HttpRequest, MeghMiddleware } from '@meghjs/core';

const ALLOWED_IPS = new Set(['127.0.0.1', '::1']);

@AppMiddleware
export class IpAllowlistMiddleware extends MeghMiddleware {
  async invoke(req: HttpRequest) {
    if (!ALLOWED_IPS.has(req.ip)) {
      throw HttpExceptions.forbidden('IP address not allowed');
    }
    return req;
  }
}
```
:::

## Applying middleware

Middleware can be attached at four scopes — plus inline routes.

### Global

Runs on every route (health probes registered with `useHealth()` are skipped so
readiness checks keep working):

```ts [src/app.ts]
// Runs BEFORE authentication by default (IP allowlists, maintenance mode, request prep)
app.useMiddlewares([IpAllowlistMiddleware]);

// Runs AFTER authentication (has request.user and requestContext.user)
app.useMiddlewares([TenantMiddleware], { afterAuth: true });
```

### Feature scoped

Runs only on routes owned by a [feature](/core-concept/features). Runs
**after** authentication by default; pass `{ beforeAuth: true }` to run before
authentication:

```ts [src/features/billing/billing.feature.ts]
const billing = Megh.createFeature('billing')
  .usePrefix('/billing')
  .useMiddlewares([TenantMiddleware])
  .useMiddlewares([IpAllowlistMiddleware], { beforeAuth: true })
  .useControllers([InvoicesController]);
```

### Controller scoped

Runs for every route on that controller (after authentication by default):

```ts
import { Controller, Get, UseMiddlewares } from '@meghjs/core';
import { TenantMiddleware } from '../middlewares/tenant.middleware';

@UseMiddlewares(TenantMiddleware)
@Controller('/projects')
export class ProjectsController {
  @Get()
  list() {
    return [];
  }
}
```

### Route scoped

Runs for a single route:

```ts
import { Controller, Get, UseMiddlewares } from '@meghjs/core';
import { IpAllowlistMiddleware } from '../middlewares/ip-allowlist.middleware';
import { AuditMiddleware } from '../middlewares/audit.middleware';

@Controller('/admin')
export class AdminController {
  @UseMiddlewares(IpAllowlistMiddleware, { beforeAuth: true })
  @UseMiddlewares(AuditMiddleware)
  @Get('/export')
  exportData() {}
}
```

You can pass a class (resolved via DI), an instance (for per-route settings),
or an array mixing both:

```ts
@UseMiddlewares([AuditMiddleware, new RateLimitMiddleware(100)])
```

::: info Decorator placement
`@UseMiddlewares` must sit above `@Controller` on a class, and above the route
decorator (`@Get`, `@Post`, …) on a method.
:::

### Inline routes

Inline routes support `.useMiddlewares()` with the same `{ beforeAuth: true }`
option:

```ts
app
  .mapGet('/internal/stats', () => ({ ok: true }))
  .useMiddlewares(IpAllowlistMiddleware, { beforeAuth: true })
  .useMiddlewares(AuditMiddleware);
```

## Pipeline order

Each request flows through these stages in a fixed order:

```
1. Global pre-auth middleware     app.useMiddlewares([...])
2. Scoped pre-auth middleware     feature / class / route { beforeAuth: true }
3. Authentication                 app.useAuthentication(...) → sets request.user
                                  (skipped on @Public({ skipAuth: true }))
4. Post-auth middleware           global { afterAuth: true } → feature → class → route
5. Authorization                  feature → class → method @Authorized()
6. Validation                     @Param / @Query / @Header / @Body DTOs & schemas
7. Interceptors                   app → feature → class → route, around the handler
8. Route handler                  controller method or inline callback
9. Response filtering             @Returns(Dto), after the interceptors
```

- **Need to reject before hitting sessions or the database?** Use default
  global middleware (`app.useMiddlewares([...])`) or `{ beforeAuth: true }` on
  a feature, controller, or route.
- **Need `request.user` or `requestContext.user`?** Feature, controller, and
  route middleware run after authentication automatically; for global
  middleware, pass `{ afterAuth: true }`.
- **Need to run code after the handler, or change its result?** Use an
  [interceptor](/core-concept/interceptors#interceptor-or-middleware).
- **Deciding access control?** Prefer an [authorization handler](/core-concept/authorization)
  (`@CanAuthorize` + `@Authorized`) or [Gates](/core-concept/gates) over
  ad-hoc middleware so OpenAPI, `megh route:list`, and deny-by-default rules
  all stay aware of protected routes.

See [Authentication](/core-concept/authentication) for step 3 and
[Authorization](/core-concept/authorization) for step 5.
