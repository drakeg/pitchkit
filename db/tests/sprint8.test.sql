-- Sprint 8: re-sync and discovery functions are service-role only; cache, limits and pacing work.
\set ON_ERROR_STOP 1
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;

do $$ declare r text; q text; begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    foreach q in array array['subscription_states()', 'record_resync(''{}'')', 'billing_settings(null)',
      'discovery_begin(gen_random_uuid(), ''k'')', 'discovery_store(''k'', ''{}'')'] loop
      assert pg_temp.code('select public.' || q) = '42501', r || ' ' || q;
    end loop;
    assert pg_temp.code('select * from private.discovery_cache') = '42501', r;
    reset role;
  end loop;
end $$;

insert into public.subscriptions (stripe_subscription_id, stripe_customer_id, plan, status, synced_at)
  values ('sub_s8a', 'c', 'pro', 'active', now()), ('sub_s8b', 'c', 'pro', 'canceled', now());
set role service_role;
do $$ declare u uuid := gen_random_uuid(); r jsonb; w int; begin
  r := public.subscription_states('sub_s8', 1);
  assert r #>> '{0,id}' = 'sub_s8a' and (r #>> '{0,live}')::boolean and jsonb_array_length(r) = 1;
  assert not (public.subscription_states('sub_s8a', 1) #>> '{0,live}')::boolean;
  assert public.subscription_states('zzz') = '[]';
  assert public.billing_settings(null) -> 'last_resync' = 'null';
  perform public.record_resync('{"checked": 2}');
  assert (public.billing_settings(null) #>> '{last_resync,checked}')::int = 2 and public.billing_settings(null) #>> '{last_resync,at}' is not null;

  -- Two misses in a row are spaced at least a second apart
  assert (public.discovery_begin(u, 'town') ->> 'wait_ms')::int = 0;
  w := (public.discovery_begin(u, 'town2') ->> 'wait_ms')::int;
  assert w between 900 and 1100, w::text;
  perform public.discovery_store('town', '{"place": "Town"}');
  assert public.discovery_begin(u, 'town') #>> '{result,place}' = 'Town';
  -- 20 new searches an hour; cached ones still answer after that
  for i in 3..20 loop assert public.discovery_begin(u, 'town' || i) ? 'wait_ms', i::text; end loop;
  assert (public.discovery_begin(u, 'town21') ->> 'limited')::boolean;
  assert public.discovery_begin(u, 'town') ? 'result';
  assert public.discovery_begin(gen_random_uuid(), 'town21') ? 'wait_ms', 'limits are per user';
  assert pg_temp.code($q$select public.discovery_begin(null, 'town')$q$) = 'P0401';
end $$;
reset role;
-- Old answers are looked up again, and cleared when something new is stored
update private.discovery_cache set fetched_at = now() - interval '31 days' where key = 'town';
do $$ begin
  assert public.discovery_begin(gen_random_uuid(), 'town') ? 'wait_ms';
  perform public.discovery_store('other', '{}');
  assert not exists (select 1 from private.discovery_cache where key = 'town');
end $$;
delete from public.subscriptions where stripe_subscription_id like 'sub_s8%';
delete from private.discovery_cache; delete from private.rate_limits where bucket like 'discover%';
update private.discovery_pace set next_at = now();
update private.app_settings set last_resync = null, last_resync_at = null;
