-- Mad Mallard auth and admin starter: profiles, first-run admin, sign-up
-- attribution, anonymous page views, removal requests and admin RPCs.
-- Every table has RLS. Admin checks run server-side in public.is_admin().
-- Safe to run on a project that already has users, and safe to run twice.

-- ---------- tables ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null default '' check (char_length(name) <= 120),
  is_admin boolean not null default false,
  is_owner boolean not null default false, -- the only role that can add or remove admins
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint owner_is_admin check (is_admin or not is_owner)
);

-- One row per account, written by the sign-up trigger. Attribution only.
create table if not exists public.registrations (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  source text check (source ~ '^[a-z0-9._-]{1,40}$'),
  medium text check (medium ~ '^[a-z0-9._-]{1,40}$'),
  campaign text check (campaign ~ '^[a-z0-9._-]{1,80}$'),
  variant text check (variant in ('a', 'b'))
);

-- One row per browser session per page. No IP, no user agent, no identifiers.
create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  path text not null check (path ~ '^/[A-Za-z0-9/_-]{0,39}$'),
  source text check (source ~ '^[a-z0-9._-]{1,40}$'),
  medium text check (medium ~ '^[a-z0-9._-]{1,40}$'),
  campaign text check (campaign ~ '^[a-z0-9._-]{1,80}$'),
  variant text check (variant in ('a', 'b'))
);

create table if not exists public.removal_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  handled_at timestamptz
);

-- Branding and ordinary settings, edited at /admin/settings. One row, all of it public.
create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  app_name text check (char_length(app_name) between 1 and 60),
  logo_url text check (char_length(logo_url) <= 500 and logo_url ~ '^https://[^\s"''<>]+$'),
  accent text check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  support_email text check (char_length(support_email) <= 254 and support_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  removal_days int check (removal_days between 1 and 90),
  signups_enabled boolean not null default true
);
insert into public.app_settings (id) values (true) on conflict (id) do nothing;

-- Who changed what in the admin area. Holds ids, never the email of a removed person.
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor uuid references auth.users (id) on delete set null,
  action text not null,
  target uuid references auth.users (id) on delete set null,
  detail text not null default ''
);

-- Accounts that existed before this migration get a profile too (never admin).
insert into public.profiles (id, email, created_at)
select u.id, lower(u.email), u.created_at from auth.users u where u.email is not null
on conflict (id) do nothing;

-- ---------- helpers ----------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.is_admin and p.disabled_at is null)
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.is_owner and p.disabled_at is null)
$$;

create or replace function public.log_admin(action text, target uuid default null, detail text default '') returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_audit (actor, action, target, detail) values (auth.uid(), action, target, detail)
$$;

-- Use this in your app's own policies. A disabled user's access token keeps
-- working until it expires, so "to authenticated" alone does not lock them out.
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.disabled_at is null)
$$;

-- Lets /setup show itself only until the first admin exists. Returns a boolean, nothing else.
create or replace function public.admin_exists() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where is_admin)
$$;

-- Keep a value only if it matches the pattern; sign-up must never fail on bad metadata.
create or replace function public.clean_tag(v text, pattern text) returns text
language sql immutable set search_path = '' as $$
  select case when v ~ pattern then v end
$$;

-- App-owned hook: delete rows your app stores by email address outside the account.
-- Created once and never replaced here, so your own version survives a re-run.
do $do$ begin
  if to_regprocedure('public.delete_email_data(text)') is null then
    create function public.delete_email_data(e text) returns void
    language plpgsql security definer set search_path = '' as $$
    begin
      if to_regclass('public.leads') is not null then
        execute 'delete from public.leads where lower(email) = $1' using e;
      end if;
    end $$;
  end if;
end $do$;

-- ---------- sign-up trigger: profile + registration ----------

create or replace function public.starter_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  make_admin boolean := false;
begin
  -- First-run setup: /setup signs up with setup_admin=true. It only counts while
  -- no admin exists. The lock makes simultaneous setups take turns, so one wins.
  if coalesce(m->>'setup_admin', '') = 'true' then
    perform pg_advisory_xact_lock(hashtext('starter_first_admin'));
    make_admin := not exists (select 1 from public.profiles where is_admin);
  end if;
  if not make_admin and not (select s.signups_enabled from public.app_settings s) then
    raise exception 'signups are closed';
  end if;
  insert into public.profiles (id, email, name, is_admin, is_owner)
  values (new.id, lower(coalesce(new.email, '')), left(coalesce(m->>'name', ''), 120), make_admin, make_admin);
  -- The owner setting up the app isn't a registration.
  if make_admin then return new; end if;
  insert into public.registrations (user_id, source, medium, campaign, variant)
  values (new.id,
          public.clean_tag(m->>'utm_source', '^[a-z0-9._-]{1,40}$'),
          public.clean_tag(m->>'utm_medium', '^[a-z0-9._-]{1,40}$'),
          public.clean_tag(m->>'utm_campaign', '^[a-z0-9._-]{1,80}$'),
          public.clean_tag(m->>'variant', '^(a|b)$'));
  return new;
