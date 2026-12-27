---
title: Auth
description: Scaffold sign-up and sign-in with JWTs, API keys or both, and optionally roles and permissions, with scaffold:auth.
---

# Auth

```sh
npx megh scaffold:auth
# shorthand
npx megh sc:auth
```

You are asked five things:

1. **How clients sign in:** JWT, API keys, or both.
2. **Social sign-in:** which providers, if any (see [Social sign-in](#social-sign-in)).
3. **Emails:** password reset, email verification, or neither (JWT or both; see
   [Password reset and email verification](#password-reset-and-email-verification)).
4. **Roles:** none, single (one role per user, `users.role_id`), or multiple
   (any number per user, the `user_roles` table).
5. **Permissions:** whether roles grant permissions (with roles only).

Or give the answers as options:

```sh
npx megh sc:auth --strategy jwt -y
npx megh sc:auth --strategy both --roles multiple --permissions -y
npx megh sc:auth --strategy api-key --roles single --no-permissions -y
npx megh sc:auth --strategy jwt --social google,github -y
npx megh sc:auth --strategy jwt --password-reset --verify-email -y
```

| Option | Description |
|---|---|
| `--strategy <strategy>` | `jwt`, `api-key` or `both` (default `jwt`) |
| `--roles <mode>` | `none`, `single` or `multiple` (default `none`) |
| `--permissions` / `--no-permissions` | Roles grant permissions |
| `--social <providers>` | Social sign-in, comma-separated: `google`, `github`, `microsoft`, `apple`, `facebook`, `x`, `discord`, `linkedin` |
| `--password-reset` | Reset a forgotten password with a mailed link (`jwt` or `both`) |
| `--verify-email` | Confirm new users' addresses with a mailed link (`jwt` or `both`) |
| `-f`, `--force` | Overwrite the generated auth files |
| `--skip-install` | Add the packages to `package.json` without installing them (or set `MEGH_SKIP_INSTALL=1`) |
| `-y`, `--yes` | Don't prompt |

JWTs use [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), and social
sign-in uses [`@meghjs/oauth`](/advanced/oauth). The command adds what you need
to `package.json` and installs it with your package manager. With
`--skip-install` it only edits `package.json`.

Then create the tables and the roles:

```sh
npx megh migrate --seed
```

## Routes

| Route | Body | Response |
|---|---|---|
| `POST /auth/register` | `{ name, email, password }` | Same as login |
| `POST /auth/login` | `{ email, password }` | JWT: `{ token_type: "Bearer", access_token, expires_in, refresh_token, user }`. API keys only: `{ api_key, user }` |
| `POST /auth/refresh` | `{ refresh_token }` | Same as login, with the next refresh token (JWT) |
| `POST /auth/logout` | `{ refresh_token }` | Ends that sign-in (JWT) |
| `POST /auth/logout-all` | | Ends all of the user's sign-ins, on every device (JWT) |
| `GET /auth/me` | | The signed-in user, with their roles |
| `GET /auth/api-keys` | | The user's active keys (API keys) |
| `POST /auth/api-keys` | `{ name, expires_at? }` | The new key, with `key` shown this once (API keys) |
| `DELETE /auth/api-keys/:id` | | Revokes a key (API keys) |

Send the token as `Authorization: Bearer <access_token>`, or the key as
`X-API-Key: <key>`. A wrong password and an unknown email both answer
`401 Invalid email or password.`; a registered email answers 400. Passwords
need at least 8 characters.

```sh
curl -X POST localhost:4000/auth/login -H 'content-type: application/json' \
  -d '{"email":"ann@example.com","password":"secret123"}'

curl localhost:4000/auth/me -H "authorization: Bearer $TOKEN"
```

## Refresh Tokens and Logout

With JWTs, signing in returns two tokens:

- The **access token** goes in the `Authorization` header. It lasts 15 minutes
  (`JWT_EXPIRES_IN`), and nothing can take it back before then.
- The **refresh token** gets the next pair from `POST /auth/refresh`. It lasts
  30 days (`LIFETIME_DAYS` in `src/auth/refresh-tokens.ts`) and works once.
  Store the new one each time.

When a request answers 401, refresh and try it again:

```ts
let refreshing: Promise<void> | undefined;

async function api(url: string, init: RequestInit = {}): Promise<Response> {
  const send = () =>
    fetch(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${tokens.access}` } });
  const res = await send();
  if (res.status !== 401) return res;
  // Requests that fail together share one refresh.
  await (refreshing ??= refresh().finally(() => (refreshing = undefined)));
  return send();
}
```

A refresh token that comes back after it was used may have been stolen, so the
whole sign-in ends: the thief and the user both have to sign in again. The
user's other devices stay signed in. This is why a client must not send the same
refresh token twice, also not from two browser tabs. In a browser, share one
refresh between tabs with the
[Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).

`POST /auth/logout` ends one sign-in and `POST /auth/logout-all` all of them. An
access token that was already handed out keeps working until it expires. For a
route where that is too long, shorten `JWT_EXPIRES_IN`.

## Password Reset and Email Verification

```sh
npx megh sc:auth --strategy jwt --password-reset --verify-email -y
```

| Route | Body | Does |
|---|---|---|
| `POST /auth/forgot-password` | `{ email }` | Mails a link to choose a new password |
| `POST /auth/reset-password` | `{ token, password }` | Sets the password and signs the user out everywhere |
| `POST /auth/verify-email` | `{ token }` | Confirms the address: sets `email_verified_at` |
| `POST /auth/verify-email/resend` | | Mails the signed-in user another link |

Registering mails the first verification link.

To finish the setup:

1. Set `APP_URL` in `.env` to the site your users visit. The links start with it,
   never with the request's `Host` header.
2. Make the two pages the links open: `/reset-password?token=…` and
   `/verify-email?token=…`. Each reads the token and POSTs it to the API. Change
   the paths in `src/auth/links.ts`. Verification takes a POST because mail
   scanners open links on their own.
3. Set up a [mailer](/advanced/mail#turning-mail-on). `app.useMail()` is added to
   `src/app.ts`; in development the mails, with their links, go to the log. In
   production the app doesn't start without a mailer.

How it behaves:

- A token is random, stored as a SHA-256 hash, works once and expires after an
  hour. A new link replaces the last one.
- "Forgot password" answers the same, and as fast, whether or not the address has
  an account. The mail is sent after the answer, so a failure is only logged.
- Besides the limits per client, each user gets at most one mail of a kind a
  minute.
- A reset ends every sign-in. API keys keep working if the address was confirmed
  before; if it wasn't, they stop too, since someone else may have registered it.
- Users who signed up with a [provider](#social-sign-in) and have no password can
  use "forgot password" to choose their first one. Users without an email address
  can't.
- Users can sign in before they confirm their address. To require it for a route,
  check `user.email_verified_at` there or in `src/auth/authorization.ts`.

These need `jwt` or `both`. With `api-key` alone, signing in creates a permanent
API key rather than a session, so there is no session for a reset to end.

## Protecting Routes

```ts
import { Controller, Authorized, AuthUser, Get } from '@meghjs/core';
import { type Row } from '@meghjs/orm';
import type { User } from '../models/user.model';

