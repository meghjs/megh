---
title: Megh Template
description: Server-rendered HTML with Megh Template, Megh's built-in template engine — layouts, components, slots, forms, React islands, custom directives and editor tooling.
---

# Megh Template

<!-- v-pre: the page shows {{ }} template syntax, which Vue would otherwise evaluate. -->

:::: v-pre

**Megh Template** is Megh's built-in template engine for server-rendered HTML.
Templates are `.megh.html` files: HTML with `{{ }}` to print values and
`@` directives for logic. It has no dependencies, and each template compiles
to JavaScript once, so rendering is a plain function call.

## Setup

New app:

```sh
npx @meghjs/cli new myapp --mvc
```

Existing app:

```sh
npx megh add views
```

Or turn it on yourself:

```ts [src/app.ts]
app.useViews(); // reads templates from <cwd>/views
```

A view's name is its path with dots: `pages.home` is
`views/pages/home.megh.html`.

```
views/
├── layouts/      app.megh.html       page shells
├── partials/     nav.megh.html       shared pieces
├── components/   alert.megh.html     <x-alert>
└── pages/        home.megh.html      one per page
```

Create files with the CLI:

```sh
npx megh make:view pages.about          # views/pages/about.megh.html
npx megh make:view alert --component    # views/components/alert.megh.html
```

| Option | Default | Meaning |
|---|---|---|
| `root` | `<cwd>/views` | Folder holding the views |
| `extension` | `.megh.html` | Template file extension |
| `cache` | `false` only in `NODE_ENV=development` | `false` recompiles a file when it changes, so edits show without a restart |
| `maxDepth` | `100` | Guard against a view including itself forever |

Paths that try to leave `root` (`../secret`) are rejected.