end $$;

drop trigger if exists starter_on_auth_user_created on auth.users;
create trigger starter_on_auth_user_created after insert on auth.users
  for each row execute function public.starter_handle_new_user();

-- Keep profiles.email in step when a user changes their address.
create or replace function public.starter_handle_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end $$;

drop trigger if exists starter_on_auth_user_email_changed on auth.users;
create trigger starter_on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.starter_handle_email_change();

-- ---------- RLS and grants ----------

alter table public.profiles enable row level security;
alter table public.registrations enable row level security;
alter table public.page_views enable row level security;
alter table public.removal_requests enable row level security;
alter table public.app_settings enable row level security;
alter table public.admin_audit enable row level security;

revoke all on public.profiles, public.registrations, public.page_views, public.removal_requests,
  public.app_settings, public.admin_audit
  from anon, authenticated;

-- profiles: read your own row, edit your own name. Roles and disabled_at are not grantable to the browser.
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and public.is_active())
  with check (id = (select auth.uid()) and public.is_active());
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;

-- Anonymous visitors: column-level INSERT only.
drop policy if exists "anon can insert page views" on public.page_views;
create policy "anon can insert page views" on public.page_views for insert to anon with check (true);
drop policy if exists "anon can insert removal requests" on public.removal_requests;
create policy "anon can insert removal requests" on public.removal_requests
  for insert to anon with check (handled_at is null);
grant insert (path, source, medium, campaign, variant) on public.page_views to anon;
grant insert (email) on public.removal_requests to anon;

-- Admin reads. Writes go through the RPCs below.
drop policy if exists "admin reads registrations" on public.registrations;
create policy "admin reads registrations" on public.registrations for select to authenticated using (public.is_admin());
drop policy if exists "admin reads page views" on public.page_views;
create policy "admin reads page views" on public.page_views for select to authenticated using (public.is_admin());
drop policy if exists "admin reads removal requests" on public.removal_requests;
create policy "admin reads removal requests" on public.removal_requests for select to authenticated using (public.is_admin());
drop policy if exists "admin reads audit" on public.admin_audit;
create policy "admin reads audit" on public.admin_audit for select to authenticated using (public.is_admin());
grant select on public.registrations, public.page_views, public.removal_requests, public.admin_audit to authenticated;

-- Settings are shown on public pages, so everyone can read them.
drop policy if exists "everyone reads settings" on public.app_settings;
create policy "everyone reads settings" on public.app_settings for select to anon, authenticated using (true);
grant select on public.app_settings to anon, authenticated;

grant all on public.profiles, public.registrations, public.page_views, public.removal_requests,
  public.app_settings, public.admin_audit to service_role;

-- ---------- admin RPCs (each checks is_admin() server-side) ----------

