#!/usr/bin/env bash
# Smoke test: what a user gets from `npm install @meghjs/cli @meghjs/core @meghjs/orm`.
#
#   1. `npm pack` packages/core, packages/orm, packages/oauth and packages/cli (build them first: npm run build).
#   2. `megh new` a default and a --minimal app, installing the packed tarballs
#      instead of the npm versions; build, test, start, curl, stop.
#   3. `megh sc:auth` and `megh make:resource` on the default app, build and test again.
#   4. Copy samples/orm-blog-api, samples/distributed-shop and samples/social-signin, point
#      them at the tarballs, build and run their unit and e2e tests.
#
# Usage: bash scripts/smoke.sh            (or npm run smoke)
#   SMOKE_DIR=/some/dir  work there instead of a fresh temp dir (kept afterwards)
#   SMOKE_KEEP=1         keep the temp dir
#
# Runs on Linux (CI) and in Git Bash on Windows. Needs node, npm and curl.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
START_TIME=$SECONDS

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31msmoke: FAILED: %s\033[0m\n' "$*" >&2; exit 1; }

for tool in node npm curl; do
  command -v "$tool" >/dev/null || fail "$tool is not on PATH"
done

IS_WINDOWS=0
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) IS_WINDOWS=1 ;; esac

if [ -n "${SMOKE_DIR:-}" ]; then
  WORK="$SMOKE_DIR"
  rm -rf "$WORK"
  mkdir -p "$WORK"
  KEEP=1
else
  WORK="$(mktemp -d "${TMPDIR:-/tmp}/megh-smoke.XXXXXX")"
  KEEP="${SMOKE_KEEP:-0}"
fi
TARBALLS="$WORK/tarballs"
mkdir -p "$TARBALLS"