::: tip VS Code
Install the [MeghJs extension](https://marketplace.visualstudio.com/items?itemName=TareqHossain.megh-view)
for highlighting, completion and validation in `.megh.html` files. See
[Editor setup](#editor-setup) for Neovim and other editors.
:::

## Render a view

Return `Results.View(name, data)` from a route:

```ts
@Get('/')
index() {
  return Results.View('pages.home', { name: 'Ana' });
}
```

```html [views/pages/home.megh.html]
<h1>Hello, {{ name }}</h1>
```

`view()` is a shorter name for the same thing. Pass a status as the third
argument, and chain headers:

```ts
return view('errors.404', {}, 404).header('cache-control', 'no-store');
```

Inline routes work too:

```ts
app.mapGet('/about', () => view('pages.about'));
```

Megh sends `text/html; charset=utf-8`. If a template throws, nothing has been
sent yet, so the error goes through the normal error handler.

### The data object

Each key of the data object is a variable in the template:

```ts
return Results.View('pages.todos', { todos, user, filter: 'open' });
```

```html
<h1>{{ user.name }}'s todos ({{ filter }})</h1>
<p>{{ todos.length }} total</p>
```

Values can be anything JavaScript: objects, arrays, ORM models, dates,
functions. A function is called like any other: `{{ formatDate(todo.due) }}`.
The view also sees [shared data](#data-for-every-view); when both have the
same key, the view's data wins.

A view that doesn't exist throws `View "pages.todos" not found at …`. To
check first, use `getViewEngine().exists('pages.todos')`.

### Render to a string

For emails, PDFs or previews:

```ts
import { getViewEngine } from '@meghjs/core';

const html = getViewEngine().render('emails.welcome', { user });
const text = getViewEngine().renderString('Hi {{ name }}!', { name: 'Ana' });
```

## Print values

`{{ }}` prints any JavaScript expression, HTML-escaped:

```html
<p>{{ user.name }}</p>
<p>{{ items.length }} items</p>
<p>{{ price.toFixed(2) }}</p>
```

### What gets printed

| Value | Prints |
|---|---|
| `null`, `undefined`, `false` | Nothing |
| `0`, `true` | `0`, `true` |
| A string or number | The value, escaped |
| An array | Items joined with commas: `1,2,3` |
| An object | `[object Object]`: print a property instead |

A **missing property** prints nothing: `{{ user.nickname }}` is empty when
`user` has no `nickname`. A **missing variable** throws, because it's a
JavaScript `ReferenceError`: `{{ nickname }}` fails when the view wasn't
given `nickname`. Pass every variable the template uses, or check it:

```html
{{ user.nickname ?? user.name }}                          {{-- a default --}}
{{ typeof notice !== 'undefined' ? notice : '' }}         {{-- may not be passed --}}
```

### Raw HTML

`{!! !!}` prints without escaping. Use it only for HTML you trust:

```html
<div>{!! post.renderedMarkdown !!}</div>
```

### Comments and literal braces

`{{-- --}}` is a comment. It's removed before the page is sent:

```html
{{-- TODO: show the avatar --}}
```

`@` in front prints the syntax as text, for client-side libraries such as
Alpine.js:

```html
<span x-text="count">@{{ count }}</span>   {{-- prints {{ count }} --}}
```

## Conditions

```html
@if(user.isAdmin)
  <a href="/admin">Admin</a>
@elseif(user.isEditor)
  <a href="/posts">Posts</a>
@else
  <a href="/profile">Profile</a>
@endif
```

`@unless` is the opposite of `@if`:

```html
@unless(user.verified)
  <p>Please verify your email.</p>
@endunless
```

`@isset` checks that a value exists and isn't `null`. It never throws, even
when a part of the path is missing:

```html
@isset(user.profile.avatarUrl)
  <img src="@url(user.profile.avatarUrl)">
@endisset
```

## Attributes

`{{ }}` works inside attribute values:

```html
<a href="/todos/{{ todo.id }}" class="todo {{ todo.done ? 'is-done' : '' }}">{{ todo.title }}</a>
```

For attributes that are on or off, wrap them in `@if`:

```html
<input type="checkbox" name="done" @if(todo.done) checked @endif>
<option value="{{ role.id }}" @if(role.id === selected) selected @endif>{{ role.name }}</option>
<button @if(saving) disabled @endif>Save</button>
```

Always quote attribute values: escaping is only safe inside quotes. In
`title={{ name }}`, a name with a space in it can add attributes of its own.

### Links and images {#urls}

Use `@url()` in `href` and `src` when the whole URL comes from data, such as
a website in a user's profile:

```html
<a href="@url(user.website)">Website</a>
<img src="@url(user.avatarUrl)" alt="">
```

`{{ }}` isn't enough there. Escaping doesn't change `javascript:alert(1)`, so
a click would run it on your page. `@url()` prints `#` instead of a URL whose
scheme isn't `http`, `https`, `mailto` or `tel`. Relative URLs pass, and so do
`data:` URLs of PNG, GIF, JPEG, WebP and AVIF images. The output is escaped.

`@url()` doesn't check which site a link goes to. When your template writes
the start of the URL, as in `/todos/{{ todo.id }}`, `{{ }}` is fine.

## Loops

```html
<ul>
  @foreach(todos as todo)
    <li>{{ todo.title }}</li>
  @endforeach
</ul>
```

`@foreach` takes arrays, `Map`, `Set`, any iterable and plain objects. For
keys and values:

```html
@foreach(stats as label => count)
  <p>{{ label }}: {{ count }}</p>
@endforeach
```

Inside the loop, `loop` tells you where you are:

```html
@foreach(todos as todo)
  <li class="{{ loop.first ? 'top' : '' }}">{{ loop.iteration }}. {{ todo.title }}</li>
@endforeach
```

| | |
|---|---|
| `loop.index` | 0, 1, 2, … |
| `loop.iteration` | 1, 2, 3, … |
| `loop.first`, `loop.last` | First or last item |
| `loop.even`, `loop.odd` | Even or odd iteration |
| `loop.count`, `loop.remaining` | Total items, items left |
| `loop.depth`, `loop.parent` | Nesting level, the outer loop's `loop` |

Skip or stop:

```html
@foreach(users as user)
  @continue(user.hidden)
  @break(loop.iteration > 10)
  <li>{{ user.name }}</li>
@endforeach
```

Plain JavaScript loops:

```html
@for(let i = 1; i <= 5; i++)
  <span>{{ i }}</span>
@endfor

@while(queue.length)
  <p>{{ queue.shift() }}</p>
@endwhile
```

## Layouts

A layout is the page shell. `@yield` marks the places a page fills:

```html [views/layouts/app.megh.html]
<!doctype html>
<html>
  <head><title>@yield('title', 'My App')</title></head>
  <body>
    <main>@yield('content')</main>
  </body>
</html>
```

A page names its layout with `@extends` and fills it with `@section`:

```html [views/pages/home.megh.html]
@extends('layouts.app')

@section('title', 'Home')

@section('content')
  <h1>Welcome</h1>
@endsection
```

Anything in a page outside a `@section` is ignored.

`@section('title', value)` takes any expression, escaped like `{{ }}`:

```html
@section('title', 'Edit ' + post.title)
```

The page renders first and collects its sections, then the layout renders and
`@yield`s them. So a page can set the layout's title, and a layout can be
extended by any number of pages. A layout can `@extends` another layout too.

### Default content

In a layout, `@section … @show` defines content a page may replace:

```html [views/layouts/app.megh.html]
<aside>
  @section('sidebar')
    <a href="/">Home</a>
  @show
</aside>
```

A page that defines `sidebar` replaces it. Put `@parent` in it to keep the
default and add to it:

```html [views/pages/todos.megh.html]
@section('sidebar')
  @parent
  <a href="/todos">Todos</a>
@endsection
```

## Partials

`@include` renders another view in place:

```html
@include('partials.nav')
```

The partial sees the page's data. Pass extra values as a second argument:

```html
@foreach(todos as todo)
  @include('partials.todo-row', { todo })
@endforeach
```

```html [views/partials/todo-row.megh.html]
<li>{{ todo.title }}</li>
```

Variables you create inside a template, such as a loop's `todo`, aren't
passed on by themselves: pass them as shown. Including a view that doesn't
exist is an error.

## Stacks

A stack collects pieces from a page into one place in the layout, usually
scripts or styles for that page only:

```html [views/layouts/app.megh.html]
<head>
  @stack('styles')
</head>
<body>
  @yield('content')
  @stack('scripts')
</body>
```

```html [views/pages/chart.megh.html]
@push('scripts')
  <script src="/static/chart.js"></script>
@endpush
```

## Components

A component is a reusable piece with its own inputs. The file
`views/components/alert.megh.html` is the tag `<x-alert>`:

```html [views/components/alert.megh.html]
<div class="alert alert-{{ type }}">{{ slot }}</div>
```

```html
<x-alert type="success">Saved.</x-alert>
```

`{{ slot }}` is whatever you put between the tags. It's already rendered
HTML, so `{{ slot }}` prints it as it is: values inside it were escaped where
you wrote them, and aren't escaped twice.

### Props

```html
<x-badge label="New" />                  {{-- a string --}}
<x-badge :count="todos.length" />        {{-- a JavaScript expression --}}
<x-input name="email" required />        {{-- true --}}
```

A component only sees its props and slots, not the page's data. Pass what it
needs.

`{{ }}` isn't read inside a plain prop. Use `:` with an expression instead:

```html
<x-alert type="is-{{ kind }}">          {{-- ✗ type is the text "is-{{ kind }}" --}}
<x-alert :type="'is-' + kind">          {{-- ✓ --}}
```

A prop you didn't pass isn't defined at all, so check optional ones:

```html [views/components/input.megh.html]
<input name="{{ name }}" type="{{ typeof type !== 'undefined' ? type : 'text' }}">
```

### Named slots

```html [views/components/card.megh.html]
<section class="card">
  <header>{{ title }}</header>
  {{ slot }}
</section>
```

```html
<x-card>
  <x-slot:title>Your profile</x-slot>
  <p>Name, email and password.</p>
</x-card>
```

`<x-slot name="title">` works too.

### Folders

`views/components/form/input.megh.html` is `<x-form.input>`.

### Directive form

`<x-…>` tags are a shorter way to write `@component`. Both work the same:

```html
@component('card', { title: 'Your profile' })
  <p>Name, email and password.</p>
@endcomponent

@component('card')
  @slot('title') Your profile @endslot
  <p>Name, email and password.</p>
@endcomponent
```

## Logged in or not

With [authentication](/core-concept/authentication) set up. These read the
user Megh resolved for the request, not your view data, so you don't pass
anything:

```html
@auth
  <a href="/dashboard">Dashboard</a>
@else
  <a href="/login">Log in</a>
@endauth

@guest
  <a href="/register">Sign up</a>
@endguest
```

## Permissions

`@can` checks a [gate](/core-concept/gates) for the current user. Pass the
gate's name, then the gate's arguments:

```html
@can('edit-post', post)
  <a href="/posts/{{ post.id }}/edit">Edit</a>
@endcan

@cannot('delete-post', post)
  <p>You can't delete this post.</p>
@endcannot
```

## Flash messages

`@session` shows a [session](/advanced/sessions) value only when it's set
(not `null` or `undefined`). Inside, it's `value`. It reads flashed values,
which last one request, and values you stored with `session.set()`:

```ts
session.flash('status', 'Todo created.');
return Results.Redirect('/todos');
```

```html
@session('status')
  <p class="flash">{{ value }}</p>
@endsession
```

## Forms {#forms}

### CSRF token

`@csrf` adds a hidden `_token` input, which
[`app.useCsrf()`](/production/security#turn-on-csrf-protection) checks:

```html
<form method="post" action="/todos">
  @csrf
  <input name="title">
  <button>Add</button>
</form>
```

```ts [src/app.ts]
app.useSession();
app.useCsrf();
```

Put it in every form that posts to your app. The token comes from the session,
so there's nothing to pass to the view, and it works in included views and
components. `_token` is removed before your handler and its DTO see the body.
Never put `@csrf` in a form that posts to another site: it would give that site
the token.

For scripts, `csrfToken()` in a view prints the token alone; see
[Turn on CSRF protection](/production/security#turn-on-csrf-protection).
Without `useCsrf()`, `@csrf` prints the `csrfToken` you pass to the view, and
nothing checks it.

### PUT, PATCH and DELETE

Browsers only send `GET` and `POST`. Turn on method override once:

```ts [src/app.ts]
app.useMethodOverride();
```

Then `@method` sends the form to a `@Put`, `@Patch` or `@Delete` route:

```html
<form method="post" action="/todos/{{ todo.id }}">
  @method('DELETE')
  <button>Delete</button>
</form>
```

```ts
@Delete('/:id')
destroy(@Param('id') id: number) { /* ... */ }
```

Only form posts are rerouted (`application/x-www-form-urlencoded` or
`multipart/form-data`). A `_method` in a query string or a JSON body is
ignored. `useMethodOverride()` and `useSession()` both parse urlencoded bodies
for `@Body()`, unless you registered your own parser. The `_method` and
`_token` fields are removed, so your DTO doesn't need them.

### Validation errors

Flash the errors and what was typed, redirect back, and show them:

```ts
@Post('/')
store(@Body() body: { title?: string }, @Session() session: MeghSession) {
  if (!body.title?.trim()) {
    session.flash('errors', { title: 'Title is required.' });
    session.flash('old', body);
    return Results.Redirect('/todos');
  }
  // save, then redirect
}

@Get('/')
index(@Session() session: MeghSession) {
  return Results.View('pages.todos', {
    errors: session.get('errors') ?? {},
    old: session.get('old') ?? {},
  });
}
```

```html
<input name="title" value="{{ old.title ?? '' }}">
@isset(errors.title)
  <small class="error">{{ errors.title }}</small>
@endisset
```

### File uploads

Add `enctype="multipart/form-data"`, call `app.useMultipart()`, and put
`@method()` **before** the file input:

```html
<form method="post" action="/todos/{{ todo.id }}" enctype="multipart/form-data">
  @method('PUT')
  <input name="photo" type="file">
  <button>Save</button>
</form>
```

```ts
@Put('/:id')
update(@Param('id') id: number, @UploadFile('photo') photo: MultipartFile | null) { /* ... */ }
```

Megh looks for `_method` only in the text fields before the first file, and
never buffers the upload. On multipart routes, `@Body()` holds the
`@fastify/multipart` parts (`body.title.value`) and DTO validation doesn't
run. See [File Uploads](/advanced/file-uploads).

## Data for JavaScript

`@json` writes a value as JSON that is safe inside `<script>`:

```html
<script>
  window.todos = @json(todos);
</script>
```

It escapes `<`, `>` and `&`, so a `</script>` in the data can't break out.

With [`app.useSecurityHeaders()`](/production/security#add-security-headers),
which new apps call, browsers don't run inline scripts like this one. Use a
JSON block and read it from a script file:

```html
<script type="application/json" id="todos">@json(todos)</script>
<script src="/static/js/todos.js" defer></script>
```

## JavaScript in a template

`@js` runs JavaScript while rendering, for small values a page needs:

```html
@js(const total = items.reduce((sum, i) => sum + i.price, 0))
<p>Total: {{ total }}</p>
```

Longer blocks:

```html
@js
  const open = todos.filter((t) => !t.done);
  const done = todos.length - open.length;
@endjs
<p>{{ open.length }} open, {{ done }} done</p>
```

Keep real work (database calls, business rules) in your controller or
service. Rendering is synchronous, so load data before returning the view.

## Data for every view

`share()` makes a value available in every template:

```ts [src/app.ts]
app.getViews().share('appName', 'My App');
```

```html
<title>{{ appName }}</title>
```

::: warning
Shared data is the same for every request. Pass per-request values (the
current user, page data) to `Results.View` instead.
:::

## React islands {#react}

An `@react` block is a React component that runs in the browser. Megh
compiles it on the server and sends an empty element plus a script that
mounts it. The expression in `@react(...)` becomes its props:

```html
@react({ count: 0 })
  import { useState } from "react";

  function App({ count }: { count: number }) {
    const [n, setN] = useState(count);
    return <button onClick={() => setN(n + 1)}>Clicked {n} times</button>;
  }
@endreact
```

- Define a component named `App`, or `export default` one.
- `React` is available without importing it.
- The block isn't Megh Template syntax, so `{{ }}` is a JSX style object there.
  Server data reaches the component only through props, escaped like `@json`.
- A page can have several islands.

It needs `@swc/core`:

```sh
npm install @swc/core
```

### Where React comes from

React 19 loads from [esm.sh](https://esm.sh) by default. To self-host, or to
use other packages, map their names to URLs:

```ts
app.useViews({
  react: {
    imports: {
      react: '/static/vendor/react.mjs',
      'react/jsx-runtime': '/static/vendor/react-jsx-runtime.mjs',
      'react-dom/client': '/static/vendor/react-dom-client.mjs',
      'canvas-confetti': 'https://esm.sh/canvas-confetti@1.9.3',
    },
  },
});
```

URLs (`/static/chart.js`, `https://…`) are left as they are. Any other bare
import fails at compile time, because the browser couldn't load it.

::: tip
Islands render in the browser only, so their content appears once the scripts
load. They work with [`app.useSecurityHeaders()`](/production/security#add-security-headers),
which gives them a nonce. If you send your own Content Security Policy, it has
to allow inline scripts and `https://esm.sh`.
:::

## JavaScript and CSS files

Put browser code in `frontend/`; `views/` holds only templates. Files in a
static folder load with plain tags:

```html
<link rel="stylesheet" href="/static/css/app.css">
<script src="/static/js/app.js" defer></script>
```

With [Vite](/advanced/vite) (`npx megh add vite`), `@vite` prints the tags
for a built entry: its CSS, preload links and `<script type="module">`:

```html
<head>
  @vite('frontend/app.ts')
</head>
```

Several entries: `@vite('frontend/app.ts', 'frontend/admin.ts')`. It needs
`app.useVite()`, and works in pages, layouts, partials and components.

## Inertia root view

In an [Inertia](/advanced/inertia) app, `@inertia` prints the page data and
the element the frontend mounts on. It only works in the root view that
`Results.Inertia` renders:

```html [views/app.megh.html]
<body>
  @inertia
</body>
```

## Custom directives

A directive handler returns JavaScript source. Append to `__out` to print,
and wrap values in `__rt.escape()`:

```ts [src/app.ts]
app.getViews().directive(
  'money',
  (args) => `__out += __rt.escape(new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(${args}));`,
);
```

```html
<span>Total: @money(order.total)</span>
```

## Testing

Render a template directly with `ViewEngine`. `render()` takes a view name,
`renderString()` takes template source:

```ts [test/views.test.ts]
import path from 'path';
import { describe, expect, it } from 'vitest';
import { ViewEngine } from '@meghjs/core';

const views = new ViewEngine({ root: path.join(process.cwd(), 'views') });

describe('views', () => {
  it('renders the home page', () => {
    const html = views.render('pages.home', { name: 'Ana' });
    expect(html).toContain('Hello, Ana');
  });

  it('escapes user input', () => {
    const html = views.renderString('<p>{{ msg }}</p>', { msg: '<script>' });
    expect(html).toContain('&lt;script&gt;');
  });
});
```

Or test the route with [`MeghTest`](/advanced/testing):

```ts [test/home.test.ts]
import { afterAll, describe, expect, it } from 'vitest';
import { MeghTest } from '@meghjs/core';
import { HomeController } from '../src/controllers/home.controller';

describe('home page', () => {
  const http = MeghTest.createTestApplication({
    controllers: [HomeController],
    setup: (app) => app.useViews(),
  });
  afterAll(() => http.close());

  it('returns HTML', async () => {
    const res = await http.get('/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('Hello');
  });
});
```

## Good to know

- **Errors** name the template and line, with the original error in
  `err.cause`: `TemplateError: ReferenceError: nope is not defined (home:12)`.
  `compileTemplate(src).source` shows the generated JavaScript.
- **Stacks** print in order. A `@push` that runs after its `@stack` has
  printed won't show. Pages pushing into their layout work, because the page
  renders first.
- **`@` next to a word is text**, so `support@example.com` stays as it is:
  write `done @endif`, not `done@endif`. Only known directives are read, so
  `@media` and `@keyframes` in CSS are left alone.
- **Templates are code.** `{{ }}` runs JavaScript. Never compile templates
  written by users.
- **Escaping is for HTML.** `{{ }}` is safe in text and in quoted attributes.
  It isn't safe for a whole URL in `href` or `src` (use [`@url`](#urls)),
  inside `<script>` (use `@json`), in unquoted attributes, in `style`, or in
  attributes that hold code, such as `onclick`.

## Cheat sheet {#syntax}

| Syntax                                                                                             | Meaning                                                                    |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `{{ expr }}`                                                                                       | Echo, HTML-escaped. `expr` is any JavaScript expression                    |
| `{!! expr !!}`                                                                                     | Echo raw (unescaped). Only use on trusted HTML                             |
| `{{-- comment --}}`                                                                                | Stripped at compile time, including tags inside it                         |
| `@{{ x }}` / `@@if`                                                                                | Literal `{{ x }}` / `@if` (useful with Alpine.js or inline client scripts) |
| `@if(c)` `@elseif(c)` `@else` `@endif`                                                             | Conditionals                                                               |
| `@unless(c)` … `@endunless`                                                                        | Negated conditional (`if (!c)`)                                            |
| `@isset(a.b.c)` … `@endisset`                                                                      | True if the path exists and isn't `null`/`undefined`. Never throws         |
| `@foreach(items as item)` / `@foreach(obj as key => value)`                                        | Arrays, Maps, Sets, iterables and plain objects                            |
| `loop.index` `.iteration` `.first` `.last` `.count` `.remaining` `.even` `.odd` `.depth` `.parent` | Loop metadata inside `@foreach`                                            |
| `@for(let i = 0; i < 3; i++)` … `@endfor`, `@while(c)` … `@endwhile`                               | Plain JS loops                                                             |
| `@break` `@continue` / `@break(cond)` `@continue(cond)`                                            | Loop control                                                               |
| `@js(const x = 1)` / `@js … @endjs`                                                                | Inline JavaScript block                                                    |
| `@json(value)`                                                                                     | Escaped JSON safe inside `<script>`                                        |
| `@url(value)`                                                                                      | URL for `href` or `src`; `#` if its scheme could run code                  |
| `@csrf` `@method('PUT')`                                                                           | Hidden form inputs (`@csrf` needs `useCsrf()`), see [Forms](#forms)        |
| `@auth` … `@else` … `@endauth` / `@guest` … `@endguest`                                            | Logged in or not, per `useAuthentication()`                                |
| `@session('status')` … `{{ value }}` … `@endsession`                                               | Flashed or stored session value, only when set                             |
| `@can('edit-post', post)` … `@else` … `@endcan` / `@cannot(...)` … `@endcannot`                    | Permission checks with [gates](/core-concept/gates)                        |
| `@include('partials.nav', { extra })`                                                              | Render another template                                                    |
| `@extends('layouts.app')`                                                                          | Inherit a layout                                                           |
| `@section('name')` … `@endsection` / `@section('title', 'Home')`                                   | Define a section                                                           |
| `@yield('name', 'default')`                                                                        | Print a section                                                            |
| `@section('sidebar')` … `@show`                                                                    | Define a default section and print it immediately (in layouts)             |
| `@parent`                                                                                          | Inside a child section: keep the layout's default content                  |
| `@push('scripts')` … `@endpush` / `@stack('scripts')`                                              | Append content to a named stack                                            |
| `<x-alert type="error" :count="n">` … `</x-alert>`                                                 | Component (`views/components/alert.megh.html`)                             |
| `@component('alert', { type })` … `@slot('title')` … `@endslot` … `@endcomponent` | Directive form of `<x-alert>` and `<x-slot:title>` |
| `@vite('frontend/app.ts')`                                                                         | Tags for a Vite entry ([Vite](/advanced/vite))                             |
| `@inertia`                                                                                         | Inertia page data and mount element, root view only                        |
| `<x-slot:title>` … `</x-slot>`                                                                     | Named slot. Remaining body becomes `{{ slot }}`                            |
| `@react(props)` … `@endreact`                                                                      | React island mounted in the browser ([below](#react))                      |

## Editor setup

Megh ships editor support for `*.megh.html` templates: the
[MeghJs extension](https://marketplace.visualstudio.com/items?itemName=TareqHossain.megh-view)
for VS Code and a Neovim plugin. Both are built from the same language server, so
they behave identically. Other editors with an LSP client can run that server
directly.

### What you get

- **Highlighting.** HTML as usual, with template syntax on top, including inside
  attribute values and `<script>`. `{{ }}`, `{!! !!}`, directive arguments and
  `@js` are highlighted as JavaScript, and `@react … @endreact` as JSX.
- **Directive completion.** Type `@` to list every directive with its docs. A
  block directive on its own line is inserted with its arguments and its
  closing tag:

  ```html
  @foreach(items as item)
    |
  @endforeach
  ```

  Inside an open block, its closer comes first (`@endforeach` inside a
  `@foreach`). `@else` and `@elseif` are only offered where they're allowed.
- **HTML completion.** Tags, attributes and values, with VS Code's HTML data,
  next to template syntax (`<input value="{{ x }}" |`).
- **Components.** `<x-` lists the components in the nearest `components/`
  folder, with their props as attributes.
- **View variables.** Inside `{{ }}` and directive arguments you get the
  view's variables. They're read from:
  - `view('todos.show', { todo })` and `Results.View(...)` calls in your app
    code
  - `share()` data
  - for a layout or partial, the views that `@extends` or `@include` it
  - `@foreach` locals and `loop`

  After `todo.`, you get the properties other templates read from `todo`.
- **Names.** View names in `@include('` and `@extends('`, component names,
  and section names in `@section('` and `@yield('`.
- **Hover.** Directive docs, where a variable comes from
  (`todo: view data, todo.controller.ts:110`), and HTML and component docs.
- **Formatting.** HTML formatting with block directives indented like
  elements. A template with an unclosed construct is left as it is.
- **Validation**, as you type:
  - Errors, as the engine would throw them: an unclosed `{{` or `@if(`, `@if`
    without `@endif`, blocks closed in the wrong order, `@else` outside a
    block.
  - Warnings for HTML: unclosed tags, duplicate attributes, an `<x-...>` with
    no component file.

### VS Code

Install **MeghJs** from the
[Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=TareqHossain.megh-view):
open the Extensions view (`Ctrl+Shift+X`, or `Cmd+Shift+X` on macOS), search
for `MeghJs`, and click **Install**. Or from a terminal:

```sh
code --install-extension TareqHossain.megh-view
```

Open any `*.megh.html` file. The status bar should show **Megh Template** as
the language.

| Setting                | Default | Meaning                          |
| ---------------------- | ------- | -------------------------------- |
| `megh.validate.enable` | `true`  | Report template structure problems |
| `megh.validate.html`   | `true`  | Also report HTML problems        |
| `megh.autoClosingTags` | `true`  | Insert `</tag>` after typing `>` |

Formatting uses your `html.format.*` settings. Run **Format Document**, or turn
on `editor.formatOnSave`.

The extension also adds:
- `{{-- --}}` comment toggling
- folding for block directives
- snippets: `@ifelse`, an `@extends` page, an `@react` island, and `form:megh`,
  `form:method` and `form:upload` forms
- [TypeScript snippets](#typescript-snippets)

::: tip Emmet
Emmet is off in templates, because it would also suggest abbreviations inside
`{{ }}`. To turn it on anyway, add this to your settings:

```json
"emmet.includeLanguages": { "megh": "html" }
```
:::

### Neovim

Needs Neovim 0.10 or later and Node.js. With
[lazy.nvim](https://github.com/folke/lazy.nvim) (and LazyVim), for example in
`lua/plugins/megh.lua`:

```lua
return {
  'meghjs/megh.nvim',
  opts = {},
}
```

Without a plugin manager, clone `https://github.com/meghjs/megh.nvim` and add:

```lua
vim.opt.rtp:prepend('/path/to/megh.nvim')
require('megh').setup()
```

The language server is bundled with the plugin and runs with `node`, so there
is nothing to build. Completion goes through Neovim's LSP client: `<C-x><C-o>`
works out of the box, and nvim-cmp and blink.cmp pick it up as an LSP source.
`K` shows hover docs, `:lua vim.lsp.buf.format()` formats, `gc` comments with
`{{-- --}}`, and `%` jumps between `@if`, `@else` and `@endif` (with matchit).

```lua
require('megh').setup({
  -- Insert </tag> after typing > or </.
  auto_close_tags = true,
  -- Offer the megh-* snippets in TypeScript files.
  snippets = true,
  settings = {
    validate = {
      enable = true, -- report template structure problems
      html = true,   -- also report HTML problems
    },
    -- HTML formatter options, as in VS Code's html.format.*
    format = { wrapLineLength = 120, wrapAttributes = 'auto' },
  },
})
```

The template snippets listed for VS Code come through completion too, and so do
the [TypeScript snippets](#typescript-snippets). No snippet plugin is needed.
With plain `<C-x><C-o>`, snippets expand on Neovim 0.11 or later.

Run `:checkhealth vim.lsp` to see that the `megh` client is attached.
`:MeghRestart` restarts the server.

### TypeScript snippets

In `.ts` files, type `megh-` at the start of a line and pick one from the
completion list. `Tab` moves to the next name to fill in.

| Snippets | Insert |
| --- | --- |
| `megh-controller`, `megh-resource`, `megh-service`, `megh-dto` | A controller, a REST controller, a service, a request body |
| `megh-get`, `megh-post`, `megh-put`, `megh-delete`, `megh-inject` | A route, or a constructor that injects a service |
| `megh-middleware`, `megh-interceptor`, `megh-filter`, `megh-config`, `megh-feature` | The class or file of that name |
| `megh-event`, `megh-listener`, `megh-queue`, `megh-task`, `megh-mail`, `megh-notification` | Events, background work and messages |
| `megh-model`, `megh-migration`, `megh-seeder` | Megh ORM files |
| `megh-test` | An HTTP test of a controller |

The snippets use the names in Megh 0.11. On an older version,
`megh-middleware`, `megh-interceptor`, `megh-listener` and `megh-queue` don't
compile. Neovim offers them only in projects with a `@meghjs/` package in
`package.json`. To create files with their tests, use the
[generators](/cli/generators).

### Other editors

Any editor with an LSP client can run the Megh language server. It's a single
file, `editors/neovim/server/megh-language-server.js` in the repository, that
speaks LSP over stdio:

```sh
node /path/to/megh-language-server.js --stdio
```

- Start it for `*.megh.html` files, with your workspace folder as the root.
  It finds the `views/` folder and your app code from there.
- Settings go in `initializationOptions`, or in `workspace/didChangeConfiguration`,
  under a `megh` key:

  ```json
  {
    "megh": {
      "validate": { "enable": true, "html": true },
      "format": { "wrapLineLength": 120 }
    }
  }
  ```

The server provides completion (with snippets), hover, formatting and
diagnostics. Highlighting isn't part of LSP. Use the TextMate grammar in
`editors/vscode/syntaxes/` if your editor supports TextMate grammars;
otherwise HTML highlighting is a reasonable fallback.

### Limits

- Variables come from `view('name', { ... })` calls that pass an object
  literal. Data built elsewhere (`view('x', data)`) isn't seen.
- There are no types. `todo.` offers the properties other templates use, not
  the ones your `Todo` type declares.
- Validation doesn't type-check expressions or report undefined variables.
- Directives you add with `engine.directive()` are highlighted when written
  with parentheses (`@money(x)`), but aren't in completion.

Report editor problems on
[GitHub](https://github.com/meghjs/megh/issues). The editor source is in
`editors/` in the repository.

::::
