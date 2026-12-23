#!/bin/sh
# Runs inside the postgres image (compose services db-roles and migrate). Idempotent.
set -eu
psql_() { psql -v ON_ERROR_STOP=1 -qX "$@"; }

case "${1:-}" in
roles)
  psql_ <<'SQL'
\getenv api_pw API_DB_PASSWORD
\getenv auth_pw AUTH_DB_PASSWORD
set client_min_messages = warning;
select format('create role %I', r) from unnest(array['anon','authenticated','service_role','authenticator','supabase_auth_admin']) r
 where not exists (select 1 from pg_roles where rolname = r) \gexec
alter role anon nologin;
alter role authenticated nologin;
alter role service_role nologin bypassrls;
alter role authenticator login noinherit password :'api_pw';
alter role supabase_auth_admin login noinherit password :'auth_pw';
alter role supabase_auth_admin set search_path = auth;
grant anon, authenticated, service_role to authenticator;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create schema if not exists auth authorization supabase_auth_admin;
grant create on database :"DBNAME" to supabase_auth_admin;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
SQL
  echo "roles ready"
  ;;
migrate)
  psql_ -c 'set client_min_messages = warning' \
    -c 'create schema if not exists selfhost' \
    -c 'create table if not exists selfhost.migrations (name text primary key, applied_at timestamptz not null default now())'
  for f in /migrations/*.sql; do
    name=$(basename "$f")
    [ "$(psql_ -tA -v name="$name" <<'SQL'
select count(*) from selfhost.migrations where name = :'name';
SQL
)" = 0 ] || continue
    echo "applying $name"
    # One transaction per file, bookkeeping included: a failed upgrade changes nothing.
    { cat "$f"; echo; echo "insert into selfhost.migrations (name) values (:'name');"; } | psql_ -1 -v name="$name" -f -
  done
  psql_ -c "notify pgrst, 'reload schema'"
  echo "schema up to date"
  ;;
*) echo "usage: db.sh roles|migrate" >&2; exit 2 ;;
esac
