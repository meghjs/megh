---
title: Upcoming changes
description: "Changes since 0.10.3 that will ship in 0.11.0: redirects to other sites need allowExternal, uploads are saved outside public/ and their content is checked, @Returns() to send only the fields of a DTO, interceptors that run around a route handler, sameSitePath() for redirect targets from the request, @url() for links in views."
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

### Uploads are saved in `storage/uploads`

`FileStorage` and `UploadFileFromRequest()` saved to `public/`, so an app that
serves that folder published every upload. The default is now
`storage/uploads`, which nothing serves.

**Affects you if** you save uploads without choosing a folder: no
`configure({ baseDir })`, no `disk`, no `app.useStorage()`, or no `dest` for
`UploadFileFromRequest()`. New uploads then go to the new folder, links to them
through `useStaticFiles` answer 404, and `download()`, `getUploadFile()` and
`remove()` no longer find the old files. There is no error at startup.

Either keep the old folder, at startup:

```ts
storage.configure({ baseDir: "public" });
```

or move the uploads (not your own assets) from `public/` to `storage/uploads/`,
add `/storage/` to `.gitignore`, mount it as a volume if you deploy with
containers, and
[serve only the folders that are public](/advanced/file-uploads#public-files).

### `allowedMimeTypes` checks the content

It compared only the MIME type the client sent, which the client can choose.
Now the type of the file's extension and the type its first bytes show must be
allowed too; otherwise the client gets a 415.

**Affects you if** you set `allowedMimeTypes`.

- Tests that upload fake content, such as the text `"x"` as `a.png`, now get a
  415. Use a real file, or the first bytes of one.
- The list needs the type of the extension, not only the one browsers send. For
  CSV files from Windows, allow both `text/csv` and `application/vnd.ms-excel`.

See [Check the content](/advanced/file-uploads#check-the-content).

### `@url` is now a built-in view directive

**Affects you if** a template has the text `@url`: write `@@url` to print it.
A directive you registered as `url` still replaces the built-in one.

## New

- **`@Returns(Dto)`** on a route sends only the fields the DTO declares, also in
  nested objects, arrays and pages, and documents it in OpenAPI.
  `@ApiResponse` still only documents. See
  [Filtering responses](/core-concept/validation#returns).
- **Interceptors** run around a route handler, to time it, change its result,
  catch its errors or wrap it in a transaction. Apply them to the app, a
  feature, a controller or a route. See
  [Interceptors](/core-concept/interceptors).
- **`make:resource`** and `make:controller --model` write a response DTO
  (`UserDto`) and use `@Returns` with it. Existing controllers don't change. If
  you generate a controller for a DTO file from an older version, add `UserDto`
  to that file first.
- **`sameSitePath(value)`** returns `value` if it's a path on your site, else
  `undefined`. See
  [Redirects to other sites](/getting-started/usage#redirects-to-other-sites).
- **`@url(value)`** prints a URL in `href` or `src` and blocks schemes that can
  run code, such as `javascript:`. `{{ }}` doesn't, so use `@url` for links
  that come from users. See [Links and images](/advanced/views#urls).
- **A warning** when `FileStorage.configure()` is called while handling a
  request, because it changes uploads for every request. Call it at startup, or
  pass the options to `save()`.
- **New projects** ignore `/storage/` in git.
