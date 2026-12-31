-- Sprint 5: health, privileges, and administrator-created teams on installs without billing.
\set ON_ERROR_STOP 1
create function pg_temp.act_as(p_role text, p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), false);
  execute format('set role %I', p_role);
end $$;
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000005a1', 'boss@s5.test'), ('00000000-0000-0000-0000-0000000005a2', 'ann@s5.test');
create temp table saved_admins as select id from public.profiles where is_admin;
update public.profiles set is_admin = false, is_owner = false where is_admin;
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000005a1';

-- 1. Anonymous callers get health and nothing else new
select pg_temp.act_as('anon', null);
do $$ begin
  assert public.health() = '{"status":"ok","database":"ok"}';
  assert pg_temp.code('select public.my_brand()') = '42501';
  assert pg_temp.code($q$select public.create_team('X')$q$) = '42501';
  assert pg_temp.code('select public.set_team_branding(null, null, null, null)') = '42501';
  assert pg_temp.code('select * from public.reminder_brands(array[1])') = '42501';
  assert pg_temp.code('select logo from public.teams') = '42501';
end $$;
reset role;

-- 2. Billing on: even the administrator needs a license
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000005a1');
do $$ begin
  assert pg_temp.code($q$select public.create_team('X')$q$) = '42501';
  assert not (public.my_brand() ->> 'can_create_team')::boolean;
end $$;
reset role;

-- 3. Billing off: the administrator creates, brands and fills a team
update private.app_settings set billing_enabled = false;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000005a2');
do $$ begin assert pg_temp.code($q$select public.create_team('X')$q$) = '42501', 'not an admin'; end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000005a1');
do $$ begin
  assert (public.my_brand() ->> 'can_create_team')::boolean;
  assert pg_temp.code($q$select public.create_team('  ')$q$) = '22023';
  perform public.create_team('State');
  perform public.create_team('Again');
  assert public.team_overview() ->> 'name' = 'State', 'a second create keeps the first team';
  assert public.my_brand() = '{"brand":null,"is_admin":true,"can_create_team":false}', 'no branding set yet';
  perform public.set_team_branding(' State Athletics ', '', '#00FF00', '');
  assert public.my_brand() -> 'brand' = '{"name":"State Athletics","logo":null,"primary":"#00ff00","secondary":null}';
  assert public.invite_athletes(array['ann@s5.test']) = 1;
end $$;
reset role;
select set_config('s5.token', (select token from public.team_members where email = 'ann@s5.test'), false);
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000005a2');
do $$ declare v_slug text; begin
  assert public.accept_invite(current_setting('s5.token')) = 'State';
  assert public.my_brand() #>> '{brand,name}' = 'State Athletics';
  assert public.team_overview() is null;
  v_slug := public.create_pitch('{}', '{"name":"Biz"}', '{"ask":{"amount":100},"deliverables":["post"]}');
  assert public.get_pitch(v_slug) #>> '{brand,primary}' = '#00ff00';
  insert into public.prospects (business_name, status) values ('S5 Cafe', 'sent');
end $$;
reset role;
select set_config('test.id', id::text, false) from public.prospects where business_name = 'S5 Cafe';
set role service_role;
do $$ begin
  assert (select brand from public.reminder_brands(array[current_setting('test.id')::bigint])) = 'State Athletics';
end $$;
reset role;

-- 4. Turning billing on later: the unlicensed team keeps its data but loses its powers
update private.app_settings set billing_enabled = true;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000005a1');
do $$ begin
  assert public.my_brand() -> 'brand' = 'null';
  assert not (public.team_overview() ->> 'active')::boolean;
  assert pg_temp.code($q$select public.invite_athletes(array['z@s5.test'])$q$) = '42501';
end $$;
reset role;
delete from auth.users where email like '%@s5.test';
update public.profiles set is_admin = true, is_owner = true where id in (select id from saved_admins);
\echo sprint5.test.sql passed
