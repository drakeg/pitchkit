-- Sprint 4: Stripe subscriptions, Team License rosters and plan gating.
-- Safe to re-run. Gating stays OFF until the operator turns billing on:
--   update private.app_settings set billing_enabled = true;
-- With billing off (the default, and the self-host default) every feature is unlocked.

create table if not exists private.app_settings (
  singleton boolean primary key default true check (singleton),
  billing_enabled boolean not null default false,
  free_pitch_limit int not null default 1 check (free_pitch_limit >= 0),
  -- Leads created before this moment get founding-user pricing; null = every lead.
  founding_cutoff timestamptz
);
insert into private.app_settings (singleton) values (true) on conflict do nothing;

-- Sprint 3 revoked this from PUBLIC only; Supabase also grants anon directly.
revoke execute on function public.claim_admin(text) from anon;

-- ---------------------------------------------------------------------------
-- Billing records. Written only by the Stripe edge functions (service role RPCs).
-- No card data: only Stripe ids and subscription state.
-- ---------------------------------------------------------------------------
create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  stripe_subscription_id text primary key,
  stripe_customer_id text not null,
  user_id uuid references auth.users (id) on delete set null,
  plan text not null check (plan in ('pro', 'team')),
  status text not null,
  stripe_price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  synced_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user_id_idx on public.subscriptions (user_id);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  email text not null check (email = lower(email) and length(email) <= 254),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  user_id uuid unique references auth.users (id) on delete cascade, -- one team per athlete
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  unique (team_id, email)
);

alter table public.billing_customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on public.billing_customers, public.subscriptions, public.teams, public.team_members from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Entitlements
-- ---------------------------------------------------------------------------
-- past_due keeps access while Stripe retries the card; Stripe then moves the
-- subscription to canceled/unpaid, which ends it.
create or replace function private.is_live(p_status text)
returns boolean language sql immutable set search_path = '' as $$
  select p_status in ('active', 'trialing', 'past_due');
$$;

create or replace function private.owns_plan(p_user uuid, p_plan text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.subscriptions s
                 where s.user_id = p_user and s.plan = p_plan and private.is_live(s.status));
$$;

create or replace function private.plan_for(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then 'free'
    when private.owns_plan(p_user, 'team') then 'team'
    when exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id
                 where m.user_id = p_user and private.owns_plan(t.owner_id, 'team')) then 'team'
    when private.owns_plan(p_user, 'pro') then 'pro'
    else 'free' end;
$$;

create or replace function private.billing_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select billing_enabled from private.app_settings), false);
$$;

