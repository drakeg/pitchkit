-- Sprint 6: first-run setup without a token, install-wide branding, emailed roster invites.
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- First-run setup: the first person to finish /setup becomes the administrator.
-- The single row in private.bootstrap_token means "setup is still open". Claiming
-- deletes it, so setup never reopens by itself, even if the administrator is removed.
-- ---------------------------------------------------------------------------
delete from private.bootstrap_token where exists (select 1 from public.admins);
drop function if exists public.claim_admin(text);
alter table private.bootstrap_token drop column if exists token;

create or replace function private.setup_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.bootstrap_token) and not exists (select 1 from public.admins);
$$;
revoke all on function private.setup_open() from public;

create or replace function public.setup_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('needs_setup', private.setup_open());
$$;

-- Atomic: of any number of concurrent callers exactly one deletes the row.
create or replace function public.claim_admin()
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_claimed int;
begin
  if v_uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  delete from private.bootstrap_token where not exists (select 1 from public.admins);
  get diagnostics v_claimed = row_count;
  if v_claimed = 0 then
    raise exception 'setup is already complete' using errcode = '42501';
  end if;
  insert into public.admins (user_id) values (v_uid);
  return true;
end $$;
revoke all on function public.claim_admin() from public, anon, authenticated;
grant execute on function public.claim_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Install-wide branding: shown wherever no department brand applies
-- ---------------------------------------------------------------------------
alter table private.app_settings
  add column if not exists site_name text,
  add column if not exists logo text,
  add column if not exists color_primary text,
  add column if not exists color_secondary text;
