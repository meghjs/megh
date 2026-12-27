---
title: Authorization
description: Protecting routes with fail-closed @CanAuthorize handlers, RBAC, typed @Authorized options, feature auth, deny-by-default and @Public precedence.
---

# Authorization

[Authentication](/core-concept/authentication) works out *who* the caller is.
**Authorization** decides whether that caller is allowed to reach a route.

- Use **Authorization** (`@Authorized` / `feature.useAuthorization()`) for
  route-level checks before the handler runs: logged-in checks, roles, scopes,
  and permissions.
- Use **[Gates](/core-concept/gates)** (`app.defineGate()`) for resource-level
  checks once a record is loaded (such as post ownership or team membership)
  and for `@can` directives in views.

## Writing an authorization handler

Authorization is **deny-by-default** and **fail-closed**. Write a class with an
`authorize(req, options?)` method that explicitly returns `true` to allow the
request, and mark it `@CanAuthorize`:

```ts [src/auth/app.authorization.ts]
import { CanAuthorize, HttpExceptions, HttpRequest } from '@meghjs/core';
import { RbacService } from '../services/rbac.service';

export interface AppAuthOptions {
  roles?: string[];
  permissions?: string[];
}

@CanAuthorize
export class AppAuthorization {
  constructor(private readonly rbac: RbacService) {}

  async authorize(req: HttpRequest, options: AppAuthOptions = {}): Promise<boolean> {
    const user = req.user as User | undefined;

    // 401 when not authenticated (also triggers loginPath redirect for browsers)
    if (!user) throw HttpExceptions.unauthorized('Sign in to continue.');

    // 403 when authenticated but missing required role or permission
    if (options.roles?.length && !(await this.rbac.hasRole(user, options.roles))) {
      return false;
    }
    if (
      options.permissions?.length &&
      !(await this.rbac.hasPermission(user, options.permissions))
    ) {
      return false;
    }

    return true;
  }
}
```

| `authorize` result | HTTP response |
| --- | --- |
| returns `true` | Request continues |
| throws an `HttpExceptions` error (e.g. `HttpExceptions.unauthorized()`) | That error's status (`401`, etc.) |
| returns anything else (`false`, `undefined`, `null`, …) | `403 Forbidden` |

Register it once in `src/app.ts`:

```ts [src/app.ts]
app.useAuthorization(AppAuthorization);
```

::: tip 401 vs. 403
Throw `HttpExceptions.unauthorized()` (`401`) when `req.user` is missing, and
return `false` (`403`) when the caller *is* signed in but lacks privileges. In
browser and Inertia apps with `useSession({ loginPath: '/login' })`, `401`
redirects to the login page while `403` stays a forbidden error.
:::

## Protecting routes, controllers and features

Apply authorization at whichever scope fits best:

::: code-group
```ts [Controller & route]
import { Authorized, AuthUser, Controller, Get, Public } from '@meghjs/core';

@Authorized()
@Controller('/admin')
export class AdminController {
  @Get('/dashboard')
  dashboard(@AuthUser() user: User) {
    return { user };
  }

  // Adds a stricter check on top of controller @Authorized()
  @Authorized({ roles: ['superadmin'] })
  @Get('/audit-log')
  auditLog() {}

  // Opts a single route out of controller @Authorized()
  @Public()
  @Get('/status-note')
  note() {
    return { ok: true };
  }
}
```

```ts [Feature]
import { Megh } from '@meghjs/core';
import { InvoicesController } from './invoices.controller';
import { PaymentsController } from './payments.controller';

const billing = Megh.createFeature('billing')
  .usePrefix('/billing')
  .useAuthorization({ roles: ['billing'] })
  .useControllers([InvoicesController, PaymentsController]);

export default billing;
```

```ts [Inline route]
app
  .mapGet('/internal/metrics', () => ({ ok: true }))
  .authorized({ roles: ['admin'] });
```
:::

::: warning Missing authorizer fails closed
If a route uses `@Authorized`, `feature.useAuthorization()`, or `.authorized()`
without calling `app.useAuthorization(...)`, Megh logs a warning at boot and
every request to that route answers **403**.
:::

## Typed `@Authorized` options

By default, `@Authorized({...})` accepts arbitrary keys (`[key: string]: any`),
so a typo like `@Authorized({ role: ['admin'] })` instead of `roles` compiles
and could silently skip a role check.

### Option 1: Global module augmentation

Augment `MeghAuthorizationOptions` once in a `.d.ts` file to type
`@Authorized({...})` everywhere in your project:

```ts [src/types/auth.d.ts]
import '@meghjs/core';

declare module '@meghjs/core' {
  interface MeghAuthorizationOptions {
    roles?: ('admin' | 'editor' | 'member')[];
    permissions?: ('posts.write' | 'users.manage')[];
  }
}
```

Now `@Authorized({ role: ['admin'] })` fails `tsc`, and valid keys autocomplete.

### Option 2: Strategy-bound typed decorators

When your app uses multiple strategies with different option shapes, build
dedicated decorators with `createAuthorizedDecorator`:

```ts [src/auth/decorators.ts]
import { createAuthorizedDecorator } from '@meghjs/core';

export const RequireRole = createAuthorizedDecorator<{
  roles: ('admin' | 'editor')[];
}>('jwt');

export const RequireScope = createAuthorizedDecorator<{
  scopes: ('read' | 'write')[];
}>('apiKey');
```

```ts [src/controllers/reports.controller.ts]
@Controller('/reports')
export class ReportsController {
  @RequireRole({ roles: ['admin'] })
  @Get('/revenue')
  revenue() {}

  @RequireScope({ scopes: ['read'] })
  @Get('/export')
  exportData() {}
}
```

