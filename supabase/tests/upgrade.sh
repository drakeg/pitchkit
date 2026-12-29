#!/usr/bin/env bash
# Moving an existing install onto the auth starter: the administrator, the site name and
# every account survive, setup stays closed, and a re-run never undoes later changes.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -qX -U postgres -c 'drop database if exists pitchkit_upgrade' -c 'create database pitchkit_upgrade'
P="psql -v ON_ERROR_STOP=1 -qX -U postgres -d pitchkit_upgrade"
NEW=$(ls ../migrations/*_auth_admin_starter.sql)
# The stub's roles already exist by now; everything else is new in this database.
$P -c 'set client_min_messages = warning' -f stub.sql
for f in ../migrations/*.sql; do [ "$f" = "$NEW" ] || $P -f "$f"; done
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
echo "upgrade to the auth starter passed"
