-- Sprint 8: daily Stripe re-sync, and business discovery near campus.
-- Everything here is called by server functions with the service role only. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Stripe re-sync
-- ---------------------------------------------------------------------------
alter table private.app_settings add column if not exists last_resync_at timestamptz;
alter table private.app_settings add column if not exists last_resync jsonb; -- counts only

-- What the database believes, so the re-sync writes only what differs. Paged by id, because
-- PostgREST may cap one answer.
create or replace function public.subscription_states(p_after text default '', p_limit int default 500)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.stripe_subscription_id, 'plan', s.plan, 'status', s.status,
      'price_id', s.stripe_price_id, 'period_end', s.current_period_end,
      'cancel_at_period_end', s.cancel_at_period_end, 'live', private.is_live(s.status)) order by s.stripe_subscription_id), '[]'::jsonb)
  from (select * from public.subscriptions where stripe_subscription_id > coalesce(p_after, '')
        order by stripe_subscription_id limit least(greatest(p_limit, 1), 1000)) s;
$$;

create or replace function public.record_resync(p_result jsonb)
returns void language sql volatile security definer set search_path = '' as $$
  update private.app_settings set last_resync_at = now(), last_resync = p_result where singleton;
$$;

create or replace function public.billing_settings(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.admins where user_id = p_user_id),
    'enabled', private.billing_enabled(),
    -- Teams that lose their roster features while billing is on, until their owner buys a license.
    'unlicensed_teams', (select count(*) from public.teams t where not private.owns_plan(t.owner_id, 'team')),
    'last_resync', (select last_resync || jsonb_build_object('at', last_resync_at) from private.app_settings));
$$;

-- ---------------------------------------------------------------------------
-- Business discovery: cache and limits for the map lookups (OpenStreetMap data)
-- ---------------------------------------------------------------------------
create table if not exists private.discovery_cache (
  key text primary key check (length(key) <= 200),
  result jsonb not null,
  fetched_at timestamptz not null default now()
);
create table if not exists private.discovery_pace (
  singleton boolean primary key default true check (singleton),
  next_at timestamptz not null default now()
);
insert into private.discovery_pace (singleton) values (true) on conflict do nothing;

-- Answers from the cache, or lets the caller ask the map servers once:
--   {"result": {...}} | {"wait_ms": n} | {"limited": true}
-- Public map servers allow one request a second, so callers are spaced out across all instances.
create or replace function public.discovery_begin(p_user_id uuid, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_result jsonb; v_at timestamptz;
begin
  if p_user_id is null then raise exception 'sign in first' using errcode = 'P0401'; end if;
  if not private.hit_rate_limit('discover-all:' || p_user_id::text, 120) then return '{"limited": true}'; end if;
  select result into v_result from private.discovery_cache where key = p_key and fetched_at > now() - interval '30 days';
  if found then return jsonb_build_object('result', v_result); end if;
  if not private.hit_rate_limit('discover:' || p_user_id::text, 20) or not private.hit_rate_limit('discover:global', 200) then
    return '{"limited": true}';
  end if;
  update private.discovery_pace set next_at = greatest(next_at, clock_timestamp()) + interval '1100 milliseconds'
   where singleton returning next_at - interval '1100 milliseconds' into v_at;
  return jsonb_build_object('wait_ms', greatest(0, ceil(extract(epoch from v_at - clock_timestamp()) * 1000))::int);
end $$;

create or replace function public.discovery_store(p_key text, p_result jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.discovery_cache where fetched_at < now() - interval '30 days';
  insert into private.discovery_cache (key, result) values (p_key, p_result)
  on conflict (key) do update set result = excluded.result, fetched_at = now();
end $$;

revoke all on function public.subscription_states(text, int), public.record_resync(jsonb), public.billing_settings(uuid),
  public.discovery_begin(uuid, text), public.discovery_store(text, jsonb) from public, anon, authenticated;
grant execute on function public.subscription_states(text, int), public.record_resync(jsonb), public.billing_settings(uuid),
  public.discovery_begin(uuid, text), public.discovery_store(text, jsonb) to service_role;
