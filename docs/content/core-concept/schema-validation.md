---
title: Validation (Schema-based)
description: Validating request bodies, query strings, path parameters, headers and config with Zod, Valibot, ArkType or any Standard Schema library.
---

# Validation (Schema-based)

Megh's main way to validate input is a [DTO class](/core-concept/validation)
with validation decorators. If you'd rather describe input with a schema
library, you can pass a schema in place of the class. Megh accepts any
library that implements [Standard Schema](https://standardschema.dev), which
includes [Zod](https://zod.dev), [Valibot](https://valibot.dev) and
[ArkType](https://arktype.io).

Megh doesn't ship any of these libraries, so install the one you use:

```bash
npm install zod
```

You can use both styles in one app, and even on one controller.

## Validating the body

Pass the schema to `@Body()`:

```ts
import { Body, Controller, Post } from '@meghjs/core';
import { z } from 'zod';

const CreateUser = z.object({
  name: z.string().min(2),
  email: z.email(),
  tags: z.array(z.string()).default([]),
});
type CreateUser = z.infer<typeof CreateUser>;

@Controller('/users')
export class UsersController {
  @Post('/')
  create(@Body(CreateUser) body: CreateUser) {
    return body;
  }
}
```

`@Body({ schema: CreateUser })` does the same thing.

With a key, the schema validates that one field and the handler receives only
that field:

```ts
@Post('/subscribe')
subscribe(@Body('email', z.email()) email: string) { ... }
```

The handler receives the schema's **output**: coerced values, defaults filled
in, and whatever the schema does with unknown keys. Zod's `z.object()` strips
unknown keys. Use `z.strictObject()` to reject them, the way class-based DTOs
do.

A schema doesn't need decorator metadata, so it also works under tsx and
esbuild without the `{ type }` option.

## Validating the query string

The schema receives the query values as raw strings, so coerce the values
that aren't strings. (Megh skips its own guessing here, so `z.string()` still
accepts `?q=123`.)

```ts
const ListUsers = z.object({
  page: z.coerce.number().int().min(1).default(1),
  q: z.string().optional(),
});

@Get('/')
list(@Query(ListUsers) query: z.infer<typeof ListUsers>) {
  return query;
}
```

A keyed query parameter takes a schema for that one value. The schema decides
whether the value is required:

```ts
@Get('/')
list(@Query('limit', z.coerce.number().max(50).optional()) limit?: number) { ... }
```

## Validating path parameters

`@Param()` takes a schema for one parameter, or an object schema for all of
them. The values arrive as strings:

```ts
@Get('/items/:id')
find(@Param('id', z.coerce.number().int().positive()) id: number) { ... }

@Get('/orgs/:org/repos/:repo')
repo(@Param(z.object({ org: z.string().min(2), repo: z.string() })) p: RepoParams) { ... }
```

## Validating headers

`@Header()` works the same way. Header names are lowercase:

```ts
@Get('/')
list(@Header('x-tenant', z.string().min(3)) tenant: string) { ... }

@Get('/')
secure(@Header(z.object({ 'x-api-key': z.string().length(32) })) h: ApiHeaders) { ... }
```

With `z.object()`, the headers the schema doesn't name are stripped from what
the handler receives.

Schemas work on `@Body()`, `@Query()`, `@Param()` and `@Header()`. Passing one
to `@Session()` or `@AuthUser()` throws.

## Error response

A failed schema produces the same **400** response as a class-based DTO.
Paths are dotted, and each constraint is keyed by the library's issue code
(Zod's `code`, or `schema` for libraries that don't give one):

```json
{
  "code": 400,
  "status": "Error",
  "message": "Too small: expected string to have >=2 characters; Invalid email address",
  "errors": [
    { "path": "name", "constraints": { "too_small": "Too small: expected string to have >=2 characters" } },
    { "path": "email", "constraints": { "invalid_format": "Invalid email address" } }
  ]
}
```

Async refinements, such as `z.string().refine(async (v) => ...)`, are
awaited.

## OpenAPI

When the library can turn a schema into JSON Schema (Zod 4.2+ and ArkType
can, through `~standard.jsonSchema`), Megh documents the request body and the
query, path and header parameters from it. A keyed `@Body('field', schema)`
becomes a property of the request body. A schema that can't be converted, such as
`z.custom()`, is validated as usual but has no documented shape.

## Configuration

`validateEnv()` and `@AppConfig({ schema })` also take a schema. See
[Configuration](/core-concept/configuration):

```ts
import { validateEnv } from '@meghjs/core';

const env = validateEnv(
  z.object({
    PORT: z.coerce.number().int().min(1),
    DATABASE_URL: z.url(),
  }),
);
```

The schema receives every environment variable as a string and returns its
output. Config schemas must be synchronous.

## Validating by hand

```ts
import { validateSchema } from '@meghjs/core';

const { value, errors } = await validateSchema(CreateUser, input);
```

`errors` is `null` on success, or a list in the same shape as the 400
response's `errors`. `isStandardSchema(value)` tells you whether something is
a schema.

## Which one to use

Start with [class-based validation](/core-concept/validation). It's Megh's
default: one class serves as type, validator and OpenAPI schema, and it
supports `Expose`/`Exclude` for responses and
[Deriving DTOs](/core-concept/validation#deriving-dtos). Use schemas when your
team already uses Zod, or when you share schemas with a frontend.
