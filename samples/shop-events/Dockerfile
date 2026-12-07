# syntax=docker/dockerfile:1
#
# Built from the repo root (docker-compose.yml sets the context), so it can
# pack this repo's @meghjs/core and @meghjs/cli. Build them first:
#   npm install && npm run build      (at the repo root)
#
# Outside this repo, depend on the npm versions instead: drop the first stage
# and docker/use-packed-megh.cjs, and use the sample folder as the context.

# ── Pack @meghjs/core and @meghjs/cli from packages/*/dist ──────────────────
FROM node:22-slim AS megh
WORKDIR /megh
COPY packages/core/package.json core/
COPY packages/core/dist core/dist/
COPY packages/cli/package.json cli/
COPY packages/cli/dist cli/dist/
COPY packages/cli/stubs cli/stubs/
RUN mkdir /tarballs \
 && (cd core && npm pack --ignore-scripts --pack-destination /tarballs) \
 && (cd cli && npm pack --ignore-scripts --pack-destination /tarballs)

# ── The app ──────────────────────────────────────────────────────────────────
FROM node:22-slim
WORKDIR /app
COPY --from=megh /tarballs /tarballs
COPY samples/shop-events/package.json samples/shop-events/docker/use-packed-megh.cjs ./
RUN node use-packed-megh.cjs /tarballs && npm install --no-audit --no-fund
COPY samples/shop-events/ ./
# .megh/ is where `megh listeners` and the other list commands compile, as the node user.
RUN ./node_modules/.bin/megh build && mkdir -p .megh && chown node:node .megh

ENV NODE_ENV=production
USER node
EXPOSE 4000
# The web replicas. docker-compose.yml runs the same image as the worker
# (megh worker:run --build) and to migrate (megh migrate --compiled).
CMD ["node", "--enable-source-maps", "dist/serve.js"]
