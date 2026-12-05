# inertia-angular

A starter app on Megh, Inertia and Angular: user accounts, roles and
permissions, around a small contacts list. The pages use the Megh UI kit
(`frontend/css/megh-ui-future.css`), dark by default, with light and system
themes.

- Angular 22 (target: 21 and later), zoneless, standalone components, signals
- Compiled by [`@analogjs/vite-plugin-angular`](https://analogjs.org) 3, which
  supports Angular 20 to 22. Angular does not ship a Vite plugin of its own.
- The Inertia adapter is in `frontend/inertia/`. Inertia has no official
  Angular adapter, so this one is built on `@inertiajs/core`, the way the
  official Vue, React and Svelte adapters are.
- No database: users and contacts are kept in memory, so they reset when the
  app restarts.

## Run it

```bash
npm install
npm run start:dev      # http://localhost:4000; Vite dev server on :5183
npm run build:frontend # production build into public/build
npm run test:e2e       # server-side tests of the auth flows (need a build)
```

Log in with one of the demo accounts (password `password`), listed on the
login page too:

| Account | Role | Can |
|---|---|---|
| `admin@example.com` | Admin | everything, including users and roles |
| `editor@example.com` | Editor | see, add, edit and delete contacts |
| `viewer@example.com` | Viewer | see contacts |

New sign-ups are viewers. An admin promotes them on **Users & roles**.

## What's in it

- **Accounts:** log in, sign up, log out, forgot and reset password (the
  sample sends no mail: the reset link goes to the log, and in development
  it also shows on the page). Five failed logins lock an email and IP pair
  out for a minute.
- **Settings:** profile (name, email), password, appearance (theme), and
  deleting the account after re-entering the password.
- **Roles and permissions:** routes ask for permissions, not role names, so
  what a role can do is one edit in `src/auth/permissions.ts`. The sidebar
  and buttons hide what the user can't use; the server checks every request
  anyway.
- **Layout:** a full-height sidebar with the navigation and the user menu.
  It collapses to icons on wide screens and slides in on narrow ones.
- **Error pages:** a 403 or 404 renders the `Error` page instead of the
  Inertia client's error modal.

## How the auth works

| File | Does |
|---|---|
| `src/app.ts` | `useSession({ loginPath: "/login" })`, `useAuthentication()`, `useAuthorization(..., { default: "authenticated" })`, the shared `auth` and `flash` props, the 403/404 filter |
| `src/auth/session.authentication.ts` | The user is the one whose id the session holds |
| `src/auth/app.authorization.ts` | 401 for a guest (a redirect to `/login`), 403 without the permission |
| `src/auth/permissions.ts` | Roles and their permissions |
| `src/services/user.service.ts` | Users, hashed passwords (`Hash`, scrypt), reset tokens |
| `src/controllers/auth.controller.ts` | The guest pages, marked `@Public()` |
| `frontend/auth.ts` | `useAuth()`: the user and `can(permission)` for pages |

Every route needs a login unless it is `@Public()`. A route that needs more
says so:

```ts
@Authorized({ permissions: ['contacts.delete'] })
@Delete('/:id')
destroy(@Param('id') id: number) { ... }
```

A guest who opens a protected page is sent to `/login` and back to that page
after logging in. On login the session id changes (`session.regenerate()`),
so one planted before it is useless. The session cookie is `SameSite=Lax`,
so other sites can't post forms with it.

## The adapter

| Piece                          | Official adapters        | Here                                         |
| ------------------------------ | ------------------------ | -------------------------------------------- |
| `createInertiaApp({ resolve })` | same                     | bootstraps `InertiaApp` with `bootstrapApplication` |
| Page component, props          | props                    | signal `input()`s; only declared inputs are set |
| `usePage()`                    | reactive page            | a `Signal<Page>`                             |
| `<Link>`                       | component                | `<a inertiaLink="/x">`, `<button inertiaLink="/x/1" method="delete">` |
| `useForm()`                    | reactive form            | `InertiaForm`: `data`, `errors`, `processing` signals; `set()`, `post()`... |

Pages are default-exported standalone components in `frontend/pages/`, named
like the Inertia component (`Contacts/Index` → `pages/Contacts/Index.ts`).
Shared props that a page does not declare (`errors`, `flash`, `auth`, `appName`)
are read with `usePage()`, because setting an undeclared input is an Angular error.

Not in the adapter yet: persistent layouts, `<Head>`, remember, precognition,
prefetch, deferred props helpers, SSR.

## Known issues and notes

Checked in Chromium on the production build: logging in and out for each
role, permission-filtered navigation, the 403 page, validation errors back to
the form, redirects with flash, the delete confirmations, the collapsed and
mobile sidebar, and the light and dark themes. `ngc` with `strictTemplates`
passes.

1. **Hot reload breaks on Windows for file names with capitals.** Angular
   component HMR updates a template in about 0.5 s with no reload, but only
   for lowercase file names. TypeScript lowercases paths on case-insensitive
   file systems, so `pages/Dashboard.ts` is compiled with the HMR id
   `dashboard.ts@Dashboard` while Analog sends updates for
   `Dashboard.ts@Dashboard`, and the page ignores them. Renaming the file to
   `dashboard.ts` fixes it. Reported to Analog as
   [analogjs/analog#2932](https://github.com/analogjs/analog/issues/2932);
   until it is fixed, Angular pages would need lowercase file names on Windows.
2. **Angular 22 needs TypeScript 6.0, and Megh's project tsconfig failed under
   it** (`rootDir` must be explicit; `moduleResolution: "node"` is
   deprecated). Fixed for new projects in #203; `tsconfig.json` here uses the
   same settings. Older projects need the change from the FAQ entry
   "`megh build` fails after upgrading to TypeScript 6".
3. **Angular 22 needs Node `^22.22.3 || ^24.15.0`**; npm only warns.
4. **Analog skips type checking by default.** Run `npx ngc -p frontend/tsconfig.json --noEmit`
   to type-check pages and templates.
5. `router.post()` and friends default to `preserveState: true`, `router.visit()`
   does not. The form uses the helpers, so a redirect back with errors keeps
   the form instead of remounting the page.
6. Bundle: 226 kB (72 kB gzip) for Angular plus `@inertiajs/core`; each page
   is its own chunk.
