# Benchmarks

HTTP throughput of Megh against raw Fastify, Express, and NestJS on both of its
adapters. Every server exposes the same three routes:

| Scenario       | Route                       | What it measures                                    |
| -------------- | --------------------------- | --------------------------------------------------- |
| JSON           | `GET /hello`                | Routing plus JSON serialization: framework overhead |
| Params         | `GET /users/42?fields=name` | Path and query parameter extraction                 |
| Validated body | `POST /users`               | Body parsing plus validation of a 3-field DTO       |

## Run it

```bash
cd benchmarks
npm run setup   # build and pack ../packages/core, install everything
npm run bench   # compile the servers, run all scenarios
```

`setup` packs the local `@meghjs/core` and installs the tarball instead of
linking it, so the benchmark runs the same package users get from npm and
shares single copies of its dependencies with the other servers. Re-run `setup`
after changing core.

Options (environment variables):

| Variable      | Default  |                                                                   |
| ------------- | -------- | ----------------------------------------------------------------- |
| `ONLY`        | all five | Comma-separated: `fastify,megh,nest-fastify,express,nest-express` |
| `DURATION`    | `10`     | Seconds per timed run                                             |
| `RUNS`        | `3`      | Timed runs per scenario; the median is reported                   |
| `ROUNDS`      | `1`      | Interleaved rounds (see below)                                    |
| `CONNECTIONS` | `100`    | Concurrent autocannon connections                                 |
| `PORT`        | `3999`   | Port the servers listen on                                        |

Results print to the console and are written to `results.json`.

### Interleaved rounds

Servers normally run one after another, so drift during the run (thermal
throttling, background load) favours whichever ran in the cooler minutes.
With `ROUNDS=4`, each round runs every server once, in an order rotated by one
each round; the median over all rounds is reported, with each server as a
percentage of the first in `ONLY`. Use it when the difference you are measuring
is under about 10%:

```bash
ONLY=fastify,megh ROUNDS=4 RUNS=1 DURATION=8 npm run bench
```

### On Linux, in Docker

```bash
npm run bench:docker                                   # every server
BASELINE=0.8.0 ONLY=megh,megh-baseline ROUNDS=4 RUNS=1 npm run bench:docker
```

`bench:docker` packs the local core, builds a `node:24.14.0-bookworm-slim`
image that compiles and runs the servers (no `npm run setup` needed), and
writes `results.json` here. It takes the variables above, plus:

| Variable       | Default   |                                                             |
| -------------- | --------- | ----------------------------------------------------------- |
| `BASELINE`     |           | A published core version, run as the `megh-baseline` server |
| `NODE_VERSION` | `24.14.0` | Tag of the `node` image                                     |
| `MEGH_*`       |           | Passed to the servers, e.g. `MEGH_FAST_HANDLER=0`           |

On Windows and macOS, Docker runs Linux in a VM that shares the CPU with the
host: the numbers are Linux numbers, but not those of a dedicated machine.

## Method

- One server at a time, each in its own Node process with
  `NODE_ENV=production` and request logging off.
- Before loading a server, `run.js` checks it does the same work as the others.
  It must accept a valid body, reject an invalid body and an unknown property
  with 400, and return `id` and `fields` as strings. A server that fails is
  reported and skipped.
- Each scenario gets a 3 s warm-up, then `RUNS` timed runs of `DURATION`
  seconds with [autocannon](https://github.com/mcollina/autocannon). The median
  req/s and p99 latency are reported.
- Validation: Megh uses its built-in validator, with the decorators imported
  from `@meghjs/core` (`src/dto.megh.ts`). NestJS and Express use
  class-validator with `whitelist` + `forbidNonWhitelisted` (`src/dto.ts`).
  Fastify uses its native JSON schema (ajv) with `additionalProperties: false`
  and `removeAdditional` off. All of them reject unknown properties with 400
  instead of stripping them.

Versions are pinned in `package.json`: Fastify 5.12.8, Express 5.3.0,
NestJS 12.4.2, class-validator 0.15.1, autocannon 9.0.0.

## Results

2026-12-07, Node 24.14.0 in Docker (`node:24.14.0-bookworm-slim`) on WSL2,
Windows 11 host, Intel i5-11320H (4 cores / 8 threads), 100 connections.

### Megh against raw Fastify and Megh 0.8.0

"Megh" is core with generated route handlers (after 0.8.0); "Megh 0.8.0" is
core packed from `main` before them. The three servers ran interleaved: 4
rounds, one 8 s run per scenario each, server order rotated every round.
Median req/s:

| Server        |             JSON |           Params |   Validated body |
| ------------- | ---------------: | ---------------: | ---------------: |
| Fastify (raw) |           32,056 |           33,036 |           15,264 |
| **Megh**      | **28,964** (90%) | **28,421** (86%) | **13,694** (90%) |
| Megh 0.8.0    |     25,470 (79%) |     21,594 (65%) |     12,296 (81%) |

Megh is 14%, 32% and 11% faster than 0.8.0 and was ahead in every one of the
12 round-by-round comparisons. Median p99 latency for Megh: 6.5, 7 and 14 ms
(Fastify: 6.5, 6 and 12 ms; 0.8.0: 7.5, 8.5 and 15 ms). No errors or non-2xx
responses in any run.

### All servers

One sequential run (3 × 10 s per scenario, median req/s) on the same image:

| Server           |       JSON |     Params | Validated body |
| ---------------- | ---------: | ---------: | -------------: |
| Fastify (raw)    |     29,997 |     31,311 |         14,800 |
| **Megh**         | **28,737** | **24,024** |     **11,314** |
| NestJS + Fastify |     20,135 |     14,429 |          8,121 |
| Express          |     11,763 |     10,670 |          7,102 |
| NestJS + Express |     10,539 |      9,398 |          4,809 |

### Reading the numbers

- Megh keeps 86–90% of raw Fastify's throughput on every route. Most of the
  remaining gap is two features Megh turns on by default and raw Fastify
  lacks: the `x-request-id` response header (about 5% on `GET /hello`; turn it
  off with `requestId: false`) and the per-request context behind
  `requestContext`, the logger's request IDs, sessions and `Gate` (2–4%).
- Megh is 39–66% ahead of NestJS on Fastify. Express-based servers trail on
  every route.
- Sequential runs drift: in the "All servers" run Megh's validated-body
  result fell below 0.8.0's, which the interleaved rounds above did not
  reproduce. Compare servers within one run, and prefer interleaved rounds
  when the difference is under about 10%.

Docker on WSL2 shares the CPU with Windows, so even these numbers move by up
to ±10% between rounds. Before quoting them publicly, re-run on dedicated
Linux hardware.
