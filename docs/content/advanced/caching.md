---
title: Caching
description: In-memory and Redis caching with tags.
---

# Caching

Enable the cache on the app. It is in-memory by default:

```ts [app.ts]
app.useCache({ provider: 'memory' });
```

For Redis, install the client (`npm install @redis/client`) and pass
connection options. Megh opens the connection on first use and closes it on
shutdown:

```ts
app.useCache({
  provider: 'redis',
  redis: { url: process.env.REDIS_URL }, // redis:// or rediss://
});
```

`redis` also takes `host`, `port` (default `127.0.0.1:6379`), `username`,
`password`, `db` and `tls`.

## Using the cache

Inject `CacheManager`. `set` takes a key, a value, a TTL in seconds, and
optional tags:

```ts [services/users.service.ts]
import { AppService, CacheManager } from '@meghjs/core';
import type { UpdateInput } from '@meghjs/orm';
import { User } from '../models/user.model';

@AppService
export class UsersService {
  constructor(private readonly cache: CacheManager) {}

  async findAll() {
    const cached = await this.cache.get<User[]>('users:all');
    if (cached) return cached;

    const users = await User.query().orderBy('id').get();
    await this.cache.set('users:all', users, 3600, ['users']);
    return users;
  }

  async update(id: number, changes: UpdateInput<User>) {
    const user = await User.findOrFail(id);
    await user.fill(changes).save();
    await this.cache.invalidateTags('users'); // drops every key tagged 'users'
  }
}
```

## Expiry

- A TTL of `0` or less means the entry never expires.
- The memory store drops expired entries when they are read, and in a
  background sweep every 60 seconds. The sweep does not keep the process alive.
- The memory store keeps at most **10000** entries. Past that, the least
  recently used entry is dropped, so keys built from user input (a search
  term, a query string) can't grow memory without bound. Change it with
  `maxEntries`; `Infinity` turns the limit off:

  ```ts
  app.useCache({ provider: 'memory', maxEntries: 50_000 });
  ```

  The limit counts entries, not bytes: give large values a TTL, or use Redis.
- In Redis, tag sets expire no earlier than the longest-lived key they track.

## Instances

The `CacheManager` registered by `useCache` is a singleton shared through
dependency injection. `new CacheManager(options)` creates an independent store,
which is useful in tests:

```ts
const cache = new CacheManager({ provider: 'memory', sweepIntervalMs: 1000 });
cache.sweep();         // remove expired entries now; returns how many
await cache.close();   // stop the sweep timer and release resources
```

Call `await CacheManager.close()` on shutdown to close every instance,
including the Redis connection. The app does this for you when it shuts down.
