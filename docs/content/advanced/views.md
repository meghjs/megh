---
title: Views (Vista)
description: Server-rendered HTML with Vista, Megh's built-in template engine — layouts, components, slots, forms, React islands, custom directives and editor tooling.
---

# Views (Vista)

<!-- v-pre: the page shows {{ }} template syntax, which Vue would otherwise evaluate. -->

:::: v-pre

**Vista** is Megh's built-in, zero-dependency server template engine. It gives
you `{{ }}` echoes, `@if` / `@foreach` directives, layouts, partials, stacks,
reusable `<x-component>` tags with slots, and inline `@react` islands.
Templates compile to JavaScript once and are cached in memory, so every render
is a direct function call.

## Quick start

Scaffold a server-rendered Vista app with the CLI:

```sh
npx @meghjs/cli new myapp --mvc
cd myapp
npm run start:dev
```

Or add Vista to an existing Megh app:

```sh
npx megh add views
npx megh make:view pages.about          # views/pages/about.megh.html
npx megh make:view alert --component    # views/components/alert.megh.html
```

Recommended folder layout:

```
views/
├── layouts/
│   └── app.megh.html         # Base HTML shell (@yield, @stack)
├── partials/
│   └── nav.megh.html         # Shared fragments (@include)
├── components/
│   ├── alert.megh.html       # <x-alert>
│   └── form/
│       └── input.megh.html   # <x-form.input>
└── pages/
    └── home.megh.html        # Route pages (@extends)
```

View names use dots: `pages.home` resolves to `views/pages/home.megh.html`.
Paths that try to escape `root` (`../secret`) are rejected.

## Setup

Point the app at your views folder (defaults to `<cwd>/views`):

```ts [src/app.ts]
import path from "path";

app.useViews({ root: path.join(process.cwd(), "views") });
app.getViews().share("appName", "My App"); // available in every view
```

| Option      | Default                                | Meaning                                                                       |
| ----------- | -------------------------------------- | ----------------------------------------------------------------------------- |
| `root`      | `<cwd>/views`                          | Folder holding the views                                                      |
| `extension` | `.megh.html`                           | Template file extension                                                       |
| `cache`     | `false` only in `NODE_ENV=development` | `false` recompiles a file when it changes, so edits show up without a restart |
| `maxDepth`  | `100`                                  | Guard against a view including itself forever                                 |

