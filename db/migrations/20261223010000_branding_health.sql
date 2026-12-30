-- Sprint 5: department branding, teams on installs without billing, health check.
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- Health: proves the API can reach a migrated database. Reveals nothing else.
-- ---------------------------------------------------------------------------
create or replace function public.health()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', 'ok', 'database', 'ok') from private.app_settings;
$$;
revoke all on function public.health() from public, anon, authenticated;
grant execute on function public.health() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Branding columns. The logo is a small raster data URL, so no file storage is
-- needed and shared pitches never load an image from someone else's server.
-- ---------------------------------------------------------------------------
alter table public.teams
  add column if not exists school_name text,
  add column if not exists logo text,
  add column if not exists color_primary text,
  add column if not exists color_secondary text;
alter table public.teams drop constraint if exists teams_branding_check;
alter table public.teams add constraint teams_branding_check check (
  (school_name is null or length(school_name) between 1 and 120)
  and (logo is null or (length(logo) <= 150000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'))
  and (color_primary is null or color_primary ~ '^#[0-9a-f]{6}$')
  and (color_secondary is null or color_secondary ~ '^#[0-9a-f]{6}$'));

-- With billing off every feature is unlocked, teams included. With billing on a
-- team needs its owner's live Team License.
create or replace function private.team_active(p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.billing_enabled() or private.owns_plan(p_owner, 'team');
$$;

-- What the public may see of a team's identity; null when there is nothing to show.
create or replace function private.team_brand(p_team uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', coalesce(t.school_name, t.name), 'logo', t.logo,
                            'primary', t.color_primary, 'secondary', t.color_secondary)
  from public.teams t
  where t.id = p_team and private.team_active(t.owner_id)
    and num_nonnulls(t.school_name, t.logo, t.color_primary, t.color_secondary) > 0;
$$;

-- An owned team wins over a joined one, as in my_plan().
create or replace function private.brand_for(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.team_brand(t.id)
  from public.teams t left join public.team_members m on m.team_id = t.id and m.user_id = p_user
  where p_user is not null and (t.owner_id = p_user or m.id is not null)
  order by (t.owner_id = p_user) desc limit 1;
$$;
revoke all on function private.team_active(uuid), private.team_brand(uuid), private.brand_for(uuid) from public;

-- Separate from my_plan() because a logo can be 100 KB.
create or replace function public.my_brand()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'brand', private.brand_for((select auth.uid())),
    'can_create_team', not private.billing_enabled() and public.is_admin()
      and not exists (select 1 from public.teams where owner_id = (select auth.uid())));
$$;

create or replace function public.set_team_branding(
  p_school_name text, p_logo text, p_primary text, p_secondary text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.team_active(auth.uid()) then
    raise exception 'an active Team License is required' using errcode = '42501';
  end if;
  -- Bad values fail teams_branding_check (23514).
  update public.teams set school_name = nullif(btrim(p_school_name), ''), logo = nullif(p_logo, ''),
    color_primary = lower(nullif(p_primary, '')), color_secondary = lower(nullif(p_secondary, ''))
  where owner_id = auth.uid();
  if not found then raise exception 'no team' using errcode = '42501'; end if;
end $$;

-- Installs without billing have no purchase to create the team, so the
-- administrator creates it. If billing is turned on later it needs a license.
create or replace function public.create_team(p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.billing_enabled() or not public.is_admin() then
    raise exception 'only the administrator of an install without billing can do this' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'team name must be 1-120 characters' using errcode = '22023';
  end if;
  insert into public.teams (owner_id, name) values (auth.uid(), btrim(p_name)) on conflict (owner_id) do nothing;
end $$;

revoke all on function public.my_brand(), public.set_team_branding(text, text, text, text), public.create_team(text)
  from public, anon, authenticated;
grant execute on function public.my_brand(), public.set_team_branding(text, text, text, text), public.create_team(text)
  to authenticated;

-- Names for the reminder email footer (send-reminders edge function).
create or replace function public.reminder_brands(p_ids bigint[])
returns table (prospect_id bigint, brand text) language sql stable security definer set search_path = '' as $$
  select p.id, private.brand_for(p.user_id) ->> 'name' from public.prospects p where p.id = any (p_ids);
$$;
revoke all on function public.reminder_brands(bigint[]) from public, anon, authenticated;
grant execute on function public.reminder_brands(bigint[]) to service_role;

-- ---------------------------------------------------------------------------
-- Existing functions, now branded and using team_active()
-- ---------------------------------------------------------------------------
create or replace function public.get_pitch(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pitch', p.pitch, 'created_at', p.created_at, 'pdf', private.has_pro_for(p.user_id),
                            'brand', private.brand_for(p.user_id))
  from public.pitches p
  where p_slug ~ '^[a-f0-9]{32}$' and p.slug = p_slug;
$$;

create or replace function public.team_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'active', private.team_active(t.owner_id),
    'branding', jsonb_build_object('school_name', t.school_name, 'logo', t.logo,
      'primary', t.color_primary, 'secondary', t.color_secondary),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'email', m.email, 'joined_at', m.joined_at,
        'invited_at', m.invited_at, 'token', case when m.user_id is null then m.token end) order by m.email)
      from public.team_members m where m.team_id = t.id), '[]'::jsonb))
  from public.teams t where t.owner_id = (select auth.uid());
$$;

create or replace function public.invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('team', t.name, 'email_hint', left(m.email, 1) || '***@' || split_part(m.email, '@', 2),
    'accepted', m.user_id is not null, 'active', private.team_active(t.owner_id), 'brand', private.team_brand(t.id))
  from public.team_members m join public.teams t on t.id = m.team_id
  where p_token ~ '^[a-f0-9]{32}$' and m.token = p_token;
$$;

create or replace function public.invite_athletes(p_emails text[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare v_team uuid; v_added int; v_bad text;
begin
  -- Row lock serializes parallel imports so the roster cap holds.
  select id into v_team from public.teams where owner_id = auth.uid() for update;
  if v_team is null or not private.team_active(auth.uid()) then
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
  if not private.team_active(v_t.owner_id) then
    raise exception 'team license is not active' using errcode = 'P0402';
  end if;
  begin
    update public.team_members set user_id = v_uid, joined_at = now() where id = v_m.id;
  exception when unique_violation then
    raise exception 'already on another team' using errcode = 'P0409';
  end;
  return v_t.name;
end $$;
