---
title: Starter Kits
description: Pair Megh with Angular/Analog, Next.js, Nuxt, Vue, React, Svelte or server-rendered Vista views.
---

# Starter Kits

Megh works with any frontend, using either an **integrated** single-app setup
or a **decoupled** API + frontend setup:

- **Integrated (single app):** Megh serves your HTML and bundles your frontend
  with [Vite](/advanced/vite). Choose [Inertia.js](/advanced/inertia) (Vue,
  React, Svelte or Angular via Analog) or server-rendered
  [Views](/advanced/views). One repo, one deployment, first-party session
  cookies, and no CORS configuration.
- **Decoupled (separate frontend + Megh API):** Run Next.js, Nuxt, Angular,
  SvelteKit or a standalone SPA in its own project and call Megh over HTTP with
  CORS, [authentication](/core-concept/authentication), and generated types
  from Megh's [OpenAPI](/microservices/openapi) document.

## Pick your framework

| Framework | Mode | Quick start | Guide |
| --- | --- | --- | --- |
| **Angular / Analog** | Integrated (Inertia + Analog) or Standalone SPA | `samples/inertia-angular` or `ng new` | [Megh with Angular / Analog](/advanced/starter-kits/angular) |
| **Next.js** | Decoupled (App Router + Megh API) | `create-next-app` + `megh new api` | [Megh with Next.js](/advanced/starter-kits/nextjs) |
| **Nuxt** | Decoupled (Nuxt + Megh API) | `nuxi init` + `megh new api` | [Megh with Nuxt](/advanced/starter-kits/nuxt) |
| **Vue** | Integrated (Inertia CLI) or Decoupled SPA | `npx @meghjs/cli new myapp --inertia` | [Megh with Vue](/advanced/starter-kits/vue) |
| **React** | Integrated (Inertia CLI), `@react` islands, or SPA | `npx @meghjs/cli new myapp --inertia react` | [Megh with React](/advanced/starter-kits/react) |
| **Svelte** | Integrated (Inertia CLI) or SvelteKit | `npx @meghjs/cli new myapp --inertia svelte` | [Megh with Svelte](/advanced/starter-kits/svelte) |
| **Vista Views** | Integrated (server-rendered HTML) | `npx @meghjs/cli new myapp --mvc` | [Views (Vista)](/advanced/views) |

## Shared backend checklist for decoupled frontends

When your frontend runs as its own process (Next.js, Nuxt, standalone Angular,
SvelteKit, or mobile):

1. **Scaffold authentication in one command:**

   ```sh
   npx megh sc:auth --strategy jwt --roles multiple --permissions
   ```

   See [Authentication](/core-concept/authentication),
   [Authorization](/core-concept/authorization), and
   [Scaffold: Auth](/cli/scaffold/auth).

   To let people sign in with Google, GitHub and others, add `--social`:

   ```sh
   npx megh sc:auth --strategy jwt --social google,github
   ```

   The frontend sends the visitor to `/api/auth/google?returnTo=…`, gets a
   one-time `?code=` back on its own page, and POSTs it to
   `/api/auth/social/exchange` for the same JWT as a password login. Tokens
   never appear in a URL. Set `OAUTH_RETURN_ORIGINS` to the frontend's origin,
   and register `APP_URL/api/auth/<provider>/callback` at each provider. The
   command sets `callbackPath` to match when `src/app.ts` already calls
   `setGlobalPrefix('/api')`; if you add the prefix afterwards (step 2), add
   `callbackPath: "/api/auth/:provider/callback"` to `src/auth/social.ts`.
   The frontend code, with PKCE, is in
   [Social Sign-in: Single-page apps](/advanced/oauth#single-page-apps).

2. **Prefix API routes and restrict CORS:**
   Never use `origin: '*'` with `credentials: true` — browsers reject
   credentialed responses with a wildcard origin.

   ```ts [api/src/app.ts]
   app.setGlobalPrefix('/api');
   app.useCors({
     origin: [process.env.FRONTEND_URL ?? 'http://localhost:3000'],
     credentials: true,
   });
   ```

3. **Generate typed API clients from OpenAPI:**
   With `app.useOpenApi({ routePrefix: '/docs' })`, Megh serves the OpenAPI
   JSON at `http://localhost:4000/docs/json` (or `/swagger/json` by default).
   Generate end-to-end TypeScript types for any frontend:

   ```sh
   npx openapi-typescript http://localhost:4000/docs/json -o web/src/types/api.d.ts
   ```

4. **Put both behind one origin in production:**
   Route `/api/*` to Megh and `/*` to your frontend through Nginx, Caddy, or a
   cloud load balancer so cookies stay first-party (`SameSite=Lax`) with zero
   CORS preflight overhead. See [Deployment](/production/deployment).
