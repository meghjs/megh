---
title: Upcoming changes
description: "Changes on main since 0.10.2 that will ship in the next release."
---

# Upcoming changes

Changes on `main` that will ship in the next release are listed here as they
land.

## Changed

- **New apps send security headers.** `megh new` calls
  `app.useSecurityHeaders()` in `src/app.ts`. Existing apps don't change; add the
  line to get them. Its policy blocks your own inline scripts, so check your
  pages after adding it. See
  [Security](/production/security#add-security-headers)
  ([#252](https://github.com/meghjs/megh/issues/252)).

If your app already calls `app.useSecurityHeaders()`:

- **`Referrer-Policy` is now `same-origin`,** not `no-referrer`, which made
  Inertia forms with validation errors go to `/` instead of back to the form.
  Other sites still never see the URL. For the old value, pass
  `referrerPolicy: 'no-referrer'`.
- **`upgrade-insecure-requests` is sent over HTTPS only.** Behind a proxy that
  handles HTTPS, set `trustProxy` to keep it.
- **`@react` and Vite's dev server work with the default policy.**

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).
