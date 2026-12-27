---
title: Upcoming changes
description: "Changes since 0.10.3 that will ship in 0.11.0: redirects to other sites need allowExternal, sameSitePath() for redirect targets from the request, @url() for links in views."
---

# Upcoming changes

These changes will ship in 0.11.0.

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).

## Breaking

### Redirects to other sites need `allowExternal`

`Results.Redirect(url)` followed any URL, so passing it a `?next=` parameter
let a link to your site send users to any other. It now throws for a URL on
another site, which the client sees as a 500. The same goes for a `url`
returned from a `@Redirect` route. Paths, relative URLs and the URL in the
decorator itself work as before.

**Affects you if** you redirect to a full URL (`https://…`), even one on your
own domain, or to an app link (`myapp://…`). Common cases are payment pages,
presigned storage URLs, and social sign-in with `allowedReturnOrigins`. Search
for `Results.Redirect(` and `new RedirectResult(`, and check what `@Redirect`
routes return.

- A URL your code chose or checked:

  ```ts
  return Results.Redirect(url); // [!code --]
  return Results.Redirect(url, { allowExternal: true }); // [!code ++]
  return Results.Redirect(url, { allowExternal: true, statusCode: 303 }); // with a status
  ```

- A URL from the request:

  ```ts
  return Results.Redirect(next); // [!code --]
  return Results.Redirect(sameSitePath(next) ?? "/"); // [!code ++]
  ```

- A `@Redirect` route: return `{ url, allowExternal: true }`.
- **Generated social sign-in** (`scaffold:auth --social`): if you set
  `OAUTH_RETURN_ORIGINS`, change the redirect in
  `src/controllers/social-auth.controller.ts`. Megh has already checked
  `returnTo` there:

  ```ts
  return Results.Redirect(withCode(returnTo ?? "/", code)); // [!code --]
  return Results.Redirect(withCode(returnTo ?? "/", code), { allowExternal: true }); // [!code ++]
  ```

### `@url` is now a built-in view directive

**Affects you if** a template has the text `@url`: write `@@url` to print it.
A directive you registered as `url` still replaces the built-in one.

## New

- **`sameSitePath(value)`** returns `value` if it's a path on your site, else
  `undefined`. See
  [Redirects to other sites](/getting-started/usage#redirects-to-other-sites).
- **`@url(value)`** prints a URL in `href` or `src` and blocks schemes that can
  run code, such as `javascript:`. `{{ }}` doesn't, so use `@url` for links
  that come from users. See [Links and images](/advanced/views#urls).
