#!/usr/bin/env bash
# Usage: PGHOST=... PGPORT=... supabase/tests/run.sh   (needs a disposable local Postgres 15+)
set -euo pipefail
cd "$(dirname "$0")"
psql -v ON_ERROR_STOP=1 -qX -U postgres -c 'drop database if exists pitchkit_test' -c 'create database pitchkit_test'
P="psql -v ON_ERROR_STOP=1 -qX -U postgres -d pitchkit_test"
$P -f stub.sql
for f in ../migrations/*.sql; do $P -f "$f"; done
$P -o /dev/null -f sprint3.test.sql
$P -o /dev/null -f sprint4.test.sql
$P -o /dev/null -f sprint5.test.sql
$P -o /dev/null -f sprint6.test.sql
$P -o /dev/null -f sprint7.test.sql
$P -o /dev/null -f sprint8.test.sql
node billing.e2e.mjs
./concurrency.sh
# Upgrade path: re-applying the newest migrations keeps the admin and leaves setup closed.
$P -c "set client_min_messages=warning" $(ls ../migrations/*.sql | tail -2 | sed 's/^/-f /')
STATE=$($P -tA -c "select (select count(*) from public.admins)::text || ',' || (select count(*) from private.bootstrap_token)::text")
[ "$STATE" = "1,0" ] || { echo "upgrade test FAILED ($STATE)"; exit 1; }
[ "$($P -tA -c 'select billing_enabled from private.app_settings')" = t ] || { echo "upgrade reset billing settings"; exit 1; }
echo "ALL DB TESTS PASSED"
