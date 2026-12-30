#!/usr/bin/env bash
# Usage: PGHOST=... PGPORT=... supabase/tests/run.sh   (needs a disposable local Postgres 15+ and npm ci)
set -euo pipefail
cd "$(dirname "$0")"
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-5432}
psql -v ON_ERROR_STOP=1 -qX -U postgres -c 'set client_min_messages = warning' -c 'drop database if exists pitchkit_test' -c 'create database pitchkit_test'
P="psql -v ON_ERROR_STOP=1 -qX -U postgres -d pitchkit_test"
export DATABASE_URL="postgres://postgres:${PGPASSWORD:-}@$PGHOST:$PGPORT/pitchkit_test" API_DB_PASSWORD=ci-only
node ../../server/migrate.js
node ../../server/migrate.js | grep -qx 'schema up to date' || { echo "a second migrate run changed something"; exit 1; }
# The SQL tests add accounts directly; count those as confirmed.
$P -c 'alter table auth.users alter email_confirmed_at set default now()'
$P -o /dev/null -f sprint3.test.sql
$P -o /dev/null -f sprint4.test.sql
$P -o /dev/null -f sprint5.test.sql
$P -o /dev/null -f sprint6.test.sql
$P -o /dev/null -f sprint7.test.sql
$P -o /dev/null -f sprint8.test.sql
$P -o /dev/null -f starter.test.sql
node billing.e2e.mjs
node auth.e2e.mjs
./concurrency.sh
# Upgrade path: re-applying the newest migrations keeps the admin and leaves setup closed.
$P -c "set client_min_messages=warning" $(ls ../migrations/*.sql | tail -2 | sed 's/^/-f /')
[ "$($P -tA -c "select count(*) from public.profiles where is_admin and is_owner")" = 1 ] || { echo "upgrade test FAILED"; exit 1; }
[ "$($P -tA -c 'select billing_enabled from private.app_settings')" = t ] || { echo "upgrade reset billing settings"; exit 1; }
./upgrade.sh
echo "ALL DB TESTS PASSED"