## Multiple strategies

Register several authorizers by name and choose one per route or feature:

```ts [src/app.ts]
app.useAuthorization({
  jwt: JwtAuthorization,
  apiKey: ApiKeyAuthorization,
});
```

```ts
@Authorized('apiKey')                            // by name
@Authorized({ name: 'jwt', roles: ['admin'] })  // by name, with options
```

- `@Authorized()` with no name uses the first registered handler (`jwt` above).
- Naming a handler that is not registered makes `app.run()` fail at boot.
- Pair this with named [`useAuthentication({ jwt, apiKey })`](/core-concept/authentication#selecting-schemes-with-authenticate)
  when each strategy authenticates differently.

## Deny by default

Without a global default, any route missing `@Authorized` is public. Flip that
with `{ default }` on `useAuthorization()`, and explicitly open public routes
with `@Public()`:

```ts [src/app.ts]
app.useAuthentication(JwtAuthentication);
app.useAuthorization(AppAuthorization, { default: 'authenticated' });
```

```ts [src/controllers/auth.controller.ts]
@Public()
@Controller('/auth')
export class AuthController {
  @Post('/login')
  login() {}

  @Post('/register')
  register() {}

  // Narrower scope wins: /auth/me stays protected
  @Authorized()
  @Get('/me')
  me(@AuthUser() user: User) {
    return user;
  }
}

app.mapGet('/status', () => ({ ok: true })).public();
```

| `default` value | Unmarked routes require |
| --- | --- |
| `'authenticated'` | A user from `useAuthentication()`, else **401** |
| `true` | The default authorizer, like a bare `@Authorized()` |
| `'jwt'` or `{ name: 'jwt', roles: ['user'] }` | That authorizer and options, like `@Authorized(...)` |

### Precedence rules

Narrower scope always wins (`method > controller > feature > global default`):

| Feature | Controller | Method | Result |
| --- | --- | --- | --- |
| `useAuthorization()` | *(none)* | *(none)* | Protected by feature authorizer |
| `useAuthorization()` | `@Public()` | *(none)* | **Public** |
| `useAuthorization()` | *(none)* | `@Public()` | **Public** |
| *(any)* | `@Authorized()` | `@Public()` | **Public** |
| *(any)* | `@Public()` | `@Authorized()` | **Protected** by method authorizer |
| *(none)* | *(none)* | *(none)* | Global `default` if set, else public |

- **Not inherited:** `@Public()` applies only to the class or method it is
  written on. A subclass of a `@Public()` controller, or an override of a
  `@Public()` method, is protected as usual unless it adds `@Public()` itself.
- **Same-target conflict:** placing both `@Public()` and `@Authorized()` on the
  *same* method or *same* controller logs a warning at boot and keeps
  `@Authorized()`.
- **Skipping authentication too:** pass `@Public({ skipAuth: true })` (or
  `.public({ skipAuth: true })`) to skip `useAuthentication()` as well. See
  [Skipping authentication](/core-concept/authentication#skipping-authentication-on-public-routes).
- **Non-app endpoints:** health probes (`useHealth()`), the OpenAPI UI, and
  static files are not routes Megh authorizes, so they remain public.
- **Auditing routes:** run `npx megh route:list` to see every route's effective
  `AUTH` column (`authorized`, `authorized:<name>`, `public`, or `default`).

## Order of checks

When multiple scopes declare authorization on the same route, all active
authorizers run in order from outer to inner, **after** authentication and
post-auth middleware, and **before** parameter and DTO validation:

1. Feature `useAuthorization()`
2. Controller `@Authorized()`
3. Method `@Authorized()`

If any authorizer denies or throws, later checks and the route handler do not
run. See [Middleware → Pipeline order](/core-concept/middleware#pipeline-order).

## Testing authorization

Test `401`, `403`, and `200` outcomes directly with [`MeghTest`](/advanced/testing):

```ts [src/controllers/admin.controller.spec.ts]
import { afterAll, describe, expect, it } from 'vitest';
import { AppService, CanAuthorize, HttpExceptions, HttpRequest, MeghAuthentication, MeghTest } from '@meghjs/core';
import { AdminController } from './admin.controller';

@AppService
class HeaderAuth extends MeghAuthentication<{ role: string }> {
  authenticate(req: HttpRequest) {
    const role = req.headers['x-role'];
    return typeof role === 'string' ? { role } : null;
  }
}

@CanAuthorize
class RoleAuthz {
  authorize(req: HttpRequest, options?: { roles?: string[] }) {
    if (!req.user) throw HttpExceptions.unauthorized();
    return !options?.roles || options.roles.includes((req.user as any).role);
  }
}

describe('AdminController', () => {
  const http = MeghTest.createTestApplication({
    controllers: [AdminController],
    setup: (app) =>
      app.useAuthentication(HeaderAuth).useAuthorization(RoleAuthz),
  });

  afterAll(() => http.close());

  it('enforces 401 for guests, 403 for members, 200 for superadmins', async () => {
    expect((await http.get('/admin/audit-log')).statusCode).toBe(401);
    expect(
      (await http.get('/admin/audit-log', { headers: { 'x-role': 'member' } })).statusCode,
    ).toBe(403);
    expect(
      (await http.get('/admin/audit-log', { headers: { 'x-role': 'superadmin' } })).statusCode,
    ).toBe(200);
    expect((await http.get('/admin/status-note')).statusCode).toBe(200);
  });
});
```

## Next steps

- Need record-level checks (`user.id === post.authorId`) or `@can` in views?
  See [Gates](/core-concept/gates).
- Want generated role and permission tables? See
  [Scaffold: RBAC](/cli/scaffold/rbac).
