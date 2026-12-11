---
title: Megh with Svelte
description: Build a full-stack Svelte app with Megh using the built-in Inertia.js starter kit or pair SvelteKit with a Megh API.
---

# Megh with Svelte

Build full-stack Svelte apps directly inside Megh using the built-in
[Inertia.js](/advanced/inertia) starter kit, or pair a standalone SvelteKit app
with a Megh REST API.

## Option 1: Integrated with Inertia.js (Recommended)

### Create a new project

```sh
npx @meghjs/cli new myapp --inertia svelte
cd myapp
npm run start:dev     # Megh on :4000 + Vite HMR
```

Or add Svelte + Inertia to an existing Megh project:

```sh
npx megh add inertia svelte
npm install
```

### Generate a page

```sh
npx megh make:page Users/Index   # writes frontend/pages/Users/Index.svelte
```

### Server controller & Svelte page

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

```svelte [frontend/pages/Users/Index.svelte]
<script lang="ts">
  import { useForm } from '@inertiajs/svelte';

  let { users }: { users: { id: number; name: string; email: string }[] } = $props();

  const form = useForm({ name: '', email: '' });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    $form.post('/users', { onSuccess: () => $form.reset() });
  }
</script>

<form onsubmit={submit}>
  <input bind:value={$form.name} placeholder="Name" />
  {#if $form.errors.name}<span>{$form.errors.name}</span>{/if}

  <input type="email" bind:value={$form.email} placeholder="Email" />
  {#if $form.errors.email}<span>{$form.errors.email}</span>{/if}

  <button disabled={$form.processing}>Add user</button>
</form>

<ul>
  {#each users as u (u.id)}
    <li>{u.name} — {u.email}</li>
  {/each}
</ul>
```
:::

## Option 2: Decoupled SvelteKit + Megh API

Keep SvelteKit and Megh in sibling folders (`api/` and `web/`):

```sh
mkdir myapp && cd myapp
npx @meghjs/cli new api
npx sv create web
```

Proxy `/api` in SvelteKit's `vite.config.ts` during development, and forward
cookies from `load` functions via `event.fetch`:

::: code-group
```ts [web/vite.config.ts]
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
```

```ts [web/src/routes/users/+page.server.ts]
import type { PageServerLoad } from './$types';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

export const load: PageServerLoad = async ({ cookies, fetch }) => {
  const res = await fetch(`${API_ORIGIN}/api/users`, {
    headers: { cookie: cookies.getAll().map((c) => `${c.name}=${c.value}`).join('; ') },
  });
  return { users: await res.json() };
};
```
:::

See [Starter Kits → Overview](/advanced/starter-kits/#shared-backend-checklist-for-decoupled-frontends)
for CORS, JWT scaffolding, OpenAPI type generation, and single-origin
deployment.
