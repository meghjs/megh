---
title: Megh with Angular / Analog
description: Build a full-stack Angular app on Megh using Inertia.js and @analogjs/vite-plugin-angular, or pair a standalone Angular CLI SPA with a Megh API.
---

# Megh with Angular / Analog

You can pair Angular with Megh in two ways:

1. **Integrated with Inertia.js & Analog** — one server, one repo, session
   cookies, and Angular standalone components rendered as Inertia pages.
2. **Decoupled Angular CLI SPA** — `ng serve` calling a Megh REST API over
   HTTP with a dev proxy and typed OpenAPI models.

## Option 1: Integrated with Inertia.js & Analog

Because Inertia.js does not ship an official Angular adapter, Megh includes a
complete working starter in
[`samples/angular-crm`](https://github.com/meghjs/megh/tree/main/samples/angular-crm):

- **Angular 22** (21+), zoneless, standalone components and signals
- Compiled by [`@analogjs/vite-plugin-angular`](https://analogjs.org) alongside
  `@meghjs/core/vite`
- Lightweight `@inertiajs/core` adapter in `frontend/inertia/` providing
  `createInertiaApp`, signal `input()` props, `usePage()`, `inertiaLink`, and
  `useForm()`
- Full accounts & RBAC starter: login, sign-up, password reset, roles and
  permissions (`@Authorized({ permissions: [...] })`), and light/dark themes

### Run the sample

```sh
git clone https://github.com/meghjs/megh.git
cd megh/samples/angular-crm
npm install
npm run start:dev      # Megh on :4000, Vite dev server on :5183
```

### Vite configuration

List `angular()` **before** `megh()` in `vite.config.mts` (Analog requires
running first for AOT compilation):

```ts [vite.config.mts]
import { defineConfig } from 'vite';
import { megh } from '@meghjs/core/vite';
import angular from '@analogjs/vite-plugin-angular';

export default defineConfig({
  server: { port: 5183 },
  plugins: [
    angular({ tsconfig: 'frontend/tsconfig.json' }),
    megh({ input: ['frontend/main.ts'] }),
  ],
});
```

### Entry point & lazy page resolution

<!-- no-check: frontend types -->
```ts [frontend/main.ts]
import type { Type } from '@angular/core';
import { createInertiaApp } from './inertia';
import './css/app.css';

createInertiaApp({
  id: 'app', // matches app.useInertia() default rootId
  resolve: (name) => {
    const pages = import.meta.glob<{ default: Type<unknown> }>('./pages/**/*.ts');
    const load = pages[`./pages/${name}.ts`];
    if (!load) throw new Error(`Unknown Inertia page: ${name}`);
    return load();
  },
});
```

### Returning a page from Megh

```ts [src/controllers/contacts.controller.ts]
import { Controller, Get, Results } from '@meghjs/core';
import { ContactService } from '../services/contact.service';

@Controller('/contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactService) {}

  @Get('/')
  index() {
    return Results.Inertia('contacts/index', {
      contacts: this.contacts.all(),
    });
  }
}
```

### Angular page component

Props passed to `Results.Inertia()` bind directly to Angular signal `input()`s;
shared props (`auth`, `flash`, `errors`) are read with `usePage()`:

```ts [frontend/pages/contacts/index.ts]
import { Component, input } from '@angular/core';
import { InertiaLinkDirective, usePage } from '../../inertia';

@Component({
  standalone: true,
  imports: [InertiaLinkDirective],
  template: `
    <h1>Contacts</h1>
    <ul>
      @for (c of contacts(); track c.id) {
        <li>
          <a [inertiaLink]="'/contacts/' + c.id">{{ c.name }}</a>
        </li>
      }
    </ul>
  `,
})
export default class ContactsIndex {
  readonly contacts = input.required<{ id: number; name: string }[]>();
  readonly page = usePage();
}
```

### Notes & tips for Angular + Analog

- **Type-check templates in CI:** `@analogjs/vite-plugin-angular` skips template
  type-checking during Vite builds. Run
  `npx ngc -p frontend/tsconfig.json --noEmit` to check pages and templates.
- **Lowercase filenames on Windows:** Angular component HMR on Windows works
  reliably with lowercase page filenames (e.g. `pages/contacts/index.ts`).
- **Node & TypeScript:** Angular 22 targets Node `^22.22.3 || ^24.15.0` and
  TypeScript 6 (`rootDir` explicit in the tsconfig that builds the app;
  `megh new` sets it in `tsconfig.build.json`).

## Option 2: Standalone Angular SPA + Megh API

Keep Angular CLI and Megh in sibling folders (`api/` and `web/`):

```sh
mkdir myapp && cd myapp
npx @meghjs/cli new api
npx @angular/cli new web --routing --style=css
```

### Backend setup

```ts [api/src/app.ts]
import { Megh } from '@meghjs/core';

const app = Megh.createApplication();
app.setGlobalPrefix('/api');
app.useCors({
  origin: process.env.FRONTEND_URL ?? 'http://localhost:4200',
  credentials: true,
});
app.useOpenApi({ routePrefix: '/docs', auth: 'bearer' });
```

### Angular dev proxy & auth interceptor

Proxy `/api` in development so browser requests stay same-origin without CORS
preflights:

::: code-group
```json [web/proxy.conf.json]
{
  "/api": {
    "target": "http://localhost:4000",
    "secure": false,
    "changeOrigin": true
  }
}
```

```ts [web/src/app/auth.interceptor.ts]
import { HttpInterceptorFn } from '@angular/common/http';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = localStorage.getItem('access_token');
  const nextReq = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;
  return next(nextReq);
};
```

```ts [web/src/app/app.config.ts]
import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from './auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [provideHttpClient(withInterceptors([authInterceptor]))],
};
```
:::

Start both servers:

```sh
# Terminal 1 (Megh API on :4000)
cd api && npm run start:dev

# Terminal 2 (Angular on :4200, proxying /api → :4000)
cd web && npx ng serve --proxy-config proxy.conf.json
```

Generate TypeScript interfaces from Megh's OpenAPI spec whenever DTOs change:

```sh
npx openapi-typescript http://localhost:4000/docs/json -o web/src/app/api.types.ts
```
