---
title: Megh with Vue
description: Build a full-stack Vue 3 app with Megh using the built-in Inertia.js starter kit or a decoupled Vite SPA.
---

# Megh with Vue

Vue is Megh's default [Inertia.js](/advanced/inertia) starter kit. One command
creates a single full-stack project with Vite hot module replacement, session
auth support, and server-driven routing.

## Option 1: Integrated with Inertia.js (Recommended)

### Create a new project

```sh
npx @meghjs/cli new myapp --inertia
cd myapp
npm run start:dev     # Megh on :4000 + Vite HMR
```

Or add Vue + Inertia to an existing Megh app:

```sh
npx megh add inertia
npm install
```

### Generate a page

```sh
npx megh make:page Users/Index   # writes frontend/pages/Users/Index.vue
```

### Server controller & Vue page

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

```vue [frontend/pages/Users/Index.vue]
<script setup lang="ts">
import { useForm } from '@inertiajs/vue3';

defineProps<{ users: { id: number; name: string; email: string }[] }>();

const form = useForm({ name: '', email: '' });
const submit = () => form.post('/users', { onSuccess: () => form.reset() });
</script>

<template>
  <form @submit.prevent="submit">
    <input v-model="form.name" placeholder="Name" />
    <span v-if="form.errors.name">{{ form.errors.name }}</span>

    <input v-model="form.email" type="email" placeholder="Email" />
    <span v-if="form.errors.email">{{ form.errors.email }}</span>

    <button :disabled="form.processing">Add user</button>
  </form>

  <ul>
    <li v-for="u in users" :key="u.id">{{ u.name }} — {{ u.email }}</li>
  </ul>
</template>
```
:::

Validation errors from `CreateUserDto` are flashed to the session and returned
automatically in `form.errors`.

### Complete sample

See [`samples/inertia-vue`](https://github.com/meghjs/megh/tree/main/samples/inertia-vue)
for a full app showing shared props, flash messages, partial reloads, and
end-to-end tests.

## Option 2: Decoupled Vue Vite SPA

If you prefer a separate `create-vue` SPA calling Megh over JSON, configure
Vite's dev proxy to forward `/api` to Megh:

```ts [web/vite.config.ts]
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
```

On Megh, call `app.setGlobalPrefix('/api')` and `app.useCors({ origin: process.env.FRONTEND_URL, credentials: true })`.
See [Starter Kits → Overview](/advanced/starter-kits/#shared-backend-checklist-for-decoupled-frontends)
and [Megh with Nuxt](/advanced/starter-kits/nuxt) if you need SSR.
