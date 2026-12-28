---
title: Monitoring
description: A live dashboard for a running app with megh monit.
---

# Monitoring

`megh monit` opens a live dashboard for a running app. It has four tabs:

- **Overview**
  - **Current values:** requests per second, p95 latency, 5xx rate, heap, CPU
    and event loop lag
  - **Charts** of the last 5 minutes: throughput, latency, memory, CPU and
    event loop lag, each with a hover tooltip and a table view
  - **Recent errors** and **Slowest requests**, each linking to its trace
  - **Services** the app turned on (mail, cache, storage, messaging, queues,
    scheduler, Socket.IO, sessions, tracing and more), and **Health** checks,
    refreshed every 5 seconds
- **Traces:** a trace for each recent request (see [Traces](#traces))
- **Routes** with request counts, 5xx counts and average time. Click a route
  to see its traces.
- **Logs**, streamed live: every line the Megh logger writes, plus one line
  per request. Filter by level or text, pause and clear, and download them
  as text (`.log`) or JSON, either the lines that match the filters or all
  of them. A line written during a request links to that request's trace.

Each tab has its own URL (`#traces`, `#logs`, …), and `#traces/<id>` opens one
trace, so you can share a link. Keys: <kbd>1</kbd>–<kbd>4</kbd> switch tabs,
<kbd>/</kbd> searches, <kbd>j</kbd> and <kbd>k</kbd> step through traces, and
<kbd>Esc</kbd> closes one.

## Setup

Turn the monitor on in the app:

```ts
const app = Megh.createApplication();
app.useMonitor();
app.useControllers([OrdersController]);
app.run(4000);
```

Start the app, then in another terminal:

```bash
npx megh monit --open
```

The dashboard runs at `http://127.0.0.1:4545` and watches
`http://localhost:4000` (or `$PORT`). Point it elsewhere with `--url`.

## Traces

The app keeps a trace of its last 200 requests, in memory. The Traces tab
shows them as dots on a duration-over-time chart and as a list you can search
(path, route, trace id or request id) and filter by status and duration.
Click one to see where its time went, as a waterfall:

- **Lifecycle steps:** onRequest hooks, body parsing, validation, the handler,
  serialization and sending
- **Database queries:** every query the ORM runs, with its SQL and time,
  nested under the step that ran it. Raw `sql` queries, transactions and
  queries on the `Kysely` instance you passed to `app.useDatabase()` count
  too. Query parameters are left out, since they may hold passwords or
  personal data.
- **Your own spans**, from `withSpan()`
- **The error** and its stack, when the request failed
- **The log lines** written while it ran

Click a span to see its attributes. The trace's header shows the total time,
the handler's time, and the number of queries with the wall-clock time spent
in the database. Queries that run in parallel count once.

### Your own spans

Wrap a piece of work in `withSpan()` to time it. Database queries and other
spans inside it nest under it:

```ts
import { AppService, withSpan } from '@meghjs/core';

@AppService
export class ReportService {
  async daily() {
    const orders = await withSpan('load orders', () => Order.where('day', today()).get());
    return withSpan('build report', () => buildReport(orders), { 'report.rows': orders.length });
  }
}
```

The third argument holds attributes: strings, numbers or booleans shown with
the span. A span that throws is marked as failed, and the error still reaches
the caller. Outside a request, or without `useMonitor()`, `withSpan()` just
runs the function.

### Kysely without the ORM

The ORM times its queries on its own. If the app uses Kysely directly,
without `app.useMeghORM()` or `app.useDatabase()`, call `instrumentKysely()`
once on the instance:

```ts
import { instrumentKysely } from '@meghjs/core';

export const db = new Kysely<Database>({ dialect });
instrumentKysely(db);
```

### Trace ids

With [`app.useTracing()`](./tracing) on, a trace shows the same trace id
OpenTelemetry exports, so you can find the request in Jaeger, Tempo or Honeycomb.
Otherwise it continues the id from the caller's `traceparent` header, or makes
one up. Copy it from the trace's header.

The monitor's traces are for a quick look at one process. For traces across
services, kept over time, use [Tracing](./tracing) with an OpenTelemetry
backend.

## Watching a remote app

Without a token, the app answers the monitor only from its own machine, and
`useMonitor()` refuses to start in production. Set the same token on both
sides to watch an app elsewhere:

```ts
app.useMonitor({ token: process.env.MEGH_MONITOR_TOKEN });
```

```bash
MEGH_MONITOR_TOKEN=... npx megh monit --url https://api.example.com
```

The dashboard itself listens on `127.0.0.1` and sends the token to the app for
you, so the token never reaches the browser.

::: warning
The monitor shows routes, log lines and service settings. Use a long random
token, and serve the app over HTTPS when you watch it remotely.
:::

## Options

`app.useMonitor(options)`:

| Option | Default | Description |
|--------|---------|-------------|
| `path` | `/_megh/monitor` | Where the endpoints live |
| `token` | `MEGH_MONITOR_TOKEN` | Bearer token the dashboard must send |
| `history` | `300` | Seconds of metrics kept for the charts |
| `logBuffer` | `500` | Log lines kept for dashboards that connect later |
| `logRequests` | `true` | Add one log line per request |
| `traces` | `200` | Recent requests kept as traces; `0` turns traces off |

The dashboard shows the app as `APP_NAME` when it is set, else as the name in
`package.json`.

`megh monit`:

| Flag | Default | Description |
|------|---------|-------------|
| `--url <url>` | `MEGH_MONITOR_URL`, then `http://localhost:$PORT` (4000) | The app's address |
| `-p, --port <port>` | `4545` | Dashboard port |
| `--host <host>` | `127.0.0.1` | Dashboard interface |
| `--token <token>` | `MEGH_MONITOR_TOKEN` | The app's monitor token |
| `--path <path>` | `/_megh/monitor` | The app's monitor path |
| `-o, --open` | | Open the dashboard in the browser |

## Endpoints

The app serves these routes, which you can also read from your own tools:

| Route | Returns |
|-------|---------|
| `GET /_megh/monitor` | A snapshot: app info, services, routes, health, metric history and recent logs |
| `GET /_megh/monitor/stream` | Server-Sent Events: `metrics` every second, `log` for each line and `trace` for each finished request |
| `GET /_megh/monitor/traces` | Recent traces, newest first, without their spans |
| `GET /_megh/monitor/traces/:id` | One trace with its spans and logs |

Metrics, logs and traces are kept in memory in each process, so with several replicas,
each one reports only itself.
