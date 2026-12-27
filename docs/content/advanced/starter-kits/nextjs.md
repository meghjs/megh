---
title: Megh with Next.js
description: Pair a Next.js App Router frontend with a Megh TypeScript API using rewrites, Server Component cookie forwarding, authentication and OpenAPI types.
---

# Megh with Next.js

Megh makes a fast, structured backend for **Next.js (App Router)**: Megh owns
your REST API, validation, MeghORM database layer, queues, scheduling, and
OpenAPI docs, while Next.js handles SSR, Server Components, and React UI.

## Project layout

Keep Megh and Next.js in sibling folders (or a workspace monorepo):

```
myapp/
├── api/          # Megh backend (:4000)
└── web/          # Next.js App Router frontend (:3000)
```

```sh
mkdir myapp && cd myapp
npx @meghjs/cli new api
npx create-next-app@latest web --ts --app
```

## 1. Configure Megh (`api/`)

Prefix all API routes under `/api`, enable CORS for your Next.js origin, and
turn on OpenAPI docs:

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

Need authentication right away? Scaffold JWT + RBAC in one command:

```sh
cd api
npx megh sc:auth --strategy jwt --roles multiple --permissions
```

## 2. Proxy `/api` in Next.js (`web/`)

Adding `rewrites()` in `next.config.ts` lets Client Components call relative
`/api/...` paths on Next.js's own origin — no CORS preflights in the browser,
and `HttpOnly` auth cookies stay first-party:

```ts [web/next.config.ts]
import type { NextConfig } from 'next';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${API_ORIGIN}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
```

## 3. Server Component & Server Action fetch helper

In Next.js Server Components and Server Actions, forward the visitor's incoming
cookies (or `Authorization` token stored in an `HttpOnly` cookie) to Megh:

<!-- no-check: frontend types -->
```ts [web/src/lib/api.server.ts]
import { cookies } from 'next/headers';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

export async function apiServerFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const cookieStore = await cookies();
  const token = cookieStore.get('access_token')?.value;

  const res = await fetch(`${API_ORIGIN}/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      cookie: cookieStore.toString(),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Megh API ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}
```

Use it directly in a Server Component:

```tsx [web/src/app/users/page.tsx]
import { apiServerFetch } from '@/lib/api.server';

type User = { id: number; name: string; email: string };

export default async function UsersPage() {
  const users = await apiServerFetch<User[]>('/users');

  return (
    <ul>
      {users.map((u) => (
        <li key={u.id}>{u.name} ({u.email})</li>
      ))}
    </ul>
  );
}
```

## 4. Client Components

From `'use client'` components, call the rewritten `/api/...` path directly:

```tsx [web/src/components/CreateUserForm.tsx]
'use client';

import { useState } from 'react';

export function CreateUserForm() {
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);

    const res = await fetch('/api/users', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: form.get('name'),
        email: form.get('email'),
      }),
    });

    if (!res.ok) {
      const body = await res.json();
      setError(body.message ?? 'Request failed');
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <input name="name" placeholder="Name" required />
      <input name="email" type="email" placeholder="Email" required />
      {error && <p>{error}</p>}
      <button type="submit">Create</button>
    </form>
  );
}
```

## 5. End-to-end types from OpenAPI

Generate TypeScript types directly from Megh's live OpenAPI spec and pair them
with `openapi-fetch`:

```sh
npx openapi-typescript http://localhost:4000/docs/json -o web/src/types/api.d.ts
```

## 6. Running locally & deploying

```sh
# Terminal 1 — Megh API on :4000
cd api && npm run start:dev

# Terminal 2 — Next.js on :3000
cd web && npm run dev
```

In production, set `API_ORIGIN` to Megh's internal URL (for example
`http://api:4000` in Docker Compose or Kubernetes) or route `/api/*` to Megh
and `/*` to Next.js at your reverse proxy. See [Deployment](/production/deployment).
