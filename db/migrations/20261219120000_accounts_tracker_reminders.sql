-- Sprint 3: accounts, first-run admin setup, prospect tracker, follow-up reminders,
-- and rate limiting on create_pitch.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- First-run admin setup
-- ---------------------------------------------------------------------------
-- Exactly one bootstrap token exists until the first admin claims it. The token
-- is generated inside the database and never enters the repo; the operator reads
-- it once from the SQL editor:  select token from private.bootstrap_token;
create table if not exists private.bootstrap_token (
  singleton boolean primary key default true check (singleton),
  token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- Fresh installs (no admin yet) get a token; existing installs are left alone.
insert into private.bootstrap_token (singleton)
select true where not exists (select 1 from public.admins)
on conflict do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create or replace function public.setup_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('needs_setup', not exists (select 1 from public.admins));
$$;

-- Atomic claim: the DELETE takes the token row's lock, so of any number of
-- concurrent callers exactly one deletes it and becomes admin; the rest get 0 rows.
create or replace function public.claim_admin(p_token text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_claimed int;
begin
  if v_uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  delete from private.bootstrap_token
   where p_token is not null and length(p_token) = 48 and token = p_token;
  get diagnostics v_claimed = row_count;
  if v_claimed = 0 then
    raise exception 'setup is closed or the token is wrong' using errcode = '42501';
  end if;
  insert into public.admins (user_id) values (v_uid);
  return true;
end $$;

revoke all on function public.is_admin(), public.setup_status(), public.claim_admin(text) from public;
grant execute on function public.is_admin(), public.setup_status() to anon, authenticated;
grant execute on function public.claim_admin(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Pitches: link to the signed-in owner, list own pitches
-- ---------------------------------------------------------------------------
alter table public.pitches add column if not exists user_id uuid references auth.users (id) on delete set null;
create index if not exists pitches_user_id_idx on public.pitches (user_id);

create or replace function public.my_pitches()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'slug', p.slug, 'business', p.business ->> 'name',
           'amount', p.pitch #>> '{ask,amount}', 'created_at', p.created_at)
         order by p.created_at desc), '[]'::jsonb)
  from (select * from public.pitches where user_id = (select auth.uid()) order by created_at desc limit 200) p;
$$;
revoke all on function public.my_pitches() from public;
grant execute on function public.my_pitches() to authenticated;

-- ---------------------------------------------------------------------------
-- Rate limiting for create_pitch
-- ---------------------------------------------------------------------------
-- Fixed one-hour windows keyed by a hash of the user id (signed in) or client IP
-- (anonymous), plus a global ceiling so a botnet can't fill the table.
create table if not exists private.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

create or replace function private.hit_rate_limit(p_bucket text, p_limit int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hits int; v_window timestamptz := date_trunc('hour', now());
begin
  insert into private.rate_limits (bucket, window_start, hits) values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = private.rate_limits.hits + 1
  returning hits into v_hits;
  -- Opportunistic cleanup of old windows (~1% of calls).
  if random() < 0.01 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;
revoke all on function private.hit_rate_limit(text, int) from public;

create or replace function private.client_key()
returns text language sql stable set search_path = '' as $$
  select case
    when auth.uid() is not null then 'u:' || auth.uid()::text
    else 'ip:' || encode(extensions.digest(coalesce(
      split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1),
      'unknown'), 'sha256'), 'hex')
  end;
$$;
revoke all on function private.client_key() from public;

create or replace function public.create_pitch(p_profile jsonb, p_business jsonb, p_pitch jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text; v_key text := private.client_key();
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
  insert into public.pitches (profile, business, pitch, user_id)
  values (p_profile, p_business, p_pitch, auth.uid())
  returning slug into v_slug;
  return v_slug;
end $$;
revoke all on function public.create_pitch(jsonb, jsonb, jsonb) from public;
grant execute on function public.create_pitch(jsonb, jsonb, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Prospect tracker
-- ---------------------------------------------------------------------------
create table if not exists public.prospects (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  business_name text not null check (length(business_name) between 1 and 120),
  contact text check (length(contact) <= 200),
  pitch_slug text check (pitch_slug ~ '^[a-f0-9]{32}$'),
  status text not null default 'drafted' check (status in ('drafted', 'sent', 'follow-up', 'yes', 'no')),
  deal_value numeric(10, 2) check (deal_value >= 0 and deal_value < 1000000),
  notes text check (length(notes) <= 2000),
  sent_at timestamptz,
  reminded_day4_at timestamptz,
  reminded_day10_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists prospects_user_id_idx on public.prospects (user_id);
create index if not exists prospects_due_idx on public.prospects (sent_at) where status in ('sent', 'follow-up');

alter table public.prospects enable row level security;
revoke all on public.prospects from anon;
grant select, insert, update, delete on public.prospects to authenticated;

drop policy if exists prospects_owner on public.prospects;
create policy prospects_owner on public.prospects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Clients can't forge reminder bookkeeping: the trigger owns sent_at / reminded_*.
create or replace function private.prospects_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.sent_at := case when new.status in ('sent', 'follow-up') then now() end;
    new.reminded_day4_at := null; new.reminded_day10_at := null;
  elsif current_user in ('authenticated', 'anon') then
    new.user_id := old.user_id;
    new.reminded_day4_at := old.reminded_day4_at; new.reminded_day10_at := old.reminded_day10_at;
    if new.status in ('sent', 'follow-up') and old.status not in ('sent', 'follow-up') then
      new.sent_at := now(); new.reminded_day4_at := null; new.reminded_day10_at := null;
    else
      new.sent_at := old.sent_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists prospects_touch on public.prospects;
create trigger prospects_touch before insert or update on public.prospects
  for each row execute function private.prospects_touch();

-- ---------------------------------------------------------------------------
-- Reminders (called by the send-reminders edge function with the service role)
-- ---------------------------------------------------------------------------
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
  order by p.sent_at
  limit 500;
$$;

create or replace function public.mark_reminder_sent(p_prospect_id bigint, p_day int)
returns void language sql volatile security definer set search_path = '' as $$
  update public.prospects set
    reminded_day4_at = case when p_day = 4 then now() else reminded_day4_at end,
    -- Sending day 10 also closes day 4 so a late run never sends both.
    reminded_day10_at = case when p_day = 10 then now() else reminded_day10_at end
  where id = p_prospect_id;
  update public.prospects set reminded_day4_at = coalesce(reminded_day4_at, now())
  where id = p_prospect_id and p_day = 10;
$$;

revoke all on function public.due_reminders(timestamptz), public.mark_reminder_sent(bigint, int) from public, anon, authenticated;
grant execute on function public.due_reminders(timestamptz), public.mark_reminder_sent(bigint, int) to service_role;