create or replace function private.has_pro_for(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.billing_enabled() or private.plan_for(p_user) <> 'free';
$$;
revoke all on function private.is_live(text), private.owns_plan(uuid, text), private.plan_for(uuid),
  private.billing_enabled(), private.has_pro_for(uuid) from public;

-- Callable from RLS policies; only ever answers for the caller.
create or replace function public.has_pro()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_pro_for((select auth.uid()));
$$;

create or replace function public.my_plan()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_plan text := private.plan_for(auth.uid());
  v_pro boolean := private.has_pro_for(auth.uid());
  v_limit int := (select free_pitch_limit from private.app_settings);
  v_used int; v_sub public.subscriptions; v_team jsonb;
begin
  select count(*) into v_used from public.pitches where user_id = v_uid;
  -- Most relevant own subscription: live first, team before pro, then newest.
  select * into v_sub from public.subscriptions s where s.user_id = v_uid
   order by private.is_live(s.status) desc, (s.plan = 'team') desc, s.created_at desc limit 1;
  select jsonb_build_object('name', t.name, 'role', case when t.owner_id = v_uid then 'owner' else 'athlete' end)
    into v_team
    from public.teams t left join public.team_members m on m.team_id = t.id and m.user_id = v_uid
   where v_uid is not null and (t.owner_id = v_uid or m.id is not null)
   order by (t.owner_id = v_uid) desc limit 1;
  return jsonb_build_object(
    'billing_enabled', private.billing_enabled(), 'plan', v_plan, 'has_pro', v_pro,
    'pitches_used', v_used, 'pitch_limit', case when v_pro then null else v_limit end,
    'subscription', case when v_sub.stripe_subscription_id is not null then jsonb_build_object(
      'plan', v_sub.plan, 'status', v_sub.status, 'live', private.is_live(v_sub.status),
      'current_period_end', v_sub.current_period_end, 'cancel_at_period_end', v_sub.cancel_at_period_end) end,
    'can_manage_billing', exists (select 1 from public.billing_customers where user_id = v_uid),
    'team', v_team);
end $$;

revoke all on function public.has_pro(), public.my_plan() from public, anon, authenticated;
grant execute on function public.has_pro(), public.my_plan() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Gates
-- ---------------------------------------------------------------------------
create or replace function public.create_pitch(p_profile jsonb, p_business jsonb, p_pitch jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text; v_key text := private.client_key(); v_uid uuid := auth.uid();
begin
  if jsonb_typeof(p_profile) <> 'object' or jsonb_typeof(p_business) <> 'object' or jsonb_typeof(p_pitch) <> 'object' then
    raise exception 'invalid pitch payload' using errcode = '22023';
  end if;
  if coalesce((p_pitch #>> '{ask,amount}')::numeric, 0) <= 0
     or coalesce(jsonb_array_length(p_pitch -> 'deliverables'), 0) = 0 then
    raise exception 'pitch must include a price and deliverables' using errcode = '22023';
  end if;
  if not private.hit_rate_limit(v_key, case when v_key like 'u:%' then 60 else 20 end)
     or not private.hit_rate_limit('global', 2000) then
    raise exception 'too many pitches saved; try again in an hour' using errcode = 'P0429';
  end if;
  if private.billing_enabled() then
    if v_uid is null then
      raise exception 'sign in to save a pitch' using errcode = 'P0401';
    end if;
    if private.plan_for(v_uid) = 'free' then
      -- Serialize per user so parallel requests can't both use the last free pitch.
      perform pg_advisory_xact_lock(hashtextextended('free-pitch:' || v_uid::text, 0));
      if (select count(*) from public.pitches where user_id = v_uid)
         >= (select free_pitch_limit from private.app_settings) then
        raise exception 'free plan pitch limit reached' using errcode = 'P0402';
      end if;
    end if;
  end if;
  insert into public.pitches (profile, business, pitch, user_id)
  values (p_profile, p_business, p_pitch, v_uid)
  returning slug into v_slug;
  return v_slug;
end $$;

-- 'pdf' tells the shared page whether the pitch's owner has PDF export.
create or replace function public.get_pitch(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pitch', p.pitch, 'created_at', p.created_at, 'pdf', private.has_pro_for(p.user_id))
  from public.pitches p
  where p_slug ~ '^[a-f0-9]{32}$' and p.slug = p_slug;
$$;

-- Tracker: adding and editing need Pro/Team. After a downgrade athletes can still
-- read, export and delete their own rows.
drop policy if exists prospects_owner on public.prospects;
drop policy if exists prospects_read on public.prospects;
drop policy if exists prospects_delete on public.prospects;
drop policy if exists prospects_insert on public.prospects;
drop policy if exists prospects_update on public.prospects;
create policy prospects_read on public.prospects for select to authenticated using (user_id = (select auth.uid()));
create policy prospects_delete on public.prospects for delete to authenticated using (user_id = (select auth.uid()));
create policy prospects_insert on public.prospects for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_pro()));
create policy prospects_update on public.prospects for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_pro()))
  with check (user_id = (select auth.uid()));

create or replace function public.due_reminders(p_now timestamptz default now())
returns table (prospect_id bigint, day int, email text, business_name text, pitch_slug text)
language sql stable security definer set search_path = '' as $$
  select p.id, d.day, u.email::text, p.business_name, p.pitch_slug
  from public.prospects p
  join auth.users u on u.id = p.user_id
  cross join lateral (values (4), (10)) d(day)
  where p.status in ('sent', 'follow-up') and p.sent_at is not null and u.email is not null
    and p_now >= p.sent_at + make_interval(days => d.day)
    and ((d.day = 4 and p.reminded_day4_at is null and p_now < p.sent_at + interval '10 days')
      or (d.day = 10 and p.reminded_day10_at is null))
    and private.has_pro_for(p.user_id)
  order by p.sent_at
  limit 500;
$$;

-- ---------------------------------------------------------------------------
-- Service-role RPCs used by the billing and stripe-webhook edge functions
-- ---------------------------------------------------------------------------
create or replace function public.billing_context(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'customer_id', (select stripe_customer_id from public.billing_customers where user_id = p_user_id),
    'founding', exists (
      select 1 from auth.users u join public.leads l on lower(l.email) = lower(u.email)
      where u.id = p_user_id and u.email_confirmed_at is not null
        and l.created_at < coalesce((select founding_cutoff from private.app_settings), 'infinity')),
    -- unpaid still belongs in the portal, not in a second checkout
    'plans', coalesce((select jsonb_agg(distinct plan) from public.subscriptions
      where user_id = p_user_id and (private.is_live(status) or status = 'unpaid')), '[]'::jsonb));
$$;

create or replace function public.link_billing_customer(p_user_id uuid, p_customer_id text)
returns text language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.billing_customers (user_id, stripe_customer_id) values (p_user_id, p_customer_id)
  on conflict (user_id) do nothing;
  return (select stripe_customer_id from public.billing_customers where user_id = p_user_id);
end $$;

-- Upserts one subscription from a fresh Stripe read. p_synced_at is when that read
-- started, so a slow, stale webhook can never overwrite a newer state.
-- Returns the user's own live Pro subscriptions that a live Team License replaces.
create or replace function public.sync_subscription(
  p_subscription_id text, p_customer_id text, p_user_id uuid, p_plan text, p_status text, p_price_id text,
  p_period_end timestamptz, p_cancel_at_period_end boolean, p_synced_at timestamptz, p_team_name text default null)
returns text[] language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid;
begin
  v_user := coalesce((select id from auth.users where id = p_user_id),
                     (select user_id from public.billing_customers where stripe_customer_id = p_customer_id));
  insert into public.subscriptions as s (stripe_subscription_id, stripe_customer_id, user_id, plan, status,
    stripe_price_id, current_period_end, cancel_at_period_end, synced_at)
  values (p_subscription_id, p_customer_id, v_user, p_plan, p_status, p_price_id, p_period_end,
    coalesce(p_cancel_at_period_end, false), p_synced_at)
  on conflict (stripe_subscription_id) do update set
    user_id = coalesce(excluded.user_id, s.user_id), plan = excluded.plan, status = excluded.status,
    stripe_price_id = excluded.stripe_price_id, current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end, synced_at = excluded.synced_at
  where s.synced_at <= excluded.synced_at;

  if v_user is null or not private.owns_plan(v_user, 'team') then return '{}'; end if;
  insert into public.teams (owner_id, name)
  values (v_user, coalesce(nullif(left(btrim(p_team_name), 120), ''), 'My team'))
  on conflict (owner_id) do nothing;
  return coalesce((select array_agg(stripe_subscription_id) from public.subscriptions
    where user_id = v_user and plan = 'pro' and private.is_live(status) and not cancel_at_period_end), '{}');
end $$;

revoke all on function public.billing_context(uuid), public.link_billing_customer(uuid, text),
  public.sync_subscription(text, text, uuid, text, text, text, timestamptz, boolean, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.billing_context(uuid), public.link_billing_customer(uuid, text),
  public.sync_subscription(text, text, uuid, text, text, text, timestamptz, boolean, timestamptz, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Team roster (department admin = team owner)
-- ---------------------------------------------------------------------------
create or replace function public.team_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'active', private.owns_plan(t.owner_id, 'team'),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'email', m.email, 'joined_at', m.joined_at,
        'invited_at', m.invited_at, 'token', case when m.user_id is null then m.token end) order by m.email)
      from public.team_members m where m.team_id = t.id), '[]'::jsonb))
  from public.teams t where t.owner_id = (select auth.uid());
