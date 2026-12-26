---
title: Upcoming changes
description: "Changes on main since 0.10.2 that will ship in the next release."
---

# Upcoming changes

Changes on `main` that will ship in the next release are listed here as they
land.

## Changed

- **Logs redact secrets.** Fields named like a secret, such as `password`,
  `accessToken` or `authorization`, are written as `[Redacted]`. Add names with
  `LoggerService.configure({ redact: ['iban'] })`, or turn it off with
  `redact: false`.
- **Fastify's request logs leave out the query string,** if you turned them on.
  Set your own `req` serializer to log it. See
  [Logging](/advanced/logging#secrets)
  ([#261](https://github.com/meghjs/megh/issues/261)).

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).