alter table private.app_settings drop constraint if exists app_settings_branding_check;
alter table private.app_settings add constraint app_settings_branding_check check (
  (site_name is null or length(site_name) between 1 and 120)
  and (logo is null or (length(logo) <= 150000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'))
  and (color_primary is null or color_primary ~ '^#[0-9a-f]{6}$')
  and (color_secondary is null or color_secondary ~ '^#[0-9a-f]{6}$'));

create or replace function private.site_brand()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', site_name, 'logo', logo, 'primary', color_primary, 'secondary', color_secondary)
  from private.app_settings
  where num_nonnulls(site_name, logo, color_primary, color_secondary) > 0;
$$;
revoke all on function private.site_brand() from public;

-- What signed-out pages need to know about this install.
create or replace function public.site_info()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('needs_setup', private.setup_open(), 'brand', private.site_brand());
$$;

create or replace function public.set_site_branding(p_name text, p_logo text, p_primary text, p_secondary text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  -- Bad values fail app_settings_branding_check (23514).
  update private.app_settings set site_name = nullif(btrim(p_name), ''), logo = nullif(p_logo, ''),
    color_primary = lower(nullif(p_primary, '')), color_secondary = lower(nullif(p_secondary, ''))
  where singleton;
end $$;
revoke all on function public.site_info(), public.set_site_branding(text, text, text, text) from public, anon, authenticated;
grant execute on function public.site_info() to anon, authenticated;
grant execute on function public.set_site_branding(text, text, text, text) to authenticated;

create or replace function public.my_brand()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'brand', private.brand_for((select auth.uid())),
    'is_admin', public.is_admin(),
    'can_create_team', not private.billing_enabled() and public.is_admin()
      and not exists (select 1 from public.teams where owner_id = (select auth.uid())));
$$;

create or replace function public.get_pitch(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pitch', p.pitch, 'created_at', p.created_at, 'pdf', private.has_pro_for(p.user_id),
                            'brand', coalesce(private.brand_for(p.user_id), private.site_brand()))
  from public.pitches p
  where p_slug ~ '^[a-f0-9]{32}$' and p.slug = p_slug;
$$;

create or replace function public.reminder_brands(p_ids bigint[])
returns table (prospect_id bigint, brand text) language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(private.brand_for(p.user_id) ->> 'name', private.site_brand() ->> 'name')
  from public.prospects p where p.id = any (p_ids);
$$;

-- ---------------------------------------------------------------------------
-- Emailed roster invites. The team owner queues them; the self-hosted mailer sends
-- them. Invites that existed before this migration stay unqueued.
-- ---------------------------------------------------------------------------
alter table public.team_members
  add column if not exists email_queued_at timestamptz,
  add column if not exists email_tried_at timestamptz,
  add column if not exists email_attempts int not null default 0,
  add column if not exists emailed_at timestamptz;
create index if not exists team_members_email_queue_idx on public.team_members (email_queued_at)
  where email_queued_at is not null and emailed_at is null;

-- Queues the caller's pending invites. One already waiting, or sent within the hour,
-- is skipped. Returns how many were queued.
create or replace function public.email_invites(p_ids bigint[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare v_queued int;
begin
  if auth.uid() is null or not private.team_active(auth.uid())
     or not exists (select 1 from public.teams where owner_id = auth.uid()) then
    raise exception 'an active Team License is required' using errcode = '42501';
  end if;
  update public.team_members m
     set email_queued_at = now(), email_tried_at = null, email_attempts = 0, emailed_at = null
    from public.teams t
   where t.id = m.team_id and t.owner_id = auth.uid() and m.id = any (p_ids) and m.user_id is null
     and (m.email_queued_at is null or m.email_attempts >= 5 or m.emailed_at < now() - interval '1 hour');
  get diagnostics v_queued = row_count;
  return v_queued;
end $$;
revoke all on function public.email_invites(bigint[]) from public, anon, authenticated;
grant execute on function public.email_invites(bigint[]) to authenticated;

-- Hands each due invite to one mailer. An unfinished one comes back after 10, 40, 90
-- and 160 minutes, then counts as failed.
create or replace function public.claim_invite_emails(p_limit int default 50)
returns table (member_id bigint, email text, token text, team text)
language sql volatile security definer set search_path = '' as $$
  with due as (
    select m.id from public.team_members m join public.teams t on t.id = m.team_id
     where m.email_queued_at is not null and m.emailed_at is null and m.user_id is null and m.email_attempts < 5
       and (m.email_tried_at is null or m.email_tried_at < now() - interval '10 minutes' * m.email_attempts * m.email_attempts)
       and private.team_active(t.owner_id)
     order by m.email_queued_at, m.id limit least(p_limit, 500)
     for update of m skip locked)
  update public.team_members m set email_tried_at = now(), email_attempts = m.email_attempts + 1
    from due, public.teams t where m.id = due.id and t.id = m.team_id
  returning m.id, m.email, m.token, coalesce(t.school_name, t.name);
$$;

-- p_sent = false: the address was refused for good, so stop trying.
create or replace function public.finish_invite_email(p_member_id bigint, p_sent boolean)
returns void language sql volatile security definer set search_path = '' as $$
  update public.team_members set
    emailed_at = case when p_sent then now() end,
    email_attempts = case when p_sent then email_attempts else 5 end,
    email_tried_at = case when p_sent then email_tried_at else '-infinity' end -- reads as failed at once
  where id = p_member_id;
$$;
revoke all on function public.claim_invite_emails(int), public.finish_invite_email(bigint, boolean) from public, anon, authenticated;
grant execute on function public.claim_invite_emails(int), public.finish_invite_email(bigint, boolean) to service_role;

create or replace function public.team_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'active', private.team_active(t.owner_id),
    'branding', jsonb_build_object('school_name', t.school_name, 'logo', t.logo,
      'primary', t.color_primary, 'secondary', t.color_secondary),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'email', m.email, 'joined_at', m.joined_at,
        'invited_at', m.invited_at, 'token', case when m.user_id is null then m.token end,
        'emailed_at', m.emailed_at,
        'email_status', case when m.email_queued_at is null then null when m.emailed_at is not null then 'sent'
          when m.email_attempts >= 5 and m.email_tried_at < now() - interval '10 minutes' then 'failed'
          else 'queued' end) order by m.email)
      from public.team_members m where m.team_id = t.id), '[]'::jsonb))
  from public.teams t where t.owner_id = (select auth.uid());
$$;

-- Day 10 now lapses after day 20. Otherwise turning email on for the first time would
-- send a "ten days ago" note for every old prospect.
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
      or (d.day = 10 and p.reminded_day10_at is null and p_now < p.sent_at + interval '20 days'))
    and private.has_pro_for(p.user_id)
  order by p.sent_at
  limit 500;
$$;
