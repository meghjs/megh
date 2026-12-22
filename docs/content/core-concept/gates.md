---
title: Gates
description: Object-level and view-level permission checks with sync and async gates, @can directives and per-app isolation.
---

# Gates

<!-- v-pre: the page shows {{ }} template syntax, which Vue would otherwise evaluate. -->

:::: v-pre

Route-level [authorization](/core-concept/authorization) (`@Authorized`) runs
before your handler executes, so it checks roles, scopes or claims on the user.
**Gates** check permissions on a specific resource once you have loaded it —
for example, whether the current user owns a post or administers a team.

A gate is defined once and works everywhere: controllers, services,
[Megh Template views](/advanced/views), and background workers.

## Defining gates

Register gates on the application with `app.defineGate(name, check)`. The check
receives the authenticated user from
[`useAuthentication()`](/core-concept/authentication), followed by whatever
arguments you pass when evaluating the gate:

```ts [src/auth/gates.ts]
import type { MeghApplication } from '@meghjs/core';
import type { Post } from '../models/post.model';
import type { User } from '../models/user.model';
import { TeamMember } from '../models/team-member.model';

export function registerGates(app: MeghApplication) {
  // Synchronous gate: works in controllers, services AND views (@can)
  app.defineGate('edit-post', (user: User, post: Post) =>
    user.role === 'admin' || user.id === post.authorId,
  );

  app.defineGate('delete-comment', (user: User, comment: { authorId: number }, post: Post) =>
    user.id === comment.authorId || user.id === post.authorId,
  );

  // Asynchronous gate: works with allowsAsync / deniesAsync / authorizeAsync
  app.defineGate('manage-team', async (user: User, teamId: number) => {
    const member = await TeamMember.where('user_id', user.id)
      .where('team_id', teamId)
      .first();
    return member?.role === 'admin';
  });
}
```

Call `registerGates(app)` in `src/app.ts` before `app.run()`:

```ts [src/app.ts]
import { Megh } from '@meghjs/core';
import { registerGates } from './auth/gates';

const app = Megh.createApplication();
registerGates(app);
```

Rules for gate checks:

- **Guests are denied automatically.** If no user is authenticated
  (`requestContext.user == null`), the check function is never called and the
  gate evaluates to `false`.
- **Strict boolean result.** Only returning `true` allows; `false` (or any
  other value) denies.
- **Unique names per app.** Defining two gates with the same name on the same
  `MeghApplication` throws at startup.

## Checking gates in controllers and services

Use the exported `gate` helper, or inject `Gate` through
[dependency injection](/core-concept/dependency-injection):

```ts [src/controllers/posts.controller.ts]
import { Body, Controller, Delete, Gate, Param, Patch, gate } from '@meghjs/core';
import { PostService } from '../services/post.service';
import { UpdatePostDto } from '../dtos/update-post.dto';

@Controller('/posts')
export class PostsController {
  constructor(
    private readonly posts: PostService,
    private readonly gates: Gate, // injectable, or use the `gate` export
  ) {}

  @Patch('/:id')
  async update(@Param('id') id: number, @Body() body: UpdatePostDto) {
    const post = await this.posts.findOrFail(id);

    // Sync gate: throws 401 for a guest, 403 when denied
    this.gates.authorize('edit-post', post);

    return this.posts.update(id, body);
  }

  @Delete('/:id')
  async remove(@Param('id') id: number) {
    const post = await this.posts.findOrFail(id);

    // Async gate: awaits database/service checks, throws 401 or 403
    await gate.authorizeAsync('manage-team', post.teamId);

    return this.posts.remove(id);
  }
}
```

### Gate API

| Method | Sync / Async | Behaviour |
| --- | --- | --- |
| `gate.allows(name, ...args)` | Sync | Returns `true` if the current user passes; `false` for guests or denied users |
| `gate.denies(name, ...args)` | Sync | Opposite of `allows()` |
| `gate.authorize(name, ...args)` | Sync | Throws `UnauthorizedException` (401) for a guest or `ForbiddenException` (403) when denied |
| `gate.allowsAsync(name, ...args)` | Async | Awaits sync or async gates and returns `Promise<boolean>` |
| `gate.deniesAsync(name, ...args)` | Async | Opposite of `allowsAsync()` |
| `gate.authorizeAsync(name, ...args)` | Async | Awaits sync or async gates; throws 401 or 403 when denied |
| `gate.forUser(user)` | Both | Returns an object with all six methods above bound to `user` |
| `gate.has(name)` | Sync | `true` if a gate with `name` is defined on the active app |

