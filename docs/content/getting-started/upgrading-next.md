---
title: Upcoming changes
description: "Changes since 0.10.5 that will ship in 0.11.0: @MeghWorker is now @AppWorker, consistent names with the old ones kept until 1.0, REDIS_URL and MAIL_* environment variables without the MEGH_ prefix, renamed CLI commands and short flags, the ORM maps createdAt to created_at by default, camelCase auth JSON and plural controllers in newly generated code, redirects to other sites need allowExternal, uploads are saved outside public/ and their content is checked, @Returns() to send only the fields of a DTO, interceptors that run around a route handler, sameSitePath() for redirect targets from the request, @url() for links in views."
---

# Upcoming changes

These changes will ship in 0.11.0.

Upgrading from 0.9? See [Upgrading to 0.10](/getting-started/upgrading-0.10).

Run `npx @meghjs/cli@next upgrade --tag next` to try them. It makes the renames
below for you, and leaves a `TODO(megh-upgrade)` comment where you have to
decide.

## Breaking

### `MeghWorker` is the base class {#meghworker-is-the-base-class}

A decorator is now always `AppX` and its base class `MeghX`, as in
`@AppMiddleware` and `MeghMiddleware`. For workers, `MeghWorker` was the
decorator:

```ts
import { MeghWorker, MeghWorkerBase } from '@meghjs/core'; // [!code --]
import { AppWorker, MeghWorker } from '@meghjs/core'; // [!code ++]

@MeghWorker({ queue: 'email' }) // [!code --]
export class EmailWorker extends MeghWorkerBase<EmailPayload> { // [!code --]
@AppWorker({ queue: 'email' }) // [!code ++]
export class EmailWorker extends MeghWorker<EmailPayload> { // [!code ++]
```

**Affects you if** you use `@MeghWorker`. The name changed meaning, so the old
code can't keep working: it fails to compile, or with "Class constructor
MeghWorker cannot be invoked without 'new'". `megh upgrade` rewrites both names.

### Megh reads `REDIS_URL`, `MAIL_*` and `APP_NAME` {#environment-variables}

Settings that many tools share lose the `MEGH_` prefix:

| Old | New |
| --- | --- |
| `MEGH_REDIS_URL` | `REDIS_URL` |
| `MEGH_MAIL_MAILER` | `MAIL_TRANSPORT` |
| the other `MEGH_MAIL_*` | `MAIL_*`, such as `MAIL_HOST` |
| `MEGH_APP_NAME` | `APP_NAME` |

The old names still work until 1.0, with a warning. If both are set, Megh uses
the old one, and warns when the values differ.

**Affects you if** your app already sets one of the new names for something
else, and doesn't set the old one:

- **`REDIS_URL`:** queues on Redis without a `redis` option now connect to it.
  Before, they used `MEGH_MESSAGING_URL` when messaging is on Redis, else
  `127.0.0.1:6379`. To keep them where they are, set `MEGH_REDIS_URL` for now, or
  pass `redis: { url }` to `@AppQueue` and `@AppWorker`. Otherwise, jobs already
  waiting on the old server aren't processed.
- **`MAIL_*`:** `app.useMail()` now uses it. With `MAIL_HOST` set, mail in
  development is sent through SMTP instead of written to the log.

`megh upgrade` renames the variables in your `.env` files. It marks code that
reads an old name but doesn't change it, because the new name also has to be
set where you deploy.

### Renamed CLI commands and short flags {#cli-names}

`make:*` commands now only write source files. The others are `noun:verb`, like
`route:list`:

| Old | New |
| --- | --- |
| `make:agents` | `agents:init` |
| `make:hash` | `hash:make` |
| `make:messaging` | `messaging:table` |
| `sync:model`, `s:m`, `update:model`, `u:m` | `model:sync` |

A short flag is now one letter and means the same thing in every command:

| Removed | Use |
| --- | --- |
| `-rt`, `-nt` | `--root`, `--notest` |
| `megh new -m` | `--minimal` |
| `megh build -p` | `--project` |
| `megh make:agent -p`, `-m`, `-t` | `--provider`, `--model`, `--tags` |

`-m` is still `--model`, `-t` is `--table` and `-p` is `--port`.

**Affects you if** a script, Dockerfile or CI job uses an old name. It exits
with an error that says what to use instead. `megh upgrade` changes the scripts
in `package.json`; change the other files yourself.

### The ORM maps `createdAt` to `created_at` {#column-names}

The `naming` option is now `columnNaming`, since it names columns, not
properties. Its default is `'snake_case'`: a decorated property such as
`createdAt` is stored in `created_at`. Before, it was stored in `createdAt`.

| Old | New |
| --- | --- |
| `naming: 'snake_case'` | `columnNaming: 'snake_case'`, the default |
| `naming: 'preserve'`, the old default | `columnNaming: 'same'` |
| `setNamingStrategy()`, `getNamingStrategy()` | `setColumnNaming()`, `getColumnNaming()` |