create or replace function public.admin_users(q text default '')
returns table (user_id uuid, email text, name text, is_admin boolean, is_owner boolean, disabled_at timestamptz,
               created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select p.id, p.email, p.name, p.is_admin, p.is_owner, p.disabled_at, p.created_at, u.last_sign_in_at,
           u.email_confirmed_at is not null
    from public.profiles p
    join auth.users u on u.id = p.id
    where coalesce(q, '') = '' or p.email ilike '%' || q || '%' or p.name ilike '%' || q || '%'
    order by p.created_at desc
    limit 500;
end $$;

-- Disable or re-enable an account. Disabled users are also banned in Auth, which
-- blocks new sign-ins and token refreshes. Only the owner can disable another admin.
create or replace function public.admin_set_disabled(target uuid, disabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'you cannot disable your own account'; end if;
  if not public.is_owner() and exists (select 1 from public.profiles where id = target and is_admin) then
    raise exception 'only the owner can disable an admin' using errcode = '42501';
  end if;
  update public.profiles set disabled_at = case when disabled then now() end where id = target;
  if not found then raise exception 'user not found'; end if;
  perform public.log_admin(case when disabled then 'disabled user' else 'enabled user' end, target);
  -- A finite date, because Auth reads this column as an ordinary timestamp.
  update auth.users set banned_until = case when disabled then now() + interval '100 years' end where id = target;
end $$;

-- Add or remove an admin. Owner only; an owner's own role can't be changed here.
create or replace function public.admin_set_admin(target uuid, make_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.profiles set is_admin = make_admin where id = target and not is_owner;
  if not found then raise exception 'user not found or is an owner'; end if;
  perform public.log_admin(case when make_admin then 'made admin' else 'removed admin' end, target);
end $$;

-- Table checks validate every value.
create or replace function public.admin_save_settings(p_app_name text, p_logo_url text, p_accent text,
  p_support_email text, p_removal_days int, p_signups_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.app_settings set app_name = nullif(trim(p_app_name), ''), logo_url = nullif(trim(p_logo_url), ''),
    accent = nullif(trim(p_accent), ''), support_email = nullif(trim(p_support_email), ''),
    removal_days = p_removal_days, signups_enabled = coalesce(p_signups_enabled, true) where id;
  perform public.log_admin('changed settings', null, case when p_signups_enabled then 'sign-ups open' else 'sign-ups closed' end);
end $$;

-- Newest admin actions first, with current emails looked up at read time.
create or replace function public.admin_activity()
returns table (id bigint, created_at timestamptz, actor_email text, action text, target_email text, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select a.id, a.created_at, ap.email, a.action, tp.email, a.detail
    from public.admin_audit a
    left join public.profiles ap on ap.id = a.actor
    left join public.profiles tp on tp.id = a.target
    order by a.id desc limit 200;
end $$;

-- Visits to "/" and registrations by channel and variant, for the last `days` days.
create or replace function public.admin_stats(days int default 30)
returns table (source text, variant text, views bigint, registrations bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    with v as (select coalesce(pv.source, '(direct)') s, coalesce(pv.variant, '-') va, count(*) n
               from public.page_views pv where pv.path = '/' and pv.created_at > now() - make_interval(days => days)
               group by 1, 2),
         r as (select coalesce(rg.source, '(direct)') s, coalesce(rg.variant, '-') va, count(*) n
               from public.registrations rg where rg.created_at > now() - make_interval(days => days)
               group by 1, 2)
    select coalesce(v.s, r.s), coalesce(v.va, r.va), coalesce(v.n, 0), coalesce(r.n, 0)
    from v full join r on v.s = r.s and v.va = r.va
    order by 3 desc, 4 desc;
end $$;

-- Mark a removal request handled. With delete_data, also run the delete_email_data()
-- hook and delete the account that uses the email (cascades to its rows).
create or replace function public.admin_handle_removal(request_id bigint, delete_data boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select lower(r.email) into e from public.removal_requests r where r.id = request_id;
  if e is null then raise exception 'request not found'; end if;
  if delete_data then
    if exists (select 1 from public.profiles p join auth.users u on u.id = p.id
               where lower(u.email) = e and p.is_admin) then
      raise exception 'that email belongs to an admin account; nothing was deleted';
    end if;
    perform public.delete_email_data(e);
    delete from auth.users u where lower(u.email) = e;
  end if;
  update public.removal_requests set handled_at = now() where id = request_id;
  perform public.log_admin('handled removal', null, format('request %s, %s', request_id, case when delete_data then 'data deleted' else 'nothing deleted' end));
end $$;

-- ---------- function grants ----------
-- Supabase grants EXECUTE on new functions to anon and authenticated by default, so revoke by name.

revoke all on function
  public.is_admin(), public.is_owner(), public.is_active(), public.log_admin(text, uuid, text), public.admin_exists(), public.clean_tag(text, text),
  public.delete_email_data(text), public.starter_handle_new_user(), public.starter_handle_email_change(),
  public.admin_users(text), public.admin_set_disabled(uuid, boolean), public.admin_stats(int),
  public.admin_handle_removal(bigint, boolean), public.admin_set_admin(uuid, boolean), public.admin_activity(),
  public.admin_save_settings(text, text, text, text, int, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_exists() to anon, authenticated;
grant execute on function public.is_admin(), public.is_active(), public.admin_users(text),
  public.admin_set_disabled(uuid, boolean), public.admin_stats(int),
  public.admin_handle_removal(bigint, boolean), public.is_owner(), public.admin_set_admin(uuid, boolean),
  public.admin_activity(), public.admin_save_settings(text, text, text, text, int, boolean) to authenticated;


-- ===========================================================================
-- PitchKit: move onto the starter above. Everything before this line is the
-- starter's own migration, unchanged. Safe to re-run.
-- ===========================================================================

-- The existing administrator becomes the owner. Only while the starter has no admin,
-- so a re-run never brings back someone whose access was removed since.
update public.profiles set is_admin = true, is_owner = true
where id in (select user_id from public.admins)
  and not exists (select 1 from public.profiles where is_admin);

-- public.admins is history from here on: nothing reads it. It stays so that this
-- release can be rolled back.
comment on table public.admins is 'Unused since the auth starter. Roles live in public.profiles (is_admin, is_owner).';

-- ---------- first-run setup: the starter's, without the setup token ----------
create or replace function public.site_info()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('needs_setup', not public.admin_exists(), 'brand', private.site_brand());
$$;
drop function if exists public.claim_admin();
drop function if exists public.setup_status();
drop function if exists private.setup_open();
drop table if exists private.bootstrap_token;

-- ---------- tracker: a disabled account is shut out at once ----------
drop policy if exists prospects_read on public.prospects;
drop policy if exists prospects_delete on public.prospects;
drop policy if exists prospects_insert on public.prospects;
drop policy if exists prospects_update on public.prospects;
create policy prospects_read on public.prospects for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_active()));
create policy prospects_delete on public.prospects for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_active()));
create policy prospects_insert on public.prospects for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active()) and (select public.has_pro()));
create policy prospects_update on public.prospects for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_active()) and (select public.has_pro()))
  with check (user_id = (select auth.uid()) and (select public.is_active()));

