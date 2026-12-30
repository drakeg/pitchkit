-- Auth starter: disabled accounts, shared site name, removal requests, closed doors.
\set ON_ERROR_STOP 1
create function pg_temp.act_as(p_role text, p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), false);
  execute format('set role %I', p_role);
end $$;
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000009a1', 'boss@s9.test'),
  ('00000000-0000-0000-0000-0000000009a2', 'Ann@s9.test'), ('00000000-0000-0000-0000-0000000009a3', 'bob@s9.test');
create temp table saved_settings as select billing_enabled from private.app_settings;
update private.app_settings set billing_enabled = false;
update public.profiles set is_admin = true, is_owner = true where email = 'boss@s9.test';

-- 1. Disabling an account closes its tracker while its token is still valid
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a2');
insert into public.prospects (business_name) values ('Cafe');
do $$ begin assert (select count(*) from public.prospects) = 1; end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a1');
select public.admin_set_disabled('00000000-0000-0000-0000-0000000009a2', true);
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a2');
do $$ declare n int; begin
  assert (select count(*) from public.prospects) = 0, 'disabled: read';
  assert pg_temp.code($q$insert into public.prospects (business_name) values ('X')$q$) = '42501', 'disabled: add';
  update public.prospects set status = 'sent'; get diagnostics n = row_count; assert n = 0, 'disabled: edit';
  delete from public.prospects; get diagnostics n = row_count; assert n = 0, 'disabled: delete';
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a1');
select public.admin_set_disabled('00000000-0000-0000-0000-0000000009a2', false);
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a2');
do $$ begin assert (select count(*) from public.prospects) = 1, 're-enabled: rows are back'; end $$;
reset role;

-- 2. One site name, whichever admin page saves it; the default name is not a brand
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a1');
do $$ begin
  perform public.set_site_branding('City Sports', null, null, null);
  assert (select app_name from public.app_settings) = 'City Sports';
  perform public.admin_save_settings('Town Sports', null, null, null, 7, true);
  assert public.site_info() #>> '{brand,name}' = 'Town Sports';
  perform public.admin_save_settings('PitchKit', null, null, null, 7, true);
  assert public.site_info() -> 'brand' = 'null';
  assert pg_temp.code(format('select public.set_site_branding(%L, null, null, null)', repeat('x', 61))) = '23514';
  perform public.set_site_branding(null, null, null, null);
end $$;
reset role;

-- 3. A removal request clears the account and everything stored under its address
insert into public.leads (email, source) values ('ANN@s9.test', 'final');
insert into public.teams (owner_id, name) values ('00000000-0000-0000-0000-0000000009a3', 'Bob Tech');
insert into public.team_members (team_id, email) select id, 'ann@s9.test' from public.teams where name = 'Bob Tech';
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a2');
select public.create_pitch('{}', '{"name":"S9"}', '{"ask":{"amount":100},"deliverables":["post"]}');
reset role;
select pg_temp.act_as('anon', null);
insert into public.removal_requests (email) values ('ann@s9.test');
reset role;
select public.sync_subscription('sub_s9', 'cus_s9', '00000000-0000-0000-0000-0000000009a2', 'pro', 'active', 'p', now(), false, now());
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a1');
do $$ begin
  assert pg_temp.code('select public.admin_handle_removal((select max(id) from public.removal_requests), true)') = 'P0001', 'a paid plan blocks deletion';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.pitches where business ->> 'name' = 'S9') = 1, 'a blocked request deletes nothing';
end $$;
select public.sync_subscription('sub_s9', 'cus_s9', '00000000-0000-0000-0000-0000000009a2', 'pro', 'canceled', 'p', now(), false, now() + interval '1 second');
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a1');
select public.admin_handle_removal((select max(id) from public.removal_requests), true);
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where lower(email) = 'ann@s9.test');
  assert not exists (select 1 from public.leads where lower(email) = 'ann@s9.test');
  assert not exists (select 1 from public.team_members where email = 'ann@s9.test');
  assert not exists (select 1 from public.pitches where business ->> 'name' = 'S9');
  assert not exists (select 1 from public.prospects where business_name = 'Cafe');
end $$;

-- 4. Ordinary users and visitors can't reach the admin functions or tables
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000009a3');
do $$ begin
  assert pg_temp.code('select * from public.admin_users()') = '42501';
  assert pg_temp.code($q$select public.admin_set_admin('00000000-0000-0000-0000-0000000009a3', true)$q$) = '42501';
  assert pg_temp.code($q$select public.delete_email_data('x@y.z')$q$) = '42501';
  assert pg_temp.code('select * from public.admins') = '42501';
  assert (select count(*) from public.profiles) = 1, 'own profile only';
end $$;
reset role;
select pg_temp.act_as('anon', null);
do $$ begin
  assert pg_temp.code('select * from public.profiles') = '42501';
  assert pg_temp.code('select public.is_admin()') = '42501';
end $$;
reset role;

delete from public.subscriptions where stripe_subscription_id = 'sub_s9';
delete from public.removal_requests where email = 'ann@s9.test';
delete from auth.users where email like '%@s9.test';
update private.app_settings set billing_enabled = (select billing_enabled from saved_settings);
\echo starter.test.sql passed
