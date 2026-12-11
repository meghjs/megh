---
title: Megh with Nuxt
description: Pair a Nuxt 3/4 frontend with a Megh TypeScript API using Nitro routeRules proxying, SSR cookie forwarding, authentication and OpenAPI types.
---

# Megh with Nuxt

Pair **Nuxt** (SSR or SPA) with a **Megh** backend when you want Vue's Nuxt
ecosystem on the frontend and Megh's controllers, validation, MeghORM, queues,
and OpenAPI docs on the server.

## Project layout

```
myapp/
├── api/          # Megh backend (:4000)
└── web/          # Nuxt frontend (:3000)
```

```sh
mkdir myapp && cd myapp
npx @meghjs/cli new api
npx nuxi@latest init web
```

## 1. Configure Megh (`api/`)

```ts [api/src/app.ts]
import { Megh } from '@meghjs/core';

const app = Megh.createApplication();
app.setGlobalPrefix('/api');
app.useCors({
  origin: [process.env.FRONTEND_URL ?? 'http://localhost:3000'],
  credentials: true,
});

if (app.isDevelopment()) {
  app.useOpenApi({
    info: { title: 'My API', version: '1.0.0' },
    routePrefix: '/docs',
    auth: 'bearer',
  });
}

app.useControllers({ auto: true });
export default app;
```

Scaffold auth with:

```sh
cd api
npx megh sc:auth --strategy jwt --roles multiple --permissions
```

## 2. Proxy `/api/**` through Nitro (`web/`)

Nitro's `routeRules` proxy forwards `/api/**` requests to Megh in both
development and production, keeping browser calls same-origin:

```ts [web/nuxt.config.ts]
const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4000';

export default defineNuxtConfig({
  runtimeConfig: {
    apiOrigin: API_ORIGIN,
    public: {
      apiBase: '/api',
    },
  },
  routeRules: {
    '/api/**': {
      proxy: `${API_ORIGIN}/api/**`,
    },
  },
});
```

## 3. SSR-safe `useApi` composable

During server-side rendering, Nuxt does not automatically forward the browser's
`Cookie` header. Wrap `useFetch` once with `useRequestHeaders(['cookie'])` so
authenticated SSR requests and client navigations behave identically:

```ts [web/composables/useApi.ts]
import type { UseFetchOptions } from 'nuxt/app';

export function useApi<T>(path: string, options: UseFetchOptions<T> = {}) {
  const headers = useRequestHeaders(['cookie']);

  return useFetch<T>(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });
}
```

For mutations (form submissions, deletes), use `$fetch` directly:

```vue [web/pages/users.vue]
<script setup lang="ts">
type User = { id: number; name: string; email: string };

const { data: users, refresh } = await useApi<User[]>('/users');
const name = ref('');
const email = ref('');

async function createUser() {
  await $fetch('/api/users', {
    method: 'POST',
    credentials: 'include',
    body: { name: name.value, email: email.value },
  });
  name.value = '';
  email.value = '';
  await refresh();
}
</script>

<template>
  <form @submit.prevent="createUser">
    <input v-model="name" placeholder="Name" required />
    <input v-model="email" type="email" placeholder="Email" required />
    <button type="submit">Add user</button>
  </form>

  <ul>
    <li v-for="user in users" :key="user.id">{{ user.name }} ({{ user.email }})</li>
  </ul>
</template>
```

## 4. End-to-end types from OpenAPI

Generate TypeScript definitions from Megh's OpenAPI document:

```sh
npx openapi-typescript http://localhost:4000/docs/json -o web/types/api.d.ts
```

## 5. Running locally & deploying

```sh
# Terminal 1 — Megh API on :4000
cd api && npm run start:dev

# Terminal 2 — Nuxt on :3000
cd web && npm run dev
```

In production, point `API_ORIGIN` at your Megh service or route `/api/*` to
Megh at your reverse proxy. See [Deployment](/production/deployment).
