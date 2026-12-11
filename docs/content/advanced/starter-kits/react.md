---
title: Megh with React
description: Build a full-stack React app with Megh using Inertia.js and Fast Refresh, @react islands in Vista views, or a decoupled Vite SPA.
---

# Megh with React

Megh supports React in three ways:

1. **Integrated Inertia.js SPA** — React pages with Vite Fast Refresh and
   server-driven routing (`--inertia react`).
2. **React islands in Vista views** — embed interactive React components inside
   server-rendered `.megh.html` pages using `@react(...)`.
3. **Decoupled React SPA** (or [Next.js](/advanced/starter-kits/nextjs)) —
   separate frontend calling Megh's REST API.

## Option 1: Integrated with Inertia.js

### Create a new project

```sh
npx @meghjs/cli new myapp --inertia react
cd myapp
npm run start:dev     # Megh on :4000 + Vite Fast Refresh
```

Or add React + Inertia to an existing Megh project:

```sh
npx megh add inertia react
npm install
```

### Generate a page

```sh
npx megh make:page Users/Index   # writes frontend/pages/Users/Index.tsx
```

### Server controller & React page

::: code-group
```ts [src/controllers/users.controller.ts]
import { Body, Controller, Get, Post, Results } from '@meghjs/core';
import { UserService } from '../services/user.service';
import { CreateUserDto } from '../dtos/create-user.dto';

@Controller('/users')
export class UsersController {
  constructor(private readonly users: UserService) {}

  @Get('/')
  index() {
    return Results.Inertia('Users/Index', {
      users: () => this.users.all(),
    });
  }

  @Post('/')
  async store(@Body() dto: CreateUserDto) {
    await this.users.create(dto);
    return Results.Redirect('/users');
  }
}
```

```tsx [frontend/pages/Users/Index.tsx]
import { useForm } from '@inertiajs/react';

type Props = { users: { id: number; name: string; email: string }[] };

export default function UsersIndex({ users }: Props) {
  const { data, setData, post, processing, errors, reset } = useForm({
    name: '',
    email: '',
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    post('/users', { onSuccess: () => reset() });
  }

  return (
    <>
      <form onSubmit={submit}>
        <input
          value={data.name}
          onChange={(e) => setData('name', e.target.value)}
          placeholder="Name"
        />
        {errors.name && <span>{errors.name}</span>}

        <input
          type="email"
          value={data.email}
          onChange={(e) => setData('email', e.target.value)}
          placeholder="Email"
        />
        {errors.email && <span>{errors.email}</span>}

        <button disabled={processing}>Add user</button>
      </form>

      <ul>
        {users.map((u) => (
          <li key={u.id}>{u.name} — {u.email}</li>
        ))}
      </ul>
    </>
  );
}
```
:::

When `frontend/app.tsx` is loaded through `@vite`, Megh automatically injects
the React Fast Refresh preamble during `megh serve` so component state is
preserved on edits.

## Option 2: `@react` islands inside Vista views

If most of your app is server-rendered HTML and only a few widgets need React,
use `--mvc` and mount components with `@react` inside `.megh.html` views. See
[Views → React islands](/advanced/views#react).

## Option 3: Decoupled React Vite SPA

For a standalone Vite + React project calling Megh over JSON, forward `/api` in
`web/vite.config.ts`:

```ts [web/vite.config.ts]
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
```

Need SSR or Server Components? See [Megh with Next.js](/advanced/starter-kits/nextjs).
