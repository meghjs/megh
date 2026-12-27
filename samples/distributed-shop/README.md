# distributed-shop

A small shop that runs as **two web replicas and a worker**, to show how Megh
spreads work between processes. Place an order on the dashboard and follow it:

1. The replica that took the order saves it and dispatches `OrderPlacedEvent`, a
   `@DistributedEvent`.
2. `ReserveStockListener` reserves the stock **on one replica**: the replicas
   share its group, `inventory`.
3. It dispatches `StockChangedEvent`. `ClearCatalogCacheListener`, declared with
   `@Listener(StockChangedEvent, { broadcast: true })`, runs **on every replica**,
   because each one keeps the catalog in memory and must drop its copy.
4. It adds a job to the `email` queue. `EmailWorker` runs **in the worker
   process** (`megh worker:run`) and confirms the order.

The dashboard also queues reports (`ReportQueue`, handled by the worker) and
shows `StockSnapshotTask`, an `@Interval` that runs **once per tick across the
replicas**. Every handler writes to an activity table, so the page shows what
ran on which process.

Pages are Megh views (`views/**/*.megh.html`) styled with the Megh UI kit
(`public/css/megh-ui-future.css`). The page refreshes the changing part from
`GET /live` every two seconds.

See [What runs where](#what-runs-where).

## Run it with Docker Compose

Postgres, Redis, two web replicas and the worker:

```bash
# once, at the repo root: the image packs this repo's @meghjs/core and @meghjs/cli
npm install && npm run build

cd samples/distributed-shop
docker compose up --build
```

- web-a: <http://localhost:4001>
- web-b: <http://localhost:4002>

Place a few orders on each, then look at **Activity** and **Processes**. Each
order shows one `listener` row (web-a or web-b), two `broadcast` rows (both of
them), and one `worker` row (the worker). The header shows which replica
rendered the page, and the catalog card shows that replica's cache.

`docker compose down -v` stops everything and deletes the database.

### What runs where

| Service | Command | Runs |
|---|---|---|
| `migrate` | `megh migrate --compiled --seed --force` | The migrations and the seeder, then exits |
| `web-a`, `web-b` | `node dist/serve.js` | Pages, both listeners, the scheduled task. `RUN_WORKERS=false` leaves queue jobs to the worker |
| `worker` | `megh worker:run --build` | `EmailWorker` and `ReportQueue`: the same app, booted without HTTP, its `onInit` hooks run |
| `redis` | | Distributed events, broadcast groups, queue jobs (BullMQ) and the scheduler's lock |
| `postgres` | | Products, orders and the activity feed |

### Things to try

- **Broadcast groups.** Each replica listens to `shop.stock.changed` in a group
  of its own:

  ```bash
  docker compose exec redis redis-cli xinfo groups megh:stream:shop.stock.changed
  ```

  You'll see `ClearCatalogCacheListener@<host>:<pid>:<id>` once per replica.
  `docker compose restart web-a` and look again: web-a's old group is gone and
  a new one took its place.
- **Scale out.** `docker compose up -d --scale worker=2`: the two workers share
  the queues, so each email is still sent once.
- **A replica that's down.** `docker compose stop web-b`, place an order on
  web-a, then `docker compose start web-b`. web-b didn't get the broadcast it
  missed: a broadcast group starts with the events published after it starts.
  That's fine here, since web-b starts with an empty cache anyway.
- **Look at the app.** `docker compose exec web-a ./node_modules/.bin/megh listeners`
  (or run `npx megh listeners`, `queues`, `workers`, `tasks` locally).
- **Watch a replica live.** The app turns on `useMonitor()`, so
  [`megh monit`](https://meghjs.github.io/advanced/monitoring) shows web-a's
  requests per second, latency, traces and logs:

  ```bash
  npx megh monit --url http://localhost:4001 --token distributed-shop-demo --open
  ```

  Place an order and open its trace on the Traces tab: the waterfall shows the
  request's lifecycle steps and the SQL queries it ran. The token is the demo
  one from `docker-compose.yml`.

## Run it without Docker

One process, SQLite, and the memory transports: every listener, worker and
task runs in the same process, so you see the flow but not the replicas.

```bash
cd samples/distributed-shop
npm install
cp .env.example .env
npm run db:migrate     # migrations + seeder, into database.sqlite
npm run start:dev      # http://localhost:4000
npm test               # e2e: an order goes through every handler
```

To run the worker in its own process, set `RUN_WORKERS=false` in `.env`, then
switch both transports to Redis (the memory transport only reaches its own
process) and run `npm run worker` next to `npm run start:dev`:

```bash
MEGH_MESSAGING_TRANSPORT=redis
MEGH_MESSAGING_URL=redis://127.0.0.1:6379
MEGH_QUEUE_TRANSPORT=redis
```

## Files

```text
src/
  app.ts                              ORM, messaging, views, scheduler, workers
  events/order-placed.event.ts        @DistributedEvent('shop.order.placed')
  events/stock-changed.event.ts       @DistributedEvent('shop.stock.changed')
  listeners/reserve-stock.listener.ts @Listener(OrderPlacedEvent, { group: 'inventory' })
  listeners/clear-catalog-cache.listener.ts   @Listener(StockChangedEvent, { broadcast: true })
  queues/email.queue.ts               producer only (worker: false)
  queues/report.queue.ts              @AppQueue with @JobHandler('inventory'), @JobHandler('sales')
  workers/email.worker.ts             @AppWorker({ queue: 'email' })
  tasks/stock-snapshot.task.ts        @Interval(30_000): once per tick across replicas
  services/catalog.service.ts         the per-process product cache
  services/activity.service.ts        the feed
  controllers/shop.controller.ts      GET /, GET /live, POST /orders, POST /reports
  database/migrations, seeders        products, orders, activity
views/                                layout, dashboard, the live partial, icons
Dockerfile, docker-compose.yml
```

## Using it outside this repo

In `package.json`, replace the `file:` versions of `@meghjs/core` and
`@meghjs/cli` with a published version that has `broadcast` and
`megh worker:run`. In the `Dockerfile`, drop the first stage and
`docker/use-packed-megh.cjs`, and in `docker-compose.yml` set the build context
to `.`. Drop the `baseUrl` / `paths` entries from `tsconfig.json` too; they only
work around the linked package.
