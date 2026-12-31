-- Runs before every migration pass (server/migrate.js). Idempotent. Plain Postgres only: no
-- hosting company's extensions, roles or login service. Works on Neon, Docker and elsewhere.
set client_min_messages = warning;

-- What a request may do. The server switches to one of these for each request, so the
-- grants and row-level security in the migrations decide, not the server's code.
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
    if not pg_has_role(current_user, r, 'member') or not (select rolsuper from pg_roles where rolname = current_user) then
      execute format('grant %I to %I', r, current_user);
    end if;
  end loop;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create schema if not exists auth;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;

-- Our own accounts. Installs from before Sprint 10 already have this table, with the same names.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  encrypted_password text, -- see server/passwords.js; null = signs in by emailed link only
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb,
  banned_until timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Who is asking. The server sets this for the length of one transaction.
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
