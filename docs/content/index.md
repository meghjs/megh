---
layout: home
title: Megh
titleTemplate: TypeScript-first full-stack web framework
description: "A TypeScript-first full-stack web framework built on Fastify: routing, dependency injection, validation, an ORM, auth, queues and Inertia pages, with little boilerplate."

hero:
  name: MEGH
  text: TypeScript-first full-stack web framework built on Fastify
  tagline: Routing, dependency injection, validation, an ORM, auth and queues on the server. Views, Vue, React or Svelte in the browser. Little boilerplate.
  image:
    src: /megh-logo.svg
    alt: Megh
  actions:
    - theme: brand
      text: Get Started
      link: /getting-started/introduction
    - theme: alt
      text: Quick Start
      link: /getting-started/usage
    - theme: alt
      text: GitHub
      link: https://github.com/meghjs/megh

features:
  - title: Routing, DI & validation
    details: Controllers, inline routes and features with built-in DI. Validate with DTO decorators, or with Zod, Valibot or ArkType.
    link: /core-concept/controller
    linkText: Explore the basics
  - title: Views & Inertia
    details: Render views on the server, or build Vue, React and Svelte pages with Inertia.js and Vite.
    link: /advanced/inertia
    linkText: Build full-stack
  - title: MeghORM
    details: Typed models, relations and queries for PostgreSQL, MySQL, SQLite and SQL Server, with migrations and seeders.
    link: /advanced/orm
    linkText: Explore MeghORM
  - title: Queues, messaging & realtime
    details: Background jobs, workers and events over Redis, RabbitMQ or Kafka, plus cron, mail, notifications and Socket.IO.
    link: /advanced/messaging
    linkText: Background work
  - title: Secure & observable
    details: Authentication, authorization, sessions and social sign-in, with OpenTelemetry tracing and live requests in megh monit.
    link: /core-concept/authentication
    linkText: Security & operations
  - title: Built for AI & coding agents
    details: Expose routes as LLM tools, run agents on queues, and connect Claude Code, Cursor or VS Code over MCP.
    link: /ai/mcp
    linkText: Explore AI & MCP
---

## Create an app in seconds

Megh needs **Node.js 22 or newer**. Scaffold an API, an Inertia SPA or a server-rendered app:

::: code-group
```sh [REST API]
npx @meghjs/cli new myapi
cd myapi
npm run start:dev
```

```sh [Inertia SPA]
npx @meghjs/cli new myapp --inertia        # Vue (default)
# npx @meghjs/cli new myapp --inertia react  (or svelte)
cd myapp
npm run start:dev
```

```sh [Server-rendered Views]
npx @meghjs/cli new myapp --mvc
cd myapp
npm run start:dev
```
:::

## See it in code

::: code-group
```ts [app.ts]
import { Megh } from '@meghjs/core';
import { UsersController } from './controllers/users.controller';

const app = Megh.createApplication();

app.useMeghORM();
app.useOpenApi({ info: { title: 'My API', version: '1.0.0' }, provider: 'scalar' });
app.useMonitor();
app.useControllers([UsersController]);

app.run(); // PORT from env, or :4000
```

```ts [API & Validation]
import { Controller, Get, Post, Patch, Param, Body, IsEmail, IsString } from '@meghjs/core';
import { z } from 'zod';
import { UserService } from '../services/user.service';

class CreateUserDto {
  @IsString() name!: string;
  @IsEmail() email!: string;
}

const RenameUser = z.object({ name: z.string().min(2) });

@Controller('/users')
export class UsersController {
  constructor(private readonly users: UserService) {}

  @Get('/:id')
  find(@Param('id') id: number) {
    return this.users.find(id);
  }

  @Post('/')
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto); // compiled DTO validation + whitelisting
  }

  @Patch('/:id/name')
  rename(@Param('id') id: number, @Body(RenameUser) body: z.infer<typeof RenameUser>) {
    return this.users.rename(id, body.name); // Standard Schema (Zod, Valibot, ArkType)
  }
}
```

