#!/usr/bin/env bash
# Replaces the database with a backup. Usage: ./selfhost/restore.sh <file.dump> [--yes]
# The dump is loaded next to the live database and swapped in only if it loads cleanly.
# The replaced database is kept as pitchkit_replaced until the next restore.
set -euo pipefail
[ -r "${1:-}" ] || { echo "usage: $0 <file.dump> [--yes]" >&2; exit 2; }
FILE=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")/.."
if [ "${2:-}" != --yes ]; then
  read -r -p "Replace the current PitchKit data with $(basename "$FILE")? Type yes: " A
  [ "$A" = yes ] || { echo "Cancelled."; exit 1; }
fi
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -qX -U postgres -d postgres "$@"; }

docker compose up -d --wait db
docker compose exec -T db pg_restore -l < "$FILE" > /dev/null || { echo "Not a readable backup; nothing changed." >&2; exit 1; }
docker compose run --rm -T --no-deps migrate node server/migrate.js --bootstrap < /dev/null
# Backups from before Sprint 10 name the roles of the login service used then.
sql -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin nologin; end if; end \$\$"
sql -c 'drop database if exists pitchkit_restoring' -c 'create database pitchkit_restoring template template0'
docker compose exec -T db pg_restore --exit-on-error -U postgres -d pitchkit_restoring < "$FILE" \
  || { sql -c 'drop database pitchkit_restoring'; echo "Restore failed; the current data is unchanged." >&2; exit 1; }

docker compose stop web api
sql -c 'drop database if exists pitchkit_replaced with (force)'
sql -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'pitchkit'" > /dev/null
sql -1 -c 'alter database pitchkit rename to pitchkit_replaced' -c 'alter database pitchkit_restoring rename to pitchkit'
docker compose up -d --remove-orphans # applies any newer migrations, then starts the app
echo "Restored $(basename "$FILE")."