-- ---------- billing switch: same functions, admins read from profiles ----------
create or replace function private.is_admin_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user_id and is_admin and disabled_at is null);
$$;
revoke all on function private.is_admin_user(uuid) from public;

create or replace function public.billing_settings(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_admin', private.is_admin_user(p_user_id),
    'enabled', private.billing_enabled(),
    -- Teams that lose their roster features while billing is on, until their owner buys a license.
    'unlicensed_teams', (select count(*) from public.teams t where not private.owns_plan(t.owner_id, 'team')),
    'last_resync', (select last_resync || jsonb_build_object('at', last_resync_at) from private.app_settings));
$$;

create or replace function public.set_billing_enabled(p_user_id uuid, p_enabled boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin_user(p_user_id) then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  update private.app_settings set billing_enabled = p_enabled where singleton;
end $$;

-- ---------- site name: one copy, in the starter's public.app_settings ----------
-- /admin/settings and /admin/site both edit it. Logo and colors stay in
-- private.app_settings, because the starter takes neither uploads nor a second color.
update public.app_settings s set app_name = btrim(left(p.site_name, 60))
from private.app_settings p where s.app_name is null and p.site_name is not null;
update private.app_settings set site_name = null where site_name is not null;

create or replace function private.site_brand()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', n.name, 'logo', p.logo, 'primary', p.color_primary, 'secondary', p.color_secondary)
  from private.app_settings p
  -- Saving /admin/settings stores the default name too. That is not a brand of its own.
  cross join lateral (select nullif((select app_name from public.app_settings), 'PitchKit') as name) n
  where num_nonnulls(n.name, p.logo, p.color_primary, p.color_secondary) > 0;
$$;

create or replace function public.set_site_branding(p_name text, p_logo text, p_primary text, p_secondary text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  -- Bad values fail the table checks (23514).
  update public.app_settings set app_name = nullif(btrim(p_name), '') where id;
  update private.app_settings set logo = nullif(p_logo, ''),
    color_primary = lower(nullif(p_primary, '')), color_secondary = lower(nullif(p_secondary, ''))
  where singleton;
  perform public.log_admin('changed branding');
end $$;

-- ---------- removal requests: everything PitchKit stores for an email address ----------
create or replace function public.delete_email_data(e text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Deleting the account would leave Stripe charging a card nobody can manage here.
  if exists (select 1 from public.subscriptions s join auth.users u on u.id = s.user_id
             where lower(u.email) = e and private.is_live(s.status)) then
    raise exception 'that account has a paid plan; cancel it in Stripe first. Nothing was deleted';
  end if;
  delete from public.leads where lower(email) = e;
  delete from public.team_members where email = e;
  -- Shared pitches name the athlete and would otherwise outlive the account.
  delete from public.pitches where user_id in (select id from auth.users where lower(email) = e);
end $$;
