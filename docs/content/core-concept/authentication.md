---
title: Authentication
description: Identifying callers with MeghAuthentication, JWT/session/API key strategies, multi-scheme chains, @Authenticate and @AuthUser.
---

# Authentication

Megh divides access control into three clear layers:

| Layer | Question | Mechanism |
| --- | --- | --- |
| **Authentication** (this page) | *Who is making this request?* | `MeghAuthentication` + `app.useAuthentication()` |
| **[Authorization](/core-concept/authorization)** | *May they access this route?* | `@CanAuthorize` + `@Authorized` / `feature.useAuthorization()` |
| **[Gates](/core-concept/gates)** | *May they act on this specific record?* | `app.defineGate()` + `gate.authorize()` / `@can` |

Authentication **never rejects a request on its own**. Returning `null` or
`undefined` leaves `request.user` unset so public pages and optional-auth
endpoints continue to work; enforcing login or roles belongs in
[Authorization](/core-concept/authorization).

::: tip Generate auth in one command
`npx megh sc:auth --strategy jwt --roles multiple --permissions` scaffolds
models, sign-up/sign-in endpoints, authentication and authorization handlers.
See [Scaffold: Auth](/cli/scaffold/auth).
:::

## Writing an authentication handler

Extend `MeghAuthentication<TUser>`, decorate with `@AppService` (or
`@AppService()`), and implement `authenticate(request)`. Handlers are resolved
through [dependency injection](/core-concept/dependency-injection), so you can
inject repositories, config classes, or services via the constructor.

Whatever `authenticate()` returns becomes `request.user` and
`requestContext.user`.

### Common strategies

::: code-group
```ts [JWT (Bearer token)]
import { AppService, HttpRequest, MeghAuthentication } from '@meghjs/core';
import { TokenService } from '../services/token.service';
import { UserRepository } from '../repositories/user.repository';

@AppService
export class JwtAuthentication extends MeghAuthentication<User> {
  constructor(
    private readonly tokens: TokenService,
    private readonly users: UserRepository,
  ) {
    super();
  }

  async authenticate(request: HttpRequest) {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    try {
      const payload = await this.tokens.verify(header.slice(7));
      return this.users.find(payload.sub);
    } catch {
      return null; // invalid or expired token → anonymous; authorization returns 401
    }
  }
}
```

```ts [Cookie Session]
import { AppService, HttpRequest, MeghAuthentication, currentSession } from '@meghjs/core';
import { UserRepository } from '../repositories/user.repository';

@AppService
export class SessionAuthentication extends MeghAuthentication<User> {
  constructor(private readonly users: UserRepository) {
    super();
  }

  async authenticate(_request: HttpRequest) {
    const userId = currentSession()?.get<number>('userId');
    return userId ? this.users.find(userId) : null;
  }
}
```

```ts [API Key]
import { AppService, Hash, HttpRequest, MeghAuthentication } from '@meghjs/core';
import { ApiKeyRepository } from '../repositories/api-key.repository';

@AppService
export class ApiKeyAuthentication extends MeghAuthentication<ApiClient> {
  constructor(private readonly apiKeys: ApiKeyRepository) {
    super();
  }

  async authenticate(request: HttpRequest) {
    const raw = request.headers['x-api-key'];
    if (typeof raw !== 'string' || !raw) return null;

    // Look up by non-secret prefix, then verify the hash in constant time
    const [prefix] = raw.split('_');
    const record = await this.apiKeys.findByPrefix(prefix);
    if (!record || !(await Hash.verify(record.keyHash, raw))) return null;
    return record.client;
  }
}
```
:::

::: info Return `null` instead of throwing
If a token is missing, malformed, or expired, return `null` from
`authenticate()`. Throwing inside `authenticate()` aborts even `@Public()`
routes that happen to receive a stale cookie or header.
:::

## Registering handlers

Register a single handler, an ordered chain, or a named map with
`app.useAuthentication()`:

```ts [src/app.ts]
// 1. Single handler
app.useAuthentication(JwtAuthentication);

// 2. Ordered chain: tried in order, first non-null user wins
app.useAuthentication([
  SessionAuthentication,
  JwtAuthentication,
  ApiKeyAuthentication,
]);

// 3. Named map: tried in order by default, or selected per scope with @Authenticate()
app.useAuthentication({
  session: SessionAuthentication,
  jwt: JwtAuthentication,
  apiKey: ApiKeyAuthentication,
});
```

Call `useAuthentication()`, `useAuthorization()` and `useMiddlewares()` before
`app.run()` (or in an `onInit` hook). Routes are built after `onInit`, so a
later call would have no effect; Megh throws instead.

In a chain or map, Megh runs handlers sequentially and stops as soon as one
returns a non-null, non-undefined user — later handlers are not called for that
request.

## Selecting schemes with `@Authenticate`

When you register a named map, narrow which handler(s) run on a controller,
route, feature, or inline route:

```ts [src/controllers/webhook.controller.ts]
import { Authenticate, AuthUser, Controller, Get, Post } from '@meghjs/core';

@Authenticate('apiKey')
@Controller('/webhooks')
export class WebhookController {
  @Post('/stripe')
  receive(@AuthUser() client: ApiClient) {
    // Only ApiKeyAuthentication ran; session cookies and JWTs are ignored
    return { clientId: client.id };
  }

  @Authenticate(['jwt', 'apiKey'])
  @Get('/events')
  events(@AuthUser() caller: User | ApiClient) {
    // Tries jwt first, then apiKey
    return caller;
  }
}
```

- **Features:** narrow an entire [feature](/core-concept/features) with
  `feature.useAuthentication('apiKey')` or `feature.useAuthentication(['session', 'jwt'])`.
- **Inline routes:** `app.mapGet('/internal/ping', handler).authenticate('apiKey')`.
- **Precedence:** method `@Authenticate` overrides controller `@Authenticate`,
  which overrides `feature.useAuthentication()`, which overrides the full map.
- **Boot validation:** referencing a scheme name that was not registered in
  `useAuthentication({ ... })` makes `app.run()` throw at startup.

## Reading the current user

Once `authenticate()` resolves a user, it is available in four places:

1. **Controllers (`@AuthUser`):**

   ```ts
   @Controller('/me')
   export class MeController {
     @Get()
     whoami(@AuthUser() user: User | undefined) {
       return { user: user ?? null };
     }
   }
   ```

2. **Services, repositories and listeners ([`requestContext`](/core-concept/request-context)):**

   ```ts
   import { requestContext } from '@meghjs/core';

   const user = requestContext.getUser<User>();
   ```

3. **Post-auth middleware and authorizers:** `req.user` (and
   `requestContext.user`) are populated before feature, controller, route, and
   `{ afterAuth: true }` global middlewares run.

4. **[Megh Template views](/advanced/views):** `@auth` … `@else` … `@endauth` and
   `@guest` … `@endguest`.

## Skipping authentication on public routes

By default, `useAuthentication()` still runs on `@Public()` routes so public
pages can personalize when a visitor happens to be signed in (for instance,
showing a user menu in a shared layout).

For high-traffic public endpoints where you want to avoid session or database
lookups altogether, pass `{ skipAuth: true }`:

```ts
@Public({ skipAuth: true })
@Get('/ping')
ping() {
  return { ok: true };
}

app.mapGet('/status', () => ({ ok: true })).public({ skipAuth: true });
```

`@Public({ skipAuth: true })` also works on a controller class. If a single
method inside that controller adds `@Authorized()`, authentication still runs
for that method.

## WebSockets

When [Socket.IO](/microservices/websocket) is enabled with `app.useSocketIo()`,
Megh runs every handler registered with `app.useAuthentication()` during the
connection handshake (in order, first non-null user wins) and stores the result
on `socket.data.user`.

Because browsers cannot send custom headers on a WebSocket upgrade, a token
passed via `io({ auth: { token } })` is automatically exposed as
`request.headers.authorization = 'Bearer <token>'` if no `authorization` header
was sent, so HTTP JWT handlers work unchanged.

## Sessions and browser login

For server-rendered apps and [Inertia](/advanced/inertia), store the user's ID
in a [session](/advanced/sessions#logging-in) and look up the user in a
`SessionAuthentication` handler. Setting
`app.useSession({ loginPath: '/login' })` redirects HTML and Inertia requests
to `/login` on `401` and remembers the requested URL in `session.intended()`.

## Testing authentication

With [`MeghTest`](/advanced/testing), register a lightweight test authenticator
to exercise routes as different users without signing real tokens or touching a
database:

```ts [src/controllers/me.controller.spec.ts]
import { afterAll, describe, expect, it } from 'vitest';
import { AppService, HttpRequest, MeghAuthentication, MeghTest } from '@meghjs/core';
import { MeController } from './me.controller';

@AppService
class StubAuth extends MeghAuthentication<{ id: number; role: string }> {
  authenticate(req: HttpRequest) {
    const id = req.headers['x-test-user'];
    return id ? { id: Number(id), role: String(req.headers['x-test-role'] ?? 'member') } : null;
  }
}

describe('MeController', () => {
  const http = MeghTest.createTestApplication({
    controllers: [MeController],
    setup: (app) => app.useAuthentication(StubAuth),
  });

  afterAll(() => http.close());

  it('returns null for guests and the user when signed in', async () => {
    const guest = await http.get('/me');
    expect(guest.json()).toEqual({ user: null });

    const authed = await http.get('/me', { headers: { 'x-test-user': '42' } });
    expect(authed.json()).toEqual({ user: { id: 42, role: 'member' } });
  });
});
```

## Pipeline order

Authentication runs after global pre-auth middleware and `{ beforeAuth: true }`
middleware, and **before** post-auth middleware (`{ afterAuth: true }` global,
feature, controller and route) and [Authorization](/core-concept/authorization).
See [Middleware](/core-concept/middleware#pipeline-order).