@Controller('/orders')
export class OrderController {
  @Authorized()                                 // signed in, else 401
  @Get()
  mine(@AuthUser() user: Row<User>) { /* ... */ }

  @Authorized({ roles: ['admin'] })             // and an admin, else 403
  @Get('/all')
  all() { /* ... */ }

  @Authorized({ permissions: ['orders.manage'] })
  @Get('/export')
  export() { /* ... */ }
}
```

`@Authorized()` on the controller class protects all of its routes. Roles
match by slug or name; see [RBAC](/cli/scaffold/rbac).

## Generated Files

| File | Contents |
|---|---|
| `src/database/migrations/*` | `users`, and as chosen `roles`, `user_roles` or `users.role_id`, `permissions` with `role_permissions`, `api_keys`, `refresh_tokens`, `auth_tokens` |
| `src/models/*.model.ts` | `User` (with its `roles` / `role` relation), `Role`, `Permission`, `ApiKey`, `RefreshToken`, `AuthToken` |
| `src/auth/jwt.ts` | `signToken()` / `verifyToken()`: HS256 with `JWT_SECRET` |
| `src/auth/refresh-tokens.ts` | `issueRefreshToken()`, `rotateRefreshToken()`, `revokeSignIn()`, `revokeAllSignIns()` (JWT) |
| `src/auth/api-keys.ts` | `generateApiKey()` / `hashApiKey()` |
| `src/auth/authentication.ts` | `AppAuthentication`: reads the token or key and sets `request.user`, with its roles loaded |
| `src/auth/authorization.ts` | `AppAuthorization`: the checks behind `@Authorized(...)` |
| `src/auth/rbac.ts` | `rolesOf()`, `hasRole()`, `permissionsOf()`, `hasPermission()`, `assignRole()` |
| `src/dtos/auth.dto.ts` | `RegisterDto`, `LoginDto`, `RefreshTokenDto`, `CreateApiKeyDto` |
| `src/services/auth.service.ts` | `AuthService`: register, login, refresh, logout and API keys. Passwords are hashed with [`Hash`](/core-concept/hashing), and rehashed at sign-in when the settings change |
| `src/controllers/auth.controller.ts` | `AuthController`: the routes above |
| `src/database/seeders/roles.seeder.ts` | The `admin` and `user` roles (and permissions), safe to run again |
| `src/auth/auth-tokens.ts`, `src/auth/links.ts`, `src/mail/*.mail.ts`, `src/dtos/account.dto.ts`, `src/services/account.service.ts`, `src/controllers/account.controller.ts` | Password reset and email verification, as chosen |
| `test/auth-flows.e2e-spec.ts` | Tests of refresh, logout, reset and verification, when the app has a `vitest.e2e.config.mts`. They need a [migrated database](/advanced/testing#database-in-tests) |

It also updates:

- **`src/app.ts`**: registers the handlers and the controller.

  ```ts
  app.useAuthentication(AppAuthentication);
  app.useAuthorization(AppAuthorization);

  app.useControllers([HomeController, AuthController]);
  ```

- **`.env`**: `JWT_SECRET` (a random 96-character key) and `JWT_EXPIRES_IN=15m`.
  `.env.example` gets the names without the secret.
- **`src/config/openapi.config.ts`**: `auth: 'bearer'` (`'apiKey'` with API
  keys only), for the Authorize button of the [docs page](/microservices/openapi).
- **`src/database/seeders/database.seeder.ts`**, if you have one: calls
  `"roles"`, so `db:seed` runs it.

New users get the `user` role. `User` and `ApiKey` leave the password,
remember token and key hash out of their JSON, so responses never contain
them.

## Security

- Passwords are hashed with scrypt and a random salt, and compared in
  constant time.
- Only the SHA-256 hash of an API key is stored. A key is shown once, when it
  is created; revoked and expired keys are refused.
- Tokens are signed with HS256 and verified with only that algorithm. Keep
  `JWT_SECRET` out of version control. An access token can't be revoked before
  it expires, so keep `JWT_EXPIRES_IN` short.
- Only the SHA-256 hash of a refresh token is stored. It works once, and using it
  again ends the sign-in.
- Deactivated users (`is_active = false`) can't sign in, and their tokens
  stop working.
- `POST /auth/login` allows 5 attempts per client a minute, and
  `POST /auth/register` 5 per 15 minutes; past that the answer is a 429.
  This limits password guessing, and the CPU each attempt spends on hashing.
  Clients are told apart by IP address: behind a proxy or load balancer, set
  `trustProxy` (see [Add rate limits](/production/security#add-rate-limits)), or every request
  shares the proxy's limit. Change the limits in the `@RateLimit(...)` above
  each route. A test suite that signs in more than 5 times a minute gets a
  429 too: sign in once in `beforeAll` and reuse the token.

## Social Sign-in

`--social` adds sign-in with Google, GitHub and the other providers of
[`@meghjs/oauth`](/advanced/oauth), next to email and password:

```sh
npx megh sc:auth --strategy jwt --social google,github -y
```

Then fill in each provider's keys in `.env`, and register the callback URL
`APP_URL + /auth/<provider>/callback` at the provider (see
[Providers](/advanced/oauth#providers) for where). Until its keys are
set, a provider is off in development and tests, with a warning at startup. In
production the app doesn't start without them.

### Routes

| Route | For | Does |
|---|---|---|
| `GET /auth/:provider?returnTo=&codeChallenge=` | Browsers | Sends the visitor to the provider |
| `GET` and `POST /auth/:provider/callback` | The provider | Finds or creates the user, then redirects to `returnTo` (default `/`) with `?code=<one-time code>`. Apple uses the POST |
| `POST /auth/social/exchange` | Single-page apps | `{ code, codeVerifier? }` → the same answer as `POST /auth/login` |
| `POST /auth/:provider/token` | Mobile apps | `{ idToken }` or `{ accessToken }` from the provider's SDK → the same answer as `POST /auth/login` |

The exchange and token routes have a [rate limit](/production/security#add-rate-limits)
of 10 a minute each. `returnTo` may be a path on the API's site, or a URL on
one of the origins in `OAUTH_RETURN_ORIGINS` (comma-separated), such as your
frontend. How a frontend signs in this way, with PKCE, is in
[Single-page apps](/advanced/oauth#single-page-apps); mobile apps are in
[Mobile apps](/advanced/oauth#mobile-apps).

### Generated files

| File | Contents |
|---|---|
| `src/database/migrations/*_create_social_accounts_table.ts` | `social_accounts`: `user_id`, `provider`, `provider_id` (unique together), `email` |
| `src/models/social-account.model.ts` | `SocialAccount` |
| `src/auth/social.ts` | `oauthOptions()`: the providers, registered with `app.useOAuth(oauthOptions())` |
| `src/services/social-auth.service.ts` | `SocialAuthService.findOrCreate(profile)`: the linking rules below |
| `src/controllers/social-auth.controller.ts` | `SocialAuthController`: the routes above |

`AuthService` gets a public `issue(user)` and `issueFor(userId)`, so a
social sign-in gets the same token (or API key) as a password one. A new
`users` table has a nullable `password` (social-only users have none) and
`email` (X shares no email, Facebook's isn't verified). `.env` gets
`APP_URL`, a random `OAUTH_SECRET`, `OAUTH_RETURN_ORIGINS` and each
provider's keys; `.env.example` gets the names. `package.json` gets
`@meghjs/oauth`.

### Linking accounts

`SocialAuthService.findOrCreate()` decides which user a provider account
signs in as:

1. A provider account linked before signs in as its user.
2. An email the **provider has verified**, of an existing user, links to that
   user. If that user's own email was never verified (`email_verified_at` is
   empty), its password, sign-ins and API keys stop working: someone may have
   registered the address before its owner did.
3. An email the provider has **not** verified, of an existing user, is
   refused: "An account already uses this email."
4. Anything else creates a new user without a password, with the `user`
   role when there are roles. Only a verified email is saved on it.

Disabled users (`is_active = false`) are refused. See
[Linking accounts](/advanced/oauth#linking-accounts) for why.

### An existing users table

An existing `users` table keeps its columns. If `password` is `NOT NULL`,
users who sign up with a provider get the hash of a random secret nobody
knows. If `email` is `NOT NULL`, a provider must share a verified email to
create an account, and the command warns you; make the column nullable in a
migration to accept X and Facebook sign-ups. On SQL Server, a nullable unique
`email` allows only one `NULL`: replace its unique index with a filtered one
(`WHERE email IS NOT NULL`).

## An Existing Users Table

If a migration already creates `users`, it is kept. An alter-table migration
adds the columns sign-in needs and the table lacks (`email`, `password`, and
`role_id` for a single role), as nullable columns since the table may have
rows. The `User` model is updated with
[`sync:model`](/cli/generators#syncing-a-model), and the generated code only
uses columns the table has.

## Running It Again

Generated files aren't overwritten: running `scaffold:auth` again fails with
the files that exist. Pass `-f` to regenerate them, e.g. to switch from JWT to
both. Migrations and models are never rewritten, and nothing is registered
twice. A file that already has exactly the content it would get, such as
`rbac.ts` from an earlier [`scaffold:rbac`](/cli/scaffold/rbac) with the same
roles, is kept.

To add refresh tokens to an app scaffolded before 0.10.5, commit your work and
run `scaffold:auth -f` with the options you used. Compare the changes, since your
own edits to the generated files are overwritten, then run `megh migrate`. `.env`
keeps its `JWT_EXPIRES_IN=1d`; change it to `15m`.

See [Authentication](/core-concept/authentication) and
[Authorization](/core-concept/authorization) for how `MeghAuthentication` and
`@Authorized` work.
