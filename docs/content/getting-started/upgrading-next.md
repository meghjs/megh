---
title: Upcoming changes
description: "Changes on main since 0.10.2 that will ship in the next release."
---

# Upcoming changes

Changes on `main` that will ship in the next release are listed here as they
land.

## New

- **CSRF protection.** `app.useCsrf()` checks the token that `@csrf` prints, and
  answers 403 without a valid one. It's opt-in, so nothing changes until you
  call it. Before you do, put `@csrf` in every form that posts to your app.
  Inertia apps need no changes to their forms. `@SkipCsrf()` or
  `useCsrf({ except })` leaves out webhooks and other callers that can't send a
  token. See
  [Turn on CSRF protection](/production/security#turn-on-csrf-protection)
  ([#271](https://github.com/meghjs/megh/issues/271)).

- **A warning for slow `@Matches` patterns.** Megh warns at startup about regular
  expressions that a short input can use to block the server. Nothing stops
  working. See [Slow patterns](/core-concept/validation#slow-patterns)
  ([#262](https://github.com/meghjs/megh/issues/262)).

## Changed

- **`@Matches` doesn't run on a value that is too long.** When `@MaxLength` or
  `@Length` on the same property already fails, the error lists only that, not
  `matches` as well.
- **New apps send security headers.** `megh new` calls
  `app.useSecurityHeaders()` in `src/app.ts`. Existing apps don't change; add the
  line to get them. Its policy blocks your own inline scripts, so check your
  pages after adding it. See
  [Security](/production/security#add-security-headers)
  ([#252](https://github.com/meghjs/megh/issues/252)).
- **Logs redact secrets.** Fields named like a secret, such as `password`,
  `accessToken` or `authorization`, are written as `[Redacted]`. Add names with
  `LoggerService.configure({ redact: ['iban'] })`, or turn it off with
  `redact: false`.
- **Fastify's request logs leave out the query string,** if you turned them on.
  Set your own `req` serializer to log it. See
  [Logging](/advanced/logging#secrets)
  ([#261](https://github.com/meghjs/megh/issues/261)).

If your app already calls `app.useSecurityHeaders()`:

- **`Referrer-Policy` is now `same-origin`,** not `no-referrer`, which made
  Inertia forms with validation errors go to `/` instead of back to the form.
  Other sites still never see the URL. For the old value, pass
  `referrerPolicy: 'no-referrer'`.
- **`upgrade-insecure-requests` is sent over HTTPS only.** Behind a proxy that
  handles HTTPS, set `trustProxy` to keep it.
- **`@react` and Vite's dev server work with the default policy.**

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).