SERVER_PID=""
stop_server() {
  [ -n "$SERVER_PID" ] || return 0
  if kill -0 "$SERVER_PID" 2>/dev/null; then
    if [ "$IS_WINDOWS" = 1 ] && [ -r "/proc/$SERVER_PID/winpid" ]; then
      # Git Bash's kill doesn't reach `megh start`'s child node process; kill the tree.
      taskkill //F //T //PID "$(cat "/proc/$SERVER_PID/winpid")" >/dev/null 2>&1 || true
    else
      kill -TERM "$SERVER_PID" 2>/dev/null || true
      for _ in $(seq 1 50); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 0.1; done
      kill -KILL "$SERVER_PID" 2>/dev/null || true
    fi
  fi
  wait "$SERVER_PID" 2>/dev/null || true
  SERVER_PID=""
}
cleanup() {
  local code=$?
  stop_server
  if [ "$KEEP" = 1 ] || [ "$code" != 0 ]; then
    echo "smoke: work dir kept at $WORK"
  else
    rm -rf "$WORK"
  fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 130' INT TERM


# ── 1. Pack ──────────────────────────────────────────────────────────────────
step "Packing @meghjs/core, @meghjs/orm, @meghjs/oauth and @meghjs/cli"
for pkg in core orm oauth cli; do
  [ -f "$ROOT/packages/$pkg/dist/index.js" ] || fail "packages/$pkg/dist is missing. Run \`npm run build\` at the repo root first."
  (cd "$ROOT/packages/$pkg" && npm pack --silent --pack-destination "$TARBALLS" >/dev/null) || fail "npm pack failed for packages/$pkg"
done
CORE_TGZ="$(cd "$TARBALLS" && ls meghjs-core-*.tgz)"
CLI_TGZ="$(cd "$TARBALLS" && ls meghjs-cli-*.tgz)"
ORM_TGZ="$(cd "$TARBALLS" && ls meghjs-orm-*.tgz)"
OAUTH_TGZ="$(cd "$TARBALLS" && ls meghjs-oauth-*.tgz)"
echo "packed: $CORE_TGZ $ORM_TGZ $OAUTH_TGZ $CLI_TGZ"

# Point a project's @meghjs/core and @meghjs/cli (and @meghjs/orm and
# @meghjs/oauth, when it uses them) at the tarballs (relative paths, so the same spec works on Windows
# and Linux), and drop its lockfile.
use_tarballs() {
  local dir="$1"
  local rel
  rel="$(node -e 'console.log(require("path").relative(process.argv[1], process.argv[2]).split(require("path").sep).join("/"))' "$dir" "$TARBALLS")"
  node - "$dir/package.json" "file:$rel/$CORE_TGZ" "file:$rel/$CLI_TGZ" "file:$rel/$ORM_TGZ" "file:$rel/$OAUTH_TGZ" <<'EOF'
const fs = require("fs");
const [file, core, cli, orm, oauth] = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
// `megh new` puts the CLI in devDependencies; the samples have it in dependencies.
const cliIn = [pkg.dependencies, pkg.devDependencies].find((d) => d?.["@meghjs/cli"]);
if (!pkg.dependencies?.["@meghjs/core"] || !cliIn) {
  console.error(`${file} does not depend on @meghjs/core and @meghjs/cli`);
  process.exit(1);
}
pkg.dependencies["@meghjs/core"] = core;
cliIn["@meghjs/cli"] = cli;
if (pkg.dependencies["@meghjs/orm"]) pkg.dependencies["@meghjs/orm"] = orm;
if (pkg.dependencies["@meghjs/oauth"]) pkg.dependencies["@meghjs/oauth"] = oauth;
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
EOF
  rm -f "$dir/package-lock.json"
}

install() {
  # One retry for registry hiccups.
  (cd "$1" && npm install --no-audit --no-fund) ||
    { echo "smoke: npm install failed in $1, retrying once" >&2; (cd "$1" && npm install --no-audit --no-fund); } ||
    fail "npm install failed in $1"
  # Make sure npm took the tarball, not a registry copy.
  local got
  got="$(node -p 'require(process.argv[1]).version' "$1/node_modules/@meghjs/core/package.json")"
  local want
  want="$(node -p 'require(process.argv[1]).version' "$ROOT/packages/core/package.json")"
  [ "$got" = "$want" ] || fail "$1 installed @meghjs/core $got, expected the packed $want"
  if [ -f "$1/node_modules/@meghjs/orm/package.json" ]; then
    got="$(node -p 'require(process.argv[1]).version' "$1/node_modules/@meghjs/orm/package.json")"
    [ "$got" = "$want" ] || fail "$1 installed @meghjs/orm $got, expected the packed $want"
    # One core: the ORM must not bring its own copy.
    [ ! -d "$1/node_modules/@meghjs/orm/node_modules/@meghjs/core" ] || fail "$1 has a second @meghjs/core under @meghjs/orm"
  fi
  if [ -f "$1/node_modules/@meghjs/oauth/package.json" ]; then
    got="$(node -p 'require(process.argv[1]).version' "$1/node_modules/@meghjs/oauth/package.json")"
    [ "$got" = "$want" ] || fail "$1 installed @meghjs/oauth $got, expected the packed $want"
    [ ! -d "$1/node_modules/@meghjs/oauth/node_modules/@meghjs/core" ] || fail "$1 has a second @meghjs/core under @meghjs/oauth"
  fi
}

free_port() {
  node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}

# Start the built app with `megh start`, wait until GET <path> answers 2xx and
# its body contains <text>, then stop it.
run_app() {
  local dir="$1" path="$2" text="$3"
  local port log body=""
  port="$(free_port)"
  log="$WORK/$(basename "$dir").server.log"
  echo "starting $(basename "$dir") on port $port"
  (cd "$dir" && PORT="$port" HOST=127.0.0.1 exec node node_modules/@meghjs/cli/dist/bin.js start >"$log" 2>&1) &
  SERVER_PID=$!
  for _ in $(seq 1 60); do
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      cat "$log" >&2
      fail "$(basename "$dir"): the server exited before answering"
    fi
    if body="$(curl -fsS --max-time 2 "http://127.0.0.1:$port$path" 2>/dev/null)"; then break; fi
    body=""
    sleep 0.5
  done
  stop_server
  if [ -z "$body" ]; then
    cat "$log" >&2
    fail "$(basename "$dir"): GET $path did not answer 2xx within 30s"
  fi
  echo "GET $path -> $body"
  case "$body" in *"$text"*) ;; *) fail "$(basename "$dir"): GET $path did not contain \"$text\"" ;; esac
}

# Install the packed CLI on its own and run `megh new` from it, so a file
# missing from the package's "files" fails here, as it would for a user.
step "Installing the packed CLI"
mkdir -p "$WORK/cli"
(cd "$WORK/cli" && npm init -y >/dev/null &&
  npm install --no-audit --no-fund "../tarballs/$CORE_TGZ" "../tarballs/$CLI_TGZ") ||
  fail "npm install of the packed @meghjs/core and @meghjs/cli failed"
megh_new() { node "$WORK/cli/node_modules/@meghjs/cli/dist/bin.js" new "$@"; }
# Inside a generated project, run its own (packed) copy of the CLI.
megh() { node node_modules/@meghjs/cli/dist/bin.js "$@"; }

