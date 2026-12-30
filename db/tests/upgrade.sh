#!/usr/bin/env bash
# Moving an existing install onto the auth starter and our own sign-in: the administrator, the site name and
# every account survive, setup stays closed, and a re-run never undoes later changes.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -qX -U postgres -c 'drop database if exists pitchkit_upgrade' -c 'create database pitchkit_upgrade'
P="psql -v ON_ERROR_STOP=1 -qX -U postgres -d pitchkit_upgrade"
NEW=$(ls ../migrations/*_auth_admin_starter.sql)
# The accounts table as the earlier login service made it: same names, no default id, bcrypt passwords.
$P <<'SQL'
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users (instance_id uuid, id uuid not null primary key, aud varchar(255), role varchar(255), email varchar(255), encrypted_password varchar(255),
  email_confirmed_at timestamptz, last_sign_in_at timestamptz, raw_user_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz,
  confirmed_at timestamptz generated always as (email_confirmed_at) stored, banned_until timestamptz, is_sso_user boolean not null default false);
SQL
$P -f ../bootstrap.sql
for f in ../migrations/*.sql; do [[ "$f" > "$NEW" || "$f" = "$NEW" ]] || $P -c 'set client_min_messages = warning' -f "$f"; done
$P >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'Boss@up.test'), ('00000000-0000-0000-0000-0000000000f2', 'ann@up.test');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
select public.claim_admin();
select public.set_site_branding('City Sports', null, '#0000aa', null);
insert into public.prospects (user_id, business_name) values ('00000000-0000-0000-0000-0000000000f2', 'Cafe');
SQL
$P -c 'set client_min_messages = warning' -1 -f "$NEW"
$P <<'SQL'
do $$ begin
  assert (select array_agg(email) from public.profiles where is_admin and is_owner) = array['boss@up.test'], 'administrator carried over as owner';
  assert (select count(*) from public.profiles) = 2, 'every account has a profile';
  assert public.site_info() = '{"needs_setup":false,"brand":{"name":"City Sports","logo":null,"primary":"#0000aa","secondary":null}}', 'setup closed, branding kept';
  assert to_regclass('private.bootstrap_token') is null and to_regprocedure('public.claim_admin()') is null, 'token is gone';
end $$;
-- A sign-up that asks for setup is refused the role
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000f3', 'eve@up.test', '{"setup_admin":"true"}');
do $$ begin assert (select count(*) from public.profiles where is_admin) = 1, 'setup reopened'; end $$;
-- An account from before the move keeps its tracker
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false) \g /dev/null
set role authenticated;
do $$ begin assert (select count(*) from public.prospects) = 1, 'tracker rows after the move'; end $$;
reset role;
-- Ownership moves to Ann and the site name is cleared; a re-run must leave both alone
update public.profiles set is_admin = (email = 'ann@up.test'), is_owner = (email = 'ann@up.test');
update public.app_settings set app_name = null;
SQL
$P -c 'set client_min_messages = warning' -1 -f "$NEW"
$P <<'SQL'
do $$ begin
  assert (select array_agg(email) from public.profiles where is_admin) = array['ann@up.test'], 're-run brought an old administrator back';
  assert (select app_name from public.app_settings) is null, 're-run brought the old name back';
end $$;
SQL
$P -c 'set client_min_messages = warning' -1 -f ../migrations/*_own_auth.sql
$P -c "update auth.users set encrypted_password = extensions.crypt('old-password', extensions.gen_salt('bf', 6)), email_confirmed_at = now() where email = 'ann@up.test'"
DATABASE_URL="${DATABASE_URL%/*}/pitchkit_upgrade" node legacy-login.mjs
echo "upgrade to the auth starter passed"
