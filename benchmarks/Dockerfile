# Linux image for the benchmarks: `npm run bench:docker` (see docker.js).
# Build context: this folder, after docker.js has packed the local core into
# .megh/meghjs-core.tgz.
ARG NODE_VERSION=24.14.0
FROM node:${NODE_VERSION}-bookworm-slim

WORKDIR /bench

# No package-lock.json: it would pin the integrity of an older packed core.
COPY package.json ./
COPY .megh/meghjs-core.tgz .megh/
RUN npm install --no-audit --no-fund

# BASELINE=0.8.0 also installs that published core, as megh-core-baseline.
ARG BASELINE=
RUN if [ -n "$BASELINE" ]; then \
      npm install --no-audit --no-fund "megh-core-baseline@npm:@meghjs/core@$BASELINE"; \
    fi

COPY tsconfig.json run.js ./
COPY src ./src
RUN npx tsc -p tsconfig.json

# The megh-baseline server: the Megh server, importing the baseline core.
RUN if [ -n "$BASELINE" ]; then \
      sed 's#"@meghjs/core"#"megh-core-baseline"#; s#"\./dto\.megh"#"./dto.megh-baseline"#' \
        dist/megh.js > dist/megh-baseline.js && \
      sed 's#"@meghjs/core"#"megh-core-baseline"#' \
        dist/dto.megh.js > dist/dto.megh-baseline.js && \
      grep -q megh-core-baseline dist/megh-baseline.js dist/dto.megh-baseline.js; \
    fi

ENV NODE_ENV=production
CMD ["node", "run.js"]
