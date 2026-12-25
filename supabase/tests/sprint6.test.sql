-- Sprint 6: setup stays closed, install-wide branding, emailed roster invites.
\set ON_ERROR_STOP 1
create function pg_temp.act_as(p_role text, p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), false);
  execute format('set role %I', p_role);
end $$;
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000006a1', 'boss@s6.test'),
  ('00000000-0000-0000-0000-0000000006a2', 'ann@s6.test'), ('00000000-0000-0000-0000-0000000006a3', 'other@s6.test');
create temp table saved_admins as select * from public.admins;
create temp table saved_settings as select billing_enabled from private.app_settings;
delete from public.admins;
update private.app_settings set billing_enabled = false;

-- 1. Removing the administrator does not reopen setup; an admin added by hand closes it
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a2');
do $$ begin
  assert not (public.site_info() ->> 'needs_setup')::boolean;
  assert pg_temp.code('select public.claim_admin()') = '42501';
end $$;
reset role;
insert into private.bootstrap_token default values;
do $$ begin assert (public.site_info() ->> 'needs_setup')::boolean, 'operator can reopen setup'; end $$;
insert into public.admins (user_id) values ('00000000-0000-0000-0000-0000000006a1');
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a2');
do $$ begin
  assert not (public.setup_status() ->> 'needs_setup')::boolean;
  assert pg_temp.code('select public.claim_admin()') = '42501';
end $$;
reset role;
delete from private.bootstrap_token;

-- 2. Install-wide branding: everyone sees it, only the administrator sets it
select pg_temp.act_as('anon', null);
do $$ begin
  assert public.site_info() -> 'brand' = 'null';
  assert pg_temp.code($q$select public.set_site_branding('X', null, null, null)$q$) = '42501';
  assert pg_temp.code($q$select public.email_invites(array[1])$q$) = '42501';
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a2');
do $$ begin
  assert pg_temp.code($q$select public.set_site_branding('X', null, null, null)$q$) = '42501';
  assert not (public.my_brand() ->> 'is_admin')::boolean;
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a1');
do $$ begin
  assert (public.my_brand() ->> 'is_admin')::boolean;
  assert pg_temp.code($q$select public.set_site_branding('X', 'https://x.test/a.png', null, null)$q$) = '23514';
  assert pg_temp.code($q$select public.set_site_branding('X', null, 'red', null)$q$) = '23514';
  perform public.set_site_branding(' City Sports ', '', '#0000FF', '');
end $$;
reset role;
select pg_temp.act_as('anon', null);
do $$ declare v_slug text; begin
  assert public.site_info() -> 'brand' = '{"name":"City Sports","logo":null,"primary":"#0000ff","secondary":null}';
  v_slug := public.create_pitch('{}', '{"name":"Biz"}', '{"ask":{"amount":100},"deliverables":["post"]}');
  assert public.get_pitch(v_slug) #>> '{brand,name}' = 'City Sports', 'pitches fall back to the site brand';
end $$;
reset role;

-- 3. Department branding still wins over the site's
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a1');
do $$ declare v_slug text; begin
  perform public.create_team('State');
  perform public.set_team_branding('State Athletics', null, null, null);
  v_slug := public.create_pitch('{}', '{"name":"Biz"}', '{"ask":{"amount":100},"deliverables":["post"]}');
  assert public.get_pitch(v_slug) #>> '{brand,name}' = 'State Athletics';
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a3');
insert into public.prospects (business_name, status) values ('S6 Cafe', 'sent');
reset role;
do $$ begin
  assert (select count(*) from public.due_reminders(now() + interval '19 days') where business_name = 'S6 Cafe') = 1;
  assert (select count(*) from public.due_reminders(now() + interval '20 days') where business_name = 'S6 Cafe') = 0, 'old prospects are left alone';
  assert (select b.brand from public.prospects p, public.reminder_brands(array[p.id]) b where p.business_name = 'S6 Cafe') = 'City Sports';
end $$;

-- 4. Invites: nothing is emailed until the owner asks; each is claimed once
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a1');
select public.invite_athletes(array['ann@s6.test', 'bob@s6.test']);
reset role;
select set_config('s6.ids', (select array_agg(id)::text from public.team_members where email like '%@s6.test'), false);
do $$ begin assert (select count(*) from public.claim_invite_emails()) = 0, 'not queued yet'; end $$;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a3');
do $$ begin assert pg_temp.code('select public.email_invites(current_setting(''s6.ids'')::bigint[])') = '42501', 'not a team owner'; end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a1');
do $$ begin
  assert public.email_invites(current_setting('s6.ids')::bigint[]) = 2;
  assert public.email_invites(current_setting('s6.ids')::bigint[]) = 0, 'already waiting';
  assert public.team_overview() #>> '{members,0,email_status}' = 'queued';
end $$;
reset role;
set role service_role;
do $$ declare r record; n int := 0; begin
  for r in select * from public.claim_invite_emails() loop
    n := n + 1;
    assert r.team = 'State Athletics' and r.token ~ '^[a-f0-9]{32}$';
    perform public.finish_invite_email(r.member_id, r.email = 'ann@s6.test');
  end loop;
  assert n = 2;
  assert (select count(*) from public.claim_invite_emails()) = 0;
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-0000000006a1');
do $$ begin
  assert public.team_overview() #>> '{members,0,email_status}' = 'sent';
  assert public.team_overview() #>> '{members,1,email_status}' = 'failed';
  assert public.email_invites(current_setting('s6.ids')::bigint[]) = 1, 'only the failed one can be resent within the hour';
end $$;
reset role;

-- 5. A crashed or failing send comes back later, five times at most
do $$ declare i int; begin
  for i in 1..5 loop
    assert (select count(*) from public.claim_invite_emails()) = 1, 'attempt ' || i;
    assert (select count(*) from public.claim_invite_emails()) = 0, 'too soon after attempt ' || i;
    update public.team_members set email_tried_at = now() - interval '5 hours' where email = 'bob@s6.test';
  end loop;
  assert (select count(*) from public.claim_invite_emails()) = 0, 'gave up';
end $$;

delete from auth.users where email like '%@s6.test';
delete from public.pitches where business ->> 'name' = 'Biz' and user_id is null;
update private.app_settings set site_name = null, color_primary = null, billing_enabled = (select billing_enabled from saved_settings);
insert into public.admins select * from saved_admins;
\echo sprint6.test.sql passed
