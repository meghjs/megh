# @meghjs/orm

![npm version](https://img.shields.io/npm/v/@meghjs/orm.svg)
![License](https://img.shields.io/npm/l/@meghjs/orm.svg)

Megh's ORM: decorator models, relations, a query builder, migrations,
seeders and factories, with column names, value types and loaded relations
checked by TypeScript. [Kysely](https://kysely.dev) runs underneath; you
never set it up.

It is a [Megh](https://meghjs.github.io) plugin. Until 0.10 it shipped inside
`@meghjs/core`.

## Install

```bash
npm install @meghjs/orm pg   # or: mysql2, better-sqlite3, tedious tarn
```

`@meghjs/core` is a peer dependency: the app and the ORM share one copy, so
install matching versions of both. Once installed, the plugin registers
itself (through the `"megh"` entry in this package's `package.json`), and
`app.useMeghORM()` is there.

## Use

```typescript
import { AutoIncrement, Column, CreatedAt, DB, HasMany, Model, PrimaryKey, Table } from "@meghjs/orm";
import { Post } from "./post.model";

@Table("users")
export class User extends Model {
  @PrimaryKey() @AutoIncrement() id?: number;
  @Column({ unique: true }) email!: string;
  @Column({ nullable: true }) name!: string | null;
  @CreatedAt() createdAt?: Date;

  @HasMany(() => Post) posts?: Post[];
}

// app.ts
app.useMeghORM(); // reads DATABASE_URL, or pass { dialect, host, ... }

const users = await User.where("email", "like", "%@acme.io").with("posts").orderBy("name").get();
const ids = await DB.table("users").where("active", true).pluck("id");
```

Migrations, seeders and factories run with the Megh CLI:

```bash
npx megh make:migration create_users_table
npx megh migrate
npx megh make:factory user
npx megh migrate --seed
```

An app with `autoloadPlugins: false` registers the plugin itself:

```typescript
import { ormPlugin } from "@meghjs/orm";

Megh.createApplication({ autoloadPlugins: false, plugins: [ormPlugin] });
```

## Upgrading from 0.9

`npx megh upgrade` moves ORM imports from `@meghjs/core` to `@meghjs/orm` and
installs the package. See
[Upgrading to 0.10](https://meghjs.github.io/getting-started/upgrading-0.10).

## Documentation

[meghjs.github.io/advanced/orm](https://meghjs.github.io/advanced/orm)

## License

MIT
