#!/bin/bash
set -euo pipefail
REPO="${1:-$(pwd)}"
SHA="${VERIFY_SHA:-$(git -C "$REPO" rev-parse HEAD)}"
ROOT=$(mktemp -d /tmp/cpe334-sprint2-verification.XXXXXX)
export ISSUE21_PG_PORT=${ISSUE21_PG_PORT:-55492}
export E2E_API_PORT=${E2E_API_PORT:-3463}
export E2E_WEB_PORT=${E2E_WEB_PORT:-5493}
printf 'Evidence: %s\nSHA: %s\n' "$ROOT" "$SHA"
printf '%s\n' "$SHA" > "$ROOT/tested-sha.txt"
mkdir "$ROOT/source"
git -C "$REPO" archive "$SHA" > "$ROOT/source.tar"
tar -xf "$ROOT/source.tar" -C "$ROOT/source"
ln -s "$REPO/server/node_modules" "$ROOT/source/server/node_modules"
ln -s "$REPO/client/node_modules" "$ROOT/source/client/node_modules"
: > "$ROOT/source/server/.env"
export DATABASE_URL="postgresql://issue21_local@127.0.0.1:$ISSUE21_PG_PORT/issue21_unused_dev"
export TEST_DATABASE_URL="postgresql://issue21_local@127.0.0.1:$ISSUE21_PG_PORT/issue21_api_test"
export DEMO_CUSTOMER_PASSWORD=$(openssl rand -hex 24)
export DEMO_OPERATOR_PASSWORD=$(openssl rand -hex 24)
export TZ=UTC
export ISSUE19_MIGRATION_EVIDENCE="$ROOT/migration-preservation.json"
export ISSUE19_EVIDENCE_DIR="$ROOT/screenshots/issue19"
export ISSUE20_CUSTOMER_EVIDENCE="$ROOT/screenshots/customer"
export ISSUE20_REFRESH_EVIDENCE="$ROOT/screenshots/refresh"
export ISSUE20_DASHBOARD_EVIDENCE="$ROOT/screenshots/dashboard"
initdb -D "$ROOT/pgdata" -U issue21_local --auth=trust --no-locale --encoding=UTF8 > "$ROOT/initdb.log" 2>&1
pg_ctl -D "$ROOT/pgdata" -l "$ROOT/postgres.log" -o "-h 127.0.0.1 -p $ISSUE21_PG_PORT -k $ROOT" start
trap 'pg_ctl -D "$ROOT/pgdata" stop > "$ROOT/postgres-stop.log" 2>&1 || true' EXIT
createdb -h 127.0.0.1 -p "$ISSUE21_PG_PORT" -U issue21_local issue21_api_test
createdb -h 127.0.0.1 -p "$ISSUE21_PG_PORT" -U issue21_local issue21_browser_test
cd "$ROOT/source"
set +e
printf 'check\texit_code\n' > "$ROOT/results.tsv"
run() {
  local name="$1"
  shift
  "$@" > "$ROOT/$name.log" 2>&1
  local code=$?
  printf '%s\t%s\n' "$name" "$code" | tee -a "$ROOT/results.tsv"
}
run unit npm --prefix server run test:unit
run api npm --prefix server run test:api
run database npm --prefix server run test:database
run server-typecheck npm --prefix server run typecheck
run server-build npm --prefix server run build
run ui npm --prefix client run test:ui
run client-build env NODE_ENV=production npm --prefix client run build
run prisma env DATABASE_URL="$TEST_DATABASE_URL" server/node_modules/.bin/prisma validate --schema=server/prisma/schema.prisma
export TEST_DATABASE_URL="postgresql://issue21_local@127.0.0.1:$ISSUE21_PG_PORT/issue21_browser_test"
run browser-migrate env DATABASE_URL="$TEST_DATABASE_URL" npm --prefix server run db:migrate
run browser-seed env DATABASE_URL="$TEST_DATABASE_URL" npm --prefix server run db:seed
run e2e npm --prefix client run test:e2e

run docker-server docker build -t cpe334-issue21-review-server:baseline .
run docker-client docker build -f client/Dockerfile -t cpe334-issue21-review-client:baseline .
run docker-cloudrun-client docker build -f client/Dockerfile.cloudrun -t cpe334-issue21-review-cloudrun-client:baseline .
awk -F '\t' 'NR>1 && $2!=0 {failed=1} END {exit failed}' "$ROOT/results.tsv"
