# inertia-angular

The [inertia-vue](../inertia-vue) contacts app with Angular pages. The server
(`src/`, `test/`) is the same; only `frontend/` and the root view change.
Angular is a fourth Inertia framework in Megh, next to Vue, React and Svelte.
The pages use the Megh UI kit (`frontend/css/megh-ui-future.css`), dark by
default, with a theme toggle in the header.

- Angular 22 (target: 21 and later), zoneless, standalone components, signals
- Compiled by [`@analogjs/vite-plugin-angular`](https://analogjs.org) 3, which
  supports Angular 20 to 22. Angular does not ship a Vite plugin of its own.
- The Inertia adapter is in `frontend/inertia/`. Inertia has no official
  Angular adapter, so this one is built on `@inertiajs/core`, the way the
  official Vue, React and Svelte adapters are.

## Run it

```bash
npm install
npm run start:dev      # http://localhost:4000; Vite dev server on :5183
npm run build:frontend # production build into public/build
npm run test:e2e       # server-side Inertia tests (need a build)
```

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
Shared props that a page does not declare (`errors`, `flash`, `appName`) are
read with `usePage()`, because setting an undeclared input is an Angular error.

Not in the adapter yet: persistent layouts, `<Head>`, remember, precognition,
prefetch, deferred props helpers, SSR.

## Known issues and notes

Checked in Chromium, both on the production build and under `megh serve`:
first visit, client-side navigation without reloads, shared props, partial
reload of a lazy prop, validation errors back to the form (typed values kept),
redirect with flash, `DELETE` link, back/forward, Ctrl+click opening a new tab.
All pass. `ngc` with `strictTemplates` passes.

1. **Hot reload breaks on Windows for file names with capitals.** Angular
   component HMR updates a template in about 0.5 s with no reload, but only
   for lowercase file names. TypeScript lowercases paths on case-insensitive
   file systems, so `pages/Home.ts` is compiled with the HMR id `home.ts@Home`
   while Analog sends updates for `Home.ts@Home`, and the page ignores them.
   Renaming the file to `home.ts` fixes it. Reported to Analog as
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