**Affects you if** a decorated model has a camelCase property without a `name`,
and you don't set `naming`. Its queries would look for another column. Properties
already in snake_case, and models without decorators, keep their columns.

`megh upgrade` keeps your columns as they are. It adds `columnNaming: 'same'`
where the app doesn't set `naming`, and renames the option where it does:

```ts
app.useMeghORM(); // [!code --]
app.useMeghORM({ columnNaming: 'same' }); // [!code ++]
```

It lists the files that call `Model.useConnection()` or `app.useDatabase()`
without setting the naming. Call `setColumnNaming('same')` from `@meghjs/orm`
there, before the first query.

Generators now write camelCase properties (`createdAt`, `userId`) for new
models, along with their DTOs, services, factories and policies, so those
fields are camelCase in the API's JSON too. With `columnNaming: 'same'` they keep
writing the column's name. If all your model properties are in snake_case, you can
remove `columnNaming: 'same'`: your models keep working, and new ones get
camelCase properties.

`megh db:seed` now uses the app's column naming. It used to ignore `naming`.

The old option, functions and the `NamingStrategy` type work until 1.0, with a
warning.

### New scaffolds return camelCase auth JSON {#auth-json}

The API that `megh sc:auth` generates now answers `POST /auth/login`,
`POST /auth/register` and the social sign-in routes with camelCase names:

| Old | New |
| --- | --- |
| `access_token` | `accessToken` |
| `refresh_token` | `refreshToken` |
| `token_type` | `tokenType` |
| `expires_in` | `expiresIn` |
| `api_key` | `apiKey` |

**Affects you if** you run `megh sc:auth --force` again in an app that has
clients. The code is yours, so nothing changes until then. Clients that read
`access_token` have to change with it, or keep the old names in the `issue()`
method of `src/services/auth.service.ts`.

### Generated controllers are plural {#generated-names}

`megh make:controller product` and `make:resource product` now write
`ProductsController` in `products.controller.ts`, like its route, `/products`.
Models, services and DTOs stay singular.

**Affects you if** scripts expect the old file names. Existing controllers keep
their names: the generators reuse a `product.controller.ts` they find, rather
than add a second controller for the same route.

Generated TypeScript also uses single quotes everywhere. Code added to an
existing file follows the quotes that file uses.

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

## Deprecated

The old names below still work, and are removed in 1.0. `megh upgrade` changes
them.

### Renamed exports {#renamed-exports}

| Old | New |
| --- | --- |
| `app.useWorker()`, `feature.useWorker()` | `useWorkers()` |
| `@UseMiddleware` | `@UseMiddlewares` |
| `mapGet(…).useMiddleware()` | `mapGet(…).useMiddlewares()` |
| `@Injectable()` | `@AppService` |
| `@Queue` | `@AppQueue` |
| `Megh.createTestApplication()` | `MeghTest.createTestApplication()` |
| `IRequest`, `IResponse` | `HttpRequest`, `HttpReply` |
| `ValidationErrorException` | `ValidationException` |
| `InternalErrorException` | `InternalServerErrorException` |
| `EnvironmentVariableNotFound` | `EnvironmentVariableError` |
| `OAuthError` (`@meghjs/oauth`) | `OAuthException` |
| `SmtpTransport`, `LogTransport` and the other mail transports | `SmtpMailTransport`, `LogMailTransport`, … |

Methods and decorators log a warning the first time an old name is used. A
renamed class is the same class under both names, so `instanceof` and `@Catch`
work with either. It can't warn at runtime; your editor strikes the old name
through.

If you compare `error.name`, two values changed: `"EnvironmentVariableNotFound"`
is `"EnvironmentVariableError"`, and `"OAuthError"` is `"OAuthException"`. The
others are the same as before.

### Listeners use `handle()` {#listeners-use-handle}

```ts
export class WelcomeListener extends MeghEventListener<UserCreated> {
  async handler(event: UserCreated) {} // [!code --]
  async handle(event: UserCreated) {} // [!code ++]
}
```

`handler()` still works until 1.0. TypeScript accepts either name, so it no
longer reports a listener that has neither. The app does, at startup, with the
class name.

### `HttpResponse` is deprecated {#httpresponse-is-deprecated}

Use `Results`, with [`@Returns(Dto)`](/core-concept/validation#returns) to
choose the fields:

```ts
@Returns(PostDto) // [!code ++]
@Get('/:id')
async show(@Param('id') id: number) {
  return HttpResponse.Ok(await this.posts.find(id), PostDto); // [!code --]
  return Results.Ok(await this.posts.find(id)); // [!code ++]
}
```

**The body changes** from `{ message, data }` to `{ data }`, so check that no
client reads `message`. That's why `megh upgrade` only marks each use.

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