$$;

create or replace function public.rename_team(p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'team name must be 1-120 characters' using errcode = '22023';
  end if;
  update public.teams set name = btrim(p_name) where owner_id = auth.uid();
  if not found then raise exception 'no team' using errcode = '42501'; end if;
end $$;

-- Adds invites in bulk; addresses already on the roster are skipped. Returns how many were added.
create or replace function public.invite_athletes(p_emails text[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare v_team uuid; v_added int; v_bad text;
begin
  -- Row lock serializes parallel imports so the roster cap holds.
  select id into v_team from public.teams where owner_id = auth.uid() for update;
  if v_team is null or not private.owns_plan(auth.uid(), 'team') then
    raise exception 'an active Team License is required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_emails), 0) not between 1 and 500 then
    raise exception 'invite 1-500 athletes at a time' using errcode = '22023';
  end if;
  select e into v_bad from unnest(p_emails) e
   where e is null or length(btrim(e)) > 254 or btrim(e) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' limit 1;
  if found then raise exception 'invalid email in list' using errcode = '22023'; end if;
  insert into public.team_members (team_id, email)
  select distinct v_team, lower(btrim(e)) from unnest(p_emails) e
  on conflict (team_id, email) do nothing;
  get diagnostics v_added = row_count;
  if (select count(*) from public.team_members where team_id = v_team) > 1000 then
    raise exception 'roster is limited to 1000 athletes' using errcode = '22023';
  end if;
  return v_added;
end $$;

create or replace function public.remove_team_member(p_id bigint)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.team_members m using public.teams t
  where m.id = p_id and t.id = m.team_id and t.owner_id = (select auth.uid());
$$;

create or replace function public.leave_team()
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.team_members where user_id = (select auth.uid());
$$;

-- What an invite link shows before sign-in. The address is masked.
create or replace function public.invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('team', t.name, 'email_hint', left(m.email, 1) || '***@' || split_part(m.email, '@', 2),
    'accepted', m.user_id is not null, 'active', private.owns_plan(t.owner_id, 'team'))
  from public.team_members m join public.teams t on t.id = m.team_id
  where p_token ~ '^[a-f0-9]{32}$' and m.token = p_token;
$$;

-- The invite is bound to its address, so a forwarded link can't use up the license.
create or replace function public.accept_invite(p_token text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_m public.team_members; v_t public.teams; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'sign in first' using errcode = 'P0401'; end if;
  select * into v_m from public.team_members where token = p_token for update;
  if not found then raise exception 'invite not found' using errcode = 'P0404'; end if;
  select * into v_t from public.teams where id = v_m.team_id;
  if v_m.user_id = v_uid then return v_t.name; end if;
  if v_m.user_id is not null or not exists (
      select 1 from auth.users u where u.id = v_uid and lower(u.email) = v_m.email and u.email_confirmed_at is not null) then
    raise exception 'invite belongs to another email' using errcode = 'P0403';
  end if;
  if not private.owns_plan(v_t.owner_id, 'team') then
    raise exception 'team license is not active' using errcode = 'P0402';
  end if;
  begin
    update public.team_members set user_id = v_uid, joined_at = now() where id = v_m.id;
  exception when unique_violation then
    raise exception 'already on another team' using errcode = 'P0409';
  end;
  return v_t.name;
end $$;

revoke all on function public.team_overview(), public.rename_team(text), public.invite_athletes(text[]),
  public.remove_team_member(bigint), public.leave_team(), public.invite_info(text), public.accept_invite(text)
  from public, anon, authenticated;
grant execute on function public.team_overview(), public.rename_team(text), public.invite_athletes(text[]),
  public.remove_team_member(bigint), public.leave_team(), public.accept_invite(text) to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
