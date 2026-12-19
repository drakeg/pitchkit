-- Sprint 3 database tests. Run via supabase/tests/run.sh on a disposable local Postgres.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.act_as(p_role text, p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), false);
  execute format('set role %I', p_role);
end $$;

-- 1. Fresh install: setup is open and a token exists
do $$ begin
  assert (public.setup_status() ->> 'needs_setup')::boolean, 'fresh install should need setup';
  assert (select count(*) from private.bootstrap_token) = 1, 'one bootstrap token';
end $$;
select token as tok from private.bootstrap_token \gset
select set_config('test.tok', :'tok', false);

-- 2. Anonymous callers cannot claim; a wrong token is rejected
select pg_temp.act_as('anon', null);
do $$ begin
  begin perform public.claim_admin('x'); raise exception 'anon claimed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin perform public.claim_admin(repeat('0', 48)); raise exception 'wrong token accepted';
  exception when insufficient_privilege then null; end;
end $$;

-- 3. Right token: user A becomes admin; setup closes; B cannot reuse it
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000a');
select public.claim_admin(:'tok') as claimed \gset
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000b');
\set QUIET on
do $$ begin
  begin perform public.claim_admin(current_setting('test.tok')); raise exception 'token reused';
  exception when insufficient_privilege then null; when undefined_object then null; end;
  assert not public.is_admin(), 'B must not be admin';
  assert not (public.setup_status() ->> 'needs_setup')::boolean, 'setup should be closed';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.admins) = 1, 'exactly one admin';
  assert (select count(*) from private.bootstrap_token) = 0, 'token consumed';
  assert not exists (select 1 from public.admins where user_id = '00000000-0000-0000-0000-00000000000b');
end $$;

-- 4. Prospect tracker: owner-only rows, server-owned reminder bookkeeping
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000a');
insert into public.prospects (business_name, status, deal_value, reminded_day4_at, sent_at)
values ('Tony''s Pizza', 'drafted', 250, now(), now() - interval '30 days');
do $$ begin
  assert (select sent_at is null and reminded_day4_at is null from public.prospects), 'insert must not forge bookkeeping';
end $$;
update public.prospects set status = 'sent';
update public.prospects set reminded_day4_at = now(), user_id = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select sent_at is not null and reminded_day4_at is null from public.prospects), 'sent sets sent_at; reminders not forgeable';
  assert (select user_id = '00000000-0000-0000-0000-00000000000a' from public.prospects), 'owner cannot be changed';
end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from public.prospects) = 0, 'B must not see A''s prospects';
end $$;
update public.prospects set status = 'no';
reset role;
select pg_temp.act_as('anon', null);
do $$ begin
  begin perform 1 from public.prospects; raise exception 'anon read prospects';
  exception when insufficient_privilege then null; end;
  begin perform public.due_reminders(); raise exception 'anon read reminders';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select status from public.prospects) = 'sent', 'B''s update must not touch A''s row';
end $$;

-- 5. Reminders fire on day 4 and day 10, once each
set role service_role;
do $$
declare v_sent timestamptz := (select sent_at from public.prospects); r record;
begin
  assert (select count(*) from public.due_reminders(v_sent + interval '3 days')) = 0, 'nothing due on day 3';
  select * into r from public.due_reminders(v_sent + interval '4 days 1 minute');
  assert r.day = 4 and r.email = 'a@example.com', 'day 4 due';
  perform public.mark_reminder_sent(r.prospect_id, 4);
  assert (select count(*) from public.due_reminders(v_sent + interval '5 days')) = 0, 'day 4 sent once';
  select * into r from public.due_reminders(v_sent + interval '10 days 1 minute');
  assert r.day = 10, 'day 10 due';
  assert (select count(*) from public.due_reminders(v_sent + interval '10 days 1 minute')) = 1, 'only day 10 at day 10';
  perform public.mark_reminder_sent(r.prospect_id, 10);
  assert (select count(*) from public.due_reminders(v_sent + interval '20 days')) = 0, 'all reminders sent';
end $$;
reset role;

-- A late first run (day 12) sends only day 10, never both
update public.prospects set sent_at = now() - interval '12 days', reminded_day4_at = null, reminded_day10_at = null;
set role service_role;
do $$ begin
  assert (select array_agg(day) from public.due_reminders()) = array[10], 'late run sends day 10 only';
end $$;
reset role;

-- Closed deals stop reminders
update public.prospects set status = 'yes', reminded_day10_at = null;
set role service_role;
do $$ begin assert (select count(*) from public.due_reminders(now() + interval '30 days')) = 0, 'won deals get no reminders'; end $$;
reset role;

-- 6. create_pitch rate limit: 20/hour per anonymous IP, signed-in pitches are linked
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.9, 10.0.0.1"}', false);
select pg_temp.act_as('anon', null);
do $$
declare i int;
begin
  for i in 1..20 loop
    perform public.create_pitch('{}'::jsonb, '{"name":"Biz"}'::jsonb, '{"ask":{"amount":100},"deliverables":["post"]}'::jsonb);
  end loop;
  begin
    perform public.create_pitch('{}'::jsonb, '{}'::jsonb, '{"ask":{"amount":100},"deliverables":["post"]}'::jsonb);
    raise exception 'rate limit not enforced';
  exception when sqlstate 'P0429' then null; end;
end $$;
reset role;
select set_config('request.headers', '{"x-forwarded-for":"198.51.100.7"}', false);
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.create_pitch('{}'::jsonb, '{"name":"Gym"}'::jsonb, '{"ask":{"amount":75},"deliverables":["post"]}'::jsonb);
  assert jsonb_array_length(public.my_pitches()) = 1, 'my_pitches lists own pitch';
  assert public.my_pitches() -> 0 ->> 'business' = 'Gym';
end $$;
reset role;
\echo sprint3.test.sql passed
