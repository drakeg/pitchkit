-- Minimal stand-in for the Supabase platform so migrations run on plain Postgres (tests only).
do $$ begin create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz default now(),
  raw_user_meta_data jsonb, banned_until timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, extensions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
-- Supabase grants EXECUTE on new public functions straight to the API roles; revoking from PUBLIC is not enough.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