For completion, highlighting and validation in `.megh.html` files, see
[Editor setup](#editor-setup).

## Returning a view

Return `Results.View` (or the `view` shorthand) from a controller or inline
route. Megh sends `text/html; charset=utf-8`:

```ts [src/controllers/home.controller.ts]
import { Controller, Get, Results, view } from "@meghjs/core";

@Controller("/")
export class HomeController {
  @Get("/")
  index() {
    return Results.View("pages.home", { user: { name: "Ana" }, todos });
  }

  @Get("/gone")
  gone() {
    return view("errors.404", {}, 404).header("cache-control", "no-store");
  }
}

app.mapGet("/about", () => view("pages.about"));
```

If a template throws while rendering, nothing has been sent yet, so the error
passes through the normal error handler and the client receives a 500.

::: warning Per-request data
`share()` data is global to the engine and shared across all requests. Pass
per-request values (the current user, CSRF token, page data) to `Results.View`
instead.
:::

### Rendering to a string (emails, PDFs, previews)

Render any Vista template or inline string outside an HTTP handler with
`getViewEngine()`:

```ts
import { getViewEngine } from "@meghjs/core";

const html = getViewEngine().render("emails.welcome", { user });
const inline = getViewEngine().renderString("Hi {{ name }}!", { name: "Ana" });
```

## Syntax reference {#syntax}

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
| `@csrf` `@method('PUT')`                                                                           | Hidden form inputs (`@csrf` reads `csrfToken`), see [Forms](#forms)        |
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
| `<x-slot:title>` … `</x-slot>`                                                                     | Named slot. Remaining body becomes `{{ slot }}`                            |
| `@react(props)` … `@endreact`                                                                      | React island mounted in the browser ([below](#react))                      |

A directive glued to a word is plain text, so email addresses like
`support@example.com` stay untouched: write `done @endif`, not `done@endif`.
Only registered directive names are parsed, so `@media` and `@keyframes` in CSS
stay as-is.

## Common usages

### Conditionals & safe property checks

```html
@if(user.role === 'admin')
  <span class="badge">Admin</span>
@elseif(user.role === 'editor')
  <span class="badge">Editor</span>
@else
  <span class="badge">Member</span>
@endif

@unless(account.verified)
  <p>Please verify your email address.</p>
@endunless

{{-- Safe deep check: never throws if user or user.profile is null --}}
@isset(user.profile.avatarUrl)
  <img src="{{ user.profile.avatarUrl }}" alt="{{ user.name }}">
@else
  <span class="avatar-placeholder">{{ user.name[0] }}</span>
@endisset
```

### Loops & the `loop` variable

`@foreach` works on arrays, `Map`, `Set`, iterables, and plain objects, and
provides a `loop` metadata object inside the body:

```html
@if(todos.length === 0)
  <p>No todos yet.</p>
@else
  <ul>
    @foreach(todos as todo)
      <li class="{{ loop.even ? 'bg-muted' : '' }}">
        {{ loop.iteration }} / {{ loop.count }} — {{ todo.title }}
        @if(loop.first)<small>(newest)</small>@endif
        @if(loop.last)<small>(oldest)</small>@endif
      </li>
    @endforeach
  </ul>
@endif

{{-- Iterating a plain object or Map with key => value --}}
<dl>
  @foreach(stats as label => count)
    <dt>{{ label }}</dt>
    <dd>{{ count }}</dd>
  @endforeach
</dl>
```

### Auth, sessions & gates in templates

Vista integrates directly with [Authentication](/core-concept/authentication),
[Sessions](/advanced/sessions), and [Gates](/core-concept/gates):

```html
<header>
  @auth
    <a href="/dashboard">Dashboard</a>
    <form method="post" action="/logout"><button>Log out</button></form>
  @else
    <a href="/login">Log in</a>
  @endauth
</header>

@session('status')
  <x-alert type="success">{{ value }}</x-alert>
@endsession

@can('edit-post', post)
  <a href="/posts/{{ post.id }}/edit">Edit post</a>
@endcan
```

### Passing data to client JavaScript

Use `@json(...)` to embed data safely inside `<script>` tags (it escapes `<`,
`>`, and `&` so `</script>` cannot break out), and prefix `@{{ }}` when using a
client-side template library such as Alpine.js:

```html
<script>
  window.__INITIAL_TODOS__ = @json(todos);
</script>

<div x-data="{ open: false }">
  <button @click="open = !open">Toggle</button>
  <span x-text="open ? 'Open' : 'Closed'">@{{ open }}</span>
</div>
```

## How to: Layouts, sections, partials & stacks

Layouts define the shared HTML shell. Child pages `@extends` the layout, fill
named `@section`s, and `@push` page-specific CSS or scripts into `@stack`s:

::: code-group
```html [views/layouts/app.megh.html]
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>@yield('title', appName)</title>
    @vite('frontend/app.ts')
    @stack('styles')
  </head>
  <body>
    @include('partials.nav')

    <aside>
      @section('sidebar')
        <a href="/">Home</a>
      @show
    </aside>

    <main>@yield('content')</main>

    @stack('scripts')
  </body>
</html>
```

```html [views/pages/home.megh.html]
@extends('layouts.app')

@section('title', 'Home')

{{-- Append to the layout's default sidebar using @parent --}}
@section('sidebar')
  @parent
  <a href="/todos">My Todos</a>
@endsection

@section('content')
  <h1>Hello, {{ user.name }}</h1>

  <ul>
    @foreach(todos as todo)
      @include('partials.todo-row', { todo, number: loop.iteration })
    @endforeach
  </ul>
@endsection

@push('scripts')
  <script>window.todos = @json(todos);</script>
@endpush
```

```html [views/partials/todo-row.megh.html]
<li>
  {{ number }}. {{ todo.title }}
  @if(todo.done) ✓@endif
</li>
```
:::

The child template renders first and collects its sections and pushes, then the
layout renders and `@yield`s them. Anything printed in a child outside a
`@section` or `@push` is ignored.

## How to: Reusable components & slots

Components live in `views/components/` and render in an **isolated scope** —
they only receive the attributes (props) and slots you pass in:

- **String prop:** `type="warning"` passes the string `"warning"`.
- **Dynamic JS expression prop:** `:count="todos.length"` evaluates the
  JavaScript expression.
- **Boolean prop:** `required` (with no value) passes `true`.
- **Self-closing tags:** `<x-badge label="New" />`.
- **Nested folders:** `views/components/form/input.megh.html` is used as
  `<x-form.input ... />`.
- **Slots:** The inner body is available as `{{ slot }}`; named slots use
  `<x-slot:header>...</x-slot>` (or `<x-slot name="header">...</x-slot>`).

::: code-group
```html [views/components/card.megh.html]
<section class="card {{ variant ?? '' }}">
  @isset(header)
    <header class="card-header">{{ header }}</header>
  @endisset

  <div class="card-body">{{ slot }}</div>

  @isset(footer)
    <footer class="card-footer">{{ footer }}</footer>
  @endisset
</section>
```

```html [views/components/form/input.megh.html]
<label class="field">
  <span>{{ label }}</span>
  <input
    name="{{ name }}"
    type="{{ type ?? 'text' }}"
    value="{{ value ?? '' }}"
    @if(required) required @endif
  />
  @isset(error)
    <small class="error">{{ error }}</small>
  @endisset
</label>
```

```html [views/pages/users/new.megh.html]
<x-card variant="elevated">
  <x-slot:header>
    <h2>Create user</h2>
  </x-slot>

  <form method="post" action="/users">
    @csrf
    <x-form.input name="name" label="Full name" :value="old.name" :error="errors.name" required />
    <x-form.input name="email" type="email" label="Email" :value="old.email" :error="errors.email" required />
    <button type="submit">Save</button>
  </form>

  <x-slot:footer>
    <a href="/users">Back to list</a>
  </x-slot>
</x-card>
```
:::

## How to: Forms, validation errors & flash messages {#forms}

Combine `useSession()` and `useMethodOverride()` for classic server-rendered
CRUD flows (Post / Redirect / Get):

::: code-group
```ts [src/controllers/todos.controller.ts]
import { Body, Controller, Delete, Get, Param, Post, Results, Session, MeghSession } from "@meghjs/core";
import { TodoService } from "../services/todo.service";

@Controller("/todos")
export class TodosController {
  constructor(private readonly todos: TodoService) {}

  @Get("/")
  async index(@Session() session: MeghSession) {
    return Results.View("pages.todos.index", {
      todos: await this.todos.all(),
      errors: session.get("errors") ?? {},
      old: session.get("old") ?? {},
    });
  }

  @Post("/")
  async store(@Body() body: { title?: string }, @Session() session: MeghSession) {
    const title = body.title?.trim();
    if (!title) {
      session.flash("errors", { title: "Title is required." });
      session.flash("old", body);
      return Results.Redirect("/todos");
    }

    await this.todos.create({ title });
    session.flash("status", "Todo created.");
    return Results.Redirect("/todos");
  }

  @Delete("/:id")
  async destroy(@Param("id") id: number, @Session() session: MeghSession) {
    await this.todos.remove(id);
    session.flash("status", "Todo deleted.");
    return Results.Redirect("/todos");
  }
}
```

```html [views/pages/todos/index.megh.html]
@extends('layouts.app')

@section('content')
  @session('status')
    <p class="flash">{{ value }}</p>
  @endsession

  <form method="post" action="/todos">
    @csrf
    <x-form.input name="title" label="New todo" :value="old.title" :error="errors.title" />
    <button>Add</button>
  </form>

  <ul>
    @foreach(todos as todo)
      <li>
        {{ todo.title }}
        <form method="post" action="/todos/{{ todo.id }}">
          @csrf
          @method('DELETE')
          <button>Delete</button>
        </form>
      </li>
    @endforeach
  </ul>
@endsection
```
:::

### Method override details

A browser form can only send `GET` or `POST`. Enable method override once in
`src/app.ts` to reach `@Put`, `@Patch`, and `@Delete` routes:

```ts [src/app.ts]
app.useMethodOverride();
```

The form POSTs with a hidden `_method` field, and Megh routes the request to
`@Delete('/:id')`. Only `PUT`, `PATCH` and `DELETE` are accepted, and only from
the body of a form POST (`application/x-www-form-urlencoded` or
`multipart/form-data`). A `_method` in a query string or a JSON body is ignored.

`useMethodOverride()` also parses urlencoded bodies for `@Body()`, unless you
registered a parser for that type yourself. The hidden `_method` and `_token`
fields are stripped from the parsed body so your DTO does not need to declare
them.

### File uploads in forms

For a form with a file input, add `enctype="multipart/form-data"`, call
`app.useMultipart()`, and put `@method()` **before** the file input:

```html
<form method="post" action="/todos/{{ todo.id }}" enctype="multipart/form-data">
  @csrf
  @method('PUT')
  <input name="title" value="{{ todo.title }}">
  <input name="photo" type="file" accept="image/*">
  <button>Save</button>
</form>
```

```ts
@Put('/:id')
async update(@Param('id') id: number, @Body() body: any, @UploadFile('photo') photo: MultipartFile | null) {
  const title = body.title?.value;
  // ...
}
```

To find `_method`, Megh reads only the text fields that come before the first
file (at most 64 KB), and never buffers the upload into memory. A `_method`
placed after a file input is ignored, and the request stays a `POST`.

::: info
On multipart routes `@Body()` holds the `@fastify/multipart` parts
(`body.title.value`), and DTO validation does not run. Validate the fields
yourself; [File Uploads](/advanced/file-uploads) covers saving the file.
:::

## React islands {#react}

An `@react` block holds a React component written in JSX (or TSX) inside a
Vista template. Megh compiles it once on the server, and the page gets an empty
mount element plus a `<script type="module">` that mounts the component in the
browser. The expression in `@react(...)` becomes the component's props:

```html [views/dashboard.megh.html]
@react({ todos, user: user.name })
  import { useState } from "react";

  function App({ todos, user }: { todos: Todo[]; user: string }) {
    const [q, setQ] = useState("");
    const shown = todos.filter((t) => t.title.includes(q));
    return (
      <div style={{ padding: 8 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} />
        <p>{shown.length} todos for {user}</p>
      </div>
    );
  }
@endreact
```

- The block must define a component named `App`, or `export default` one.
- `React` is available without importing it, and `import ... from "react"` works.
- The block body is not parsed as Vista syntax, so `{{ }}` is a JSX style
  object there, not an echo. Server data reaches the component only through
  props, which are serialised with the same escaping as `@json`.
- Each block is its own island with its own id. A page can have several.

Compiling JSX needs `@swc/core`:

```sh
npm install @swc/core
```

### Where React comes from

Bare imports are rewritten to URLs, like an import map. By default React 19
loads from [esm.sh](https://esm.sh). Change the URLs to self-host, and add
entries for other packages your components import:

```ts
app.useViews({
  react: {
    imports: {
      react: "/static/vendor/react.mjs",
      "react/jsx-runtime": "/static/vendor/react-jsx-runtime.mjs",
      "react-dom/client": "/static/vendor/react-dom-client.mjs",
      "canvas-confetti": "https://esm.sh/canvas-confetti@1.9.3",
    },
  },
});
```

Relative and absolute URLs (`/static/chart.js`, `https://…`) are left as they
are. Any other bare import is a compile-time error, because the browser could
not load it.

::: tip
Islands render in the browser only. The server sends an empty element, so the
content appears once the scripts load. If your Content Security Policy blocks
inline scripts, allow them for these pages, for example with a nonce.
:::

## JavaScript and CSS

Put browser code in `frontend/`, not in `views/`: `views/` holds only
`.megh.html` templates. `npx megh add vite` sets up Vite, and
`@vite('frontend/app.ts')` in a layout loads the build. See [Vite](/advanced/vite).

## Custom directives

Register custom Vista directives on `app.getViews()`. A directive handler
returns JavaScript source; append to `__out` to print and wrap values in
`__rt.escape()` to HTML-escape them:

```ts [src/app.ts]
app.getViews().directive(
  "money",
  (args) => `__out += __rt.escape(new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(${args}));`,
);
```

```html
<span>Total: @money(order.total)</span>
```

## Testing Vista views

Test templates in isolation with `ViewEngine`, or end-to-end through routes
with [`MeghTest`](/advanced/testing):

::: code-group
```ts [Unit test (ViewEngine)]
import path from "path";
import { describe, expect, it } from "vitest";
import { ViewEngine } from "@meghjs/core";

describe("Vista templates", () => {
  const views = new ViewEngine({ root: path.join(process.cwd(), "views") });

  it("renders a component with escaped content", () => {
    const html = views.renderString(
      '<x-alert type="warning">{{ msg }}</x-alert>',
      { msg: "<script>alert(1)</script>" },
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
});
```

```ts [Route test (MeghTest)]
import { afterAll, describe, expect, it } from "vitest";
import { MeghTest } from "@meghjs/core";
import { HomeController } from "./home.controller";

describe("HomeController views", () => {
  const http = MeghTest.createTestApplication({
    controllers: [HomeController],
    setup: (app) => app.useViews(),
  });

  afterAll(() => http.close());

  it("renders HTML with 200 status", async () => {
    const res = await http.get("/");
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.body).toContain("Hello");
  });
});
```
:::

## Scope

- **Includes** see the view's data plus any extra object you pass, but not
  block-local variables created inside the template. Inside a loop, pass the
  item explicitly: `@include('partials.row', { row })`.
- **Components** are isolated: they only see their props and slots.
- **Stacks** render in order. A `@push` that runs after its `@stack` has
  printed won't appear. A page pushing into its layout works because the child
  renders first.

## Errors

Errors name the template and line, with the original error in `err.cause`:

```
TemplateError: ReferenceError: nope is not defined (home:12)
Unclosed @if (home:4)
```

To inspect the generated JavaScript function for debugging, call
`compileTemplate(src).source`.

## Security

- **Templates are code.** `{{ }}` runs arbitrary JavaScript. Never compile
  templates written by users.
- **Escaping is HTML-only.** `{{ }}` is safe in element text and in quoted
  attributes. It is not safe in `href` (`javascript:` URLs; validate them),
  inside `<script>` (use `@json`), in unquoted attributes or in `style`.
- **Rendering is synchronous.** Load your data before returning the view.

## Editor setup

Megh ships editor support for `*.megh.html` Vista templates: a VS Code
extension and a Neovim plugin. Both are built from the same language server, so
they behave identically. Other editors with an LSP client can run that server
directly.

### What you get

- **Highlighting.** HTML as usual, with Vista syntax on top, including inside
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
  next to Vista syntax (`<input value="{{ x }}" |`).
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

The extension isn't on the Marketplace yet. Build it from the repository and
install the `.vsix`:

```sh
git clone https://github.com/meghjs/megh
cd megh/editors/vscode
npm install
npm run package
code --install-extension megh-templates-0.1.0.vsix
```

Open any `*.megh.html` file. The status bar should show **Megh Template** as
the language.

| Setting                | Default | Meaning                          |
| ---------------------- | ------- | -------------------------------- |
| `megh.validate.enable` | `true`  | Report Vista structure problems  |
| `megh.validate.html`   | `true`  | Also report HTML problems        |
| `megh.autoClosingTags` | `true`  | Insert `</tag>` after typing `>` |

Formatting uses your `html.format.*` settings. Run **Format Document**, or turn
on `editor.formatOnSave`.

The extension also adds:
- `{{-- --}}` comment toggling
- folding for block directives
- snippets: `@ifelse`, an `@extends` page, an `@react` island, and `form:megh`,
  `form:method` and `form:upload` forms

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
  settings = {
    validate = {
      enable = true, -- report Vista structure problems
      html = true,   -- also report HTML problems
    },
    -- HTML formatter options, as in VS Code's html.format.*
    format = { wrapLineLength = 120, wrapAttributes = 'auto' },
  },
})
```

Run `:checkhealth vim.lsp` to see that the `megh` client is attached.
`:MeghRestart` restarts the server.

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
