-- Sprint 4: plan gating, privileges, stale webhook protection. Purchase flows are in billing.e2e.mjs.
\set ON_ERROR_STOP 1
create function pg_temp.act_as(p_role text, p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), false);
  execute format('set role %I', p_role);
end $$;
create function pg_temp.save() returns text language sql as $$
  select public.create_pitch('{}', '{"name":"Biz"}', '{"ask":{"amount":100},"deliverables":["post"]}') $$;
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'c@example.com');
select set_config('request.headers', '{"x-forwarded-for":"192.0.2.44"}', false);

-- 1. Billing off (default): everything open, including anonymous saves
do $$ begin assert not private.billing_enabled(), 'billing starts off'; end $$;
select pg_temp.act_as('anon', null);
do $$ begin
  assert pg_temp.code('select pg_temp.save()') = 'ok', 'anon can save while billing is off';
  assert (public.my_plan() ->> 'has_pro')::boolean;
end $$;
reset role;
update private.app_settings set billing_enabled = true;

-- 2. Billing on: anonymous saves need an account; Free gets exactly one pitch
select pg_temp.act_as('anon', null);
do $$ begin assert pg_temp.code('select pg_temp.save()') = 'P0401'; end $$;
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000c');
do $$ declare v_slug text; begin
  v_slug := pg_temp.save();
  assert pg_temp.code('select pg_temp.save()') = 'P0402', 'second free pitch refused';
  assert not (public.get_pitch(v_slug) ->> 'pdf')::boolean, 'no PDF export on Free';
  assert public.my_plan() @> '{"plan":"free","pitches_used":1,"pitch_limit":1}';
  assert pg_temp.code($q$insert into public.prospects (business_name) values ('X')$q$) = '42501', 'tracker is Pro';
end $$;
reset role;

-- 3. A lapsed athlete can read and delete tracker rows, not edit them; no reminders go out
insert into public.prospects (user_id, business_name, status) values
  ('00000000-0000-0000-0000-00000000000c', 'Old deal', 'sent');
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000c');
update public.prospects set notes = 'edited';
do $$ begin
  assert (select count(*) = 1 and bool_and(notes is null) from public.prospects), 'readable, not editable';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.due_reminders(now() + interval '5 days') where business_name = 'Old deal') = 0;
end $$;
select pg_temp.act_as('authenticated', '00000000-0000-0000-0000-00000000000c');
delete from public.prospects;
do $$ begin assert (select count(*) from public.prospects) = 0; end $$;

-- 4. Browser roles can't touch billing tables or service RPCs
do $$ declare r text; t text; f text; begin
  foreach t in array array['billing_customers', 'subscriptions', 'teams', 'team_members'] loop
    assert pg_temp.code(format('select 1 from public.%I', t)) = '42501', t || ' readable';
    assert pg_temp.code(format('delete from public.%I', t)) = '42501', t || ' deletable';
  end loop;
end $$;
reset role;
do $$ declare r text; f regprocedure; begin
  foreach r in array array['anon', 'authenticated'] loop
    for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('billing_context', 'link_billing_customer', 'sync_subscription', 'due_reminders', 'mark_reminder_sent',
        'reminder_brands', 'claim_invite_emails', 'finish_invite_email') loop
      assert not has_function_privilege(r, f, 'execute'), r || ' can run ' || f;
    end loop;
  end loop;
  assert not has_function_privilege('anon', 'public.claim_admin()', 'execute');
  assert (select bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'), 'RLS on every table';
end $$;

-- 5. sync_subscription: a stale read never overwrites a newer one; deleted users don't break it
do $$ declare u uuid := '00000000-0000-0000-0000-00000000000c'; begin
  perform public.sync_subscription('sub_s', 'cus_s', u, 'pro', 'canceled', 'p', now(), false, now());
  perform public.sync_subscription('sub_s', 'cus_s', u, 'pro', 'active', 'p', now(), false, now() - interval '1 minute');
  assert private.plan_for(u) = 'free', 'stale event must not reactivate';
  perform public.sync_subscription('sub_s', 'cus_s', u, 'pro', 'past_due', 'p', now(), false, now() + interval '1 second');
  assert private.plan_for(u) = 'pro', 'past_due keeps access while Stripe retries';
  perform public.sync_subscription('sub_s', 'cus_s', u, 'pro', 'unpaid', 'p', now(), false, now() + interval '2 seconds');
  assert private.plan_for(u) = 'free';
  perform public.sync_subscription('sub_gone', 'cus_gone', gen_random_uuid(), 'team', 'active', 'p', now(), false, now());
end $$;

-- 6. Founding pricing: confirmed lead emails before the cutoff only
insert into public.leads (email, source) values ('C@example.com', 'hero');
do $$ declare u uuid := '00000000-0000-0000-0000-00000000000c'; begin
  assert (public.billing_context(u) ->> 'founding')::boolean, 'lead, case-insensitive';
  update auth.users set email_confirmed_at = null where id = u;
  assert not (public.billing_context(u) ->> 'founding')::boolean, 'unconfirmed email';
  update auth.users set email_confirmed_at = now() where id = u;
  update private.app_settings set founding_cutoff = now() - interval '1 day';
  assert not (public.billing_context(u) ->> 'founding')::boolean, 'joined after cutoff';
  update private.app_settings set founding_cutoff = null;
end $$;
\echo sprint4.test.sql passed
