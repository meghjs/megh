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

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).