# ── 2. megh new ──────────────────────────────────────────────────────────────
for variant in default esm minimal; do
  if [ "$variant" = default ]; then app=smoke-app; flags=();
  elif [ "$variant" = esm ]; then app=smoke-esm; flags=(--module esm);
  else app=smoke-min; flags=(--minimal); fi
  dir="$WORK/$app"
  step "megh new $app ${flags[*]:-}"
  (cd "$WORK" && megh_new "$app" -y --skip-install --skip-git "${flags[@]}") || fail "megh new $app failed"
  use_tarballs "$dir"
  install "$dir"

  step "$app: build"
  (cd "$dir" && npm run build) || fail "$app: npm run build failed"
  step "$app: typecheck"
  (cd "$dir" && npm run typecheck) || fail "$app: npm run typecheck failed"
  if [ "$variant" != minimal ]; then
    step "$app: test"
    (cd "$dir" && npm test) || fail "$app: npm test failed"
    # test:e2e is skipped: the scaffold ships vitest.e2e.config.mts but no e2e test files.
  fi
  step "$app: start and GET /"
  run_app "$dir" / "Hello"
done

# ── 3. Generators on top of the default app ──────────────────────────────────
dir="$WORK/smoke-app"
step "smoke-app: megh sc:auth --social github --password-reset --verify-email --skip-install -y"
GEN_LOG="$WORK/generators.log"
(cd "$dir" && megh sc:auth --social github --password-reset --verify-email --skip-install -y) 2>&1 | tee "$GEN_LOG"
[ "${PIPESTATUS[0]}" = 0 ] || fail "smoke-app: megh sc:auth failed"
# The keys stay empty: the app's tests must pass before a user fills them in.
grep -q '^GITHUB_CLIENT_ID=$' "$dir/.env" || fail "smoke-app: sc:auth --social didn't add GITHUB_CLIENT_ID to .env"
# It also added @meghjs/oauth, which isn't on npm in this version yet: point it
# at the packed one before anything runs npm install.
grep -q '"@meghjs/oauth"' "$dir/package.json" || fail "smoke-app: sc:auth --social didn't add @meghjs/oauth to package.json"
use_tarballs "$dir"
step "smoke-app: megh make:resource product"
(cd "$dir" && megh make:resource product -y --fields "name,price:money") 2>&1 | tee -a "$GEN_LOG"
[ "${PIPESTATUS[0]}" = 0 ] || fail "smoke-app: megh make:resource product failed"
# The generators print "Install: npm install <pkg>" for packages the new code
# needs; run those, as a user following the output would.
# @meghjs/orm isn't on npm in this version yet: install the packed one.
{ grep -o 'Install: npm install .*' "$GEN_LOG" || true; } | sed 's/^Install: //' | sed "s#@meghjs/orm#../tarballs/$ORM_TGZ#" | while read -r cmd; do
  step "smoke-app: $cmd"
  (cd "$dir" && eval "$cmd --no-audit --no-fund") || fail "smoke-app: $cmd failed"
done
# Re-check that the tarballs are still what's installed.
install "$dir"
step "smoke-app: build and test after the generators"
(cd "$dir" && npm run build) || fail "smoke-app: npm run build failed after sc:auth and make:resource"
(cd "$dir" && npm run typecheck) || fail "smoke-app: npm run typecheck failed after sc:auth and make:resource"
(cd "$dir" && npm test) || fail "smoke-app: npm test failed after sc:auth and make:resource"

# ── 4. Samples ───────────────────────────────────────────────────────────────
for sample in orm-blog-api distributed-shop social-signin; do
  dir="$WORK/samples/$sample"
  step "samples/$sample: copy, install the tarballs"
  mkdir -p "$dir"
  (cd "$ROOT/samples/$sample" && tar cf - --exclude=node_modules --exclude=dist --exclude=coverage --exclude=.megh --exclude='*.sqlite' .) |
    (cd "$dir" && tar xf -)
  use_tarballs "$dir"
  install "$dir"
  step "samples/$sample: build and test"
  (cd "$dir" && npm run build) || fail "samples/$sample: npm run build failed"
  (cd "$dir" && npm test) || fail "samples/$sample: npm test failed"
  (cd "$dir" && npm run --if-present test:e2e) || fail "samples/$sample: npm run test:e2e failed"
done

printf '\n\033[1;32msmoke: all checks passed in %ss\033[0m\n' "$((SECONDS - START_TIME))"