::: warning Async gates in sync calls
Calling `gate.allows()`, `gate.denies()`, `gate.authorize()`, or `@can` on an
`async` gate throws an error because synchronous checks (and Megh Template views)
cannot await a Promise. Use `allowsAsync()` / `authorizeAsync()` in controllers
and services, or pre-load the required data before rendering a view.
:::

## In Megh Template views

Use `@can` and `@cannot` in `.megh.html` templates to show or hide UI elements
for the current request's user:

```html [views/posts/show.megh.html]
<article>
  <h1>{{ post.title }}</h1>

  @can('edit-post', post)
    <a href="/posts/{{ post.id }}/edit">Edit post</a>
  @else
    <span class="muted">Read only</span>
  @endcan

  @cannot('edit-post', post)
    <a href="/posts/{{ post.id }}/report">Report</a>
  @endcannot
</article>
```

Because views render synchronously, gates used with `@can` / `@cannot` must be
synchronous. Load any relations the gate needs (such as `post.team` or the
user's roles) in the controller before returning `Results.View(...)`.

## Checking another user (`forUser`)

In queue workers, scheduled tasks, notifications, or admin screens where there
is no HTTP request (or where you want to check permissions for a different
user), use `forUser(user)`:

```ts
if (await app.gate.forUser(recipient).allowsAsync('manage-team', team.id)) {
  await this.mailer.to(recipient.email).send(new TeamAlertMail(team));
}
```

`forUser(user)` exposes all six methods: `allows`, `denies`, `authorize`,
`allowsAsync`, `deniesAsync`, and `authorizeAsync`.

## Per-application isolation (`app.gate`)

Gates are stored on the `MeghApplication` instance, not in a shared global map:

- During an HTTP request, `gate` and injected `Gate` automatically read the
  registry attached to that request's `MeghApplication`. Two Megh apps running
  in the same process (or parallel test suites) never collide, even if both
  define a gate with the same name.
- Outside an HTTP request (such as a CLI script, queue worker, or unit test),
  call `app.gate` directly to target a specific application's registry:

```ts
app.gate.forUser(user).allows('edit-post', post);
await app.gate.forUser(user).allowsAsync('manage-team', team.id);
```

## Policies

A policy is the set of gates for one model. `npx megh make:policy Post` writes
one to `src/policies/post.policy.ts`, with a spec:

```ts
export const postPolicy = {
  view: (_user: Actor, _post: PostRecord): boolean => true,
  create: (_user: Actor): boolean => true,
  update: (user: Actor, post: PostRecord): boolean => user.id === post.user_id,
  delete: (user: Actor, post: PostRecord): boolean => user.id === post.user_id,
};

export function registerPostPolicy(app: MeghApplication): void {
  app.defineGate('view-post', postPolicy.view);
  app.defineGate('create-post', postPolicy.create);
  app.defineGate('update-post', postPolicy.update);
  app.defineGate('delete-post', postPolicy.delete);
}
```

Call `registerPostPolicy(app)` in `src/app.ts`, then check
`gate.authorize('update-post', post)`. For a single gate, use
`npx megh make:gate EditPost`.

## Testing gates

Test gates directly with `app.gate.forUser(...)` or inside a simulated request
context with `requestContext.run()`:

```ts [src/auth/gates.spec.ts]
import { describe, expect, it } from 'vitest';
import { Megh, requestContext } from '@meghjs/core';
import { registerGates } from './gates';

describe('gates', () => {
  it('allows authors and admins to edit posts', () => {
    const app = Megh.createApplication();
    registerGates(app);

    const post = { id: 1, authorId: 2 };
    const admin = { id: 1, role: 'admin' };
    const author = { id: 2, role: 'member' };
    const stranger = { id: 3, role: 'member' };

    expect(app.gate.forUser(admin).allows('edit-post', post)).toBe(true);
    expect(app.gate.forUser(author).allows('edit-post', post)).toBe(true);
    expect(app.gate.forUser(stranger).denies('edit-post', post)).toBe(true);
    expect(app.gate.forUser(null).allows('edit-post', post)).toBe(false);

    // Or test code that reads the current request's user:
    const ok = requestContext.run(
      () => app.gate.allows('edit-post', post),
      { user: author },
    );
    expect(ok).toBe(true);
  });
});
```

To test controller responses end-to-end (`401` / `403` / `200`), use
[MeghTest](/advanced/testing) with your authentication handler registered.

::::
