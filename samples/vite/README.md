# vite

A small notes app: Megh on the server, plain TypeScript in the browser,
built by [Vite](https://vite.dev). There is no view engine and no Inertia.
A controller writes the HTML and asks Vite for the `<script>` and `<link>`
tags. It shows:

- `app.useVite()` serving the build at `/build/`
- `new Vite().tags(['frontend/app.ts'])` in a controller, returned with
  `Results.Html()`: dev-server tags (with the HMR client) under `megh serve`,
  hashed build files after `vite build`
- `app.useSecurityHeaders()` with a strict Content Security Policy that still
  works with the Vite dev server (see below)
- a JSON API (`/api/notes`) called with `fetch()`, with DTO validation errors
  shown in the form
- CSS and an image imported the Vite way, and the Megh UI kit
  (`frontend/css/megh-ui-future.css`) with a theme toggle

## Run it

```bash
npm install
npm run start:dev      # http://localhost:4000; Vite dev server on :5173 (HMR)
npm run test:e2e       # needs a build: npm run build:frontend
```

If port 5173 is taken (another project's Vite), pick another one:

```bash
VITE_PORT=5180 npm run start:dev                     # bash
$env:VITE_PORT=5180; npm run start:dev               # PowerShell
```

Edit `frontend/css/app.css` while it runs: the page updates without a reload.
`npm run build` then `npm start` serves the hashed build instead.

## Vite and the Content Security Policy

Megh's default CSP allows scripts only from `'self'`. In development the page
loads its modules from the Vite dev server, which is another origin, so the
browser blocks them:

```text
Loading the script 'http://localhost:5173/build/@vite/client' violates the
following Content Security Policy directive: "script-src 'self'".
```

`src/security.ts` adds the dev server's origin, only when
`NODE_ENV=development` (which `megh serve` sets), to `script-src`,
`style-src`, `img-src`, `font-src` and `connect-src` (with `ws://`, for the
HMR socket). It also drops `upgrade-insecure-requests`, since the dev
server is plain http. In production the build is served by Megh itself, so
the default policy is used unchanged.

The page has no inline `<script>`: the theme toggle and everything else run
from `frontend/app.ts`, so `script-src` never needs `'unsafe-inline'`.

## Layout

| Path                        | What it is                                                  |
| --------------------------- | ----------------------------------------------------------- |
| `src/app.ts`                | `useVite`, `useSecurityHeaders`, the controllers            |
| `src/security.ts`           | The CSP, opened to the Vite dev server in development        |
| `src/page.ts`               | The HTML page, written without a view engine                |
| `src/controllers/`          | `GET /` (the page) and `/api/notes` (the JSON API)          |
| `frontend/app.ts`           | The Vite entry: fetch, render, form handling                 |
| `frontend/css/`             | The Megh UI kit and this page's layout                       |
| `vite.config.mts`           | The `megh()` plugin; the dev server port from `VITE_PORT`    |
| `public/build/`             | Vite's output (not committed)                               |

See the [Vite guide](../../docs/content/advanced/vite.md) for `@vite` in
views, which does the same as `Vite.tags()` here.