```ts [MeghORM]
import { Model, Table, PrimaryKey, AutoIncrement, Column, CreatedAt, HasMany } from '@meghjs/orm';
import { Post } from './post.model';

@Table('users')
export class User extends Model {
  @PrimaryKey() @AutoIncrement() id?: number;
  @Column({ unique: true }) email!: string;
  @Column() name!: string;
  @CreatedAt() createdAt?: Date;
  @HasMany(() => Post) posts?: Post[];
}

// Column names, value types and loaded relations are checked by TypeScript:
const users = await User.where('email', 'like', '%@acme.io')
  .with('posts')
  .orderBy('name')
  .get();
```

```ts [Inertia & Views]
import { Controller, Get, Param, Results } from '@meghjs/core';
import { UserService } from '../services/user.service';

@Controller('/users')
export class UsersPageController {
  constructor(private readonly users: UserService) {}

  // Vue, React or Svelte SPA page via Inertia.js
  @Get('/:id')
  show(@Param('id') id: number) {
    return Results.Inertia('Users/Show', {
      user: () => this.users.find(id),
    });
  }

  // Server-rendered Megh Template view (views/users/profile.megh.html)
  @Get('/:id/profile')
  profile(@Param('id') id: number) {
    return Results.View('users.profile', { user: this.users.find(id) });
  }
}
```

```ts [Queues]
import { AppQueue, MeghQueue, JobHandler, Job, Mailer } from '@meghjs/core';
import { WelcomeMail } from '../mail/welcome.mail';

@AppQueue({ name: 'email' }) // memory in dev, Redis or RabbitMQ in production
export class EmailQueue extends MeghQueue<{ email: string }> {
  constructor(private readonly mailer: Mailer) {
    super();
  }

  @JobHandler('welcome')
  async sendWelcome(job: Job<{ email: string }>) {
    // Runs in-process or in its own process via `npx megh worker:run`
    await this.mailer.to(job.data.email).send(new WelcomeMail());
  }
}
```

```ts [AI Tools & Agents]
import { Controller, Authorized, Get, Param } from '@meghjs/core';
import { Tool, Agent, MeghAgent } from '@meghjs/ai';
import { OrderService } from '../services/order.service';

@Controller('/orders')
export class OrdersController {
  constructor(private readonly orders: OrderService) {}

  @Get('/:id')
  @Authorized()
  @Tool({ description: 'Look up an order by ID.', tags: ['orders'] })
  find(@Param('id') id: string) {
    return this.orders.find(id); // runs through auth, validation and rate limits
  }
}

@Agent({
  model: { provider: 'anthropic', id: 'claude-sonnet-5-5' },
  system: 'Triage support tickets and look up the order before answering.',
  tools: { tags: ['orders'] },
  limits: { steps: 20, tokens: 200_000, duration: '15m' },
})
export class SupportTriageAgent extends MeghAgent<{ ticketId: string }> {}
```
:::

See whole apps in the [examples](/examples), or generate a domain or sign-in with the [CLI](/cli/scaffold/).

## Packages

Install only what your app uses. Database drivers, message brokers, OpenAPI and other integrations are optional too.

| Package | Purpose | Docs |
| --- | --- | --- |
| `@meghjs/core` | The framework: HTTP, DI, auth, views, queues, mail and monitoring | [Introduction](/getting-started/introduction) |
| `@meghjs/cli` | New projects, dev server, generators, migrations and workers | [CLI](/cli/basic) |
| `@meghjs/orm` | Models, relations, migrations and seeders, on [Kysely](https://kysely.dev) | [MeghORM](/advanced/orm) |
| `@meghjs/oauth` | Social sign-in for web, single-page and mobile apps | [Social Sign-in](/advanced/oauth) |
| `@meghjs/ai` | LLM tools from your routes, and agents that run on queues | [Tools](/ai/tools) · [Agents](/ai/agents) |
| `@meghjs/mcp` | MCP server that gives coding agents the docs and your project | [MCP Server](/ai/mcp) |
| `@meghjs/data` | TypeORM and Knex integrations | [TypeORM & Knex](/advanced/database) |

Upgrading from 0.9? Read [Upgrading to 0.10](/getting-started/upgrading-0.10). Coming from Avleon? See [Moving from Avleon](/getting-started/upgrading-megh).
