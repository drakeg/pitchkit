-- Sprint 2: saved pitches with unguessable share links.
-- The table is closed to browser roles; access is only through the two RPCs below,
-- so nobody can list or enumerate pitches.
create table if not exists public.pitches (
  id bigint generated always as identity primary key,
  slug text not null unique default replace(gen_random_uuid()::text, '-', ''),
  profile jsonb not null,
  business jsonb not null,
  pitch jsonb not null,
  created_at timestamptz not null default now(),
  constraint pitches_size check (pg_column_size(profile) + pg_column_size(business) + pg_column_size(pitch) < 32000)
);
alter table public.pitches enable row level security;
revoke all on public.pitches from anon, authenticated;

create or replace function public.create_pitch(p_profile jsonb, p_business jsonb, p_pitch jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  if jsonb_typeof(p_profile) <> 'object' or jsonb_typeof(p_business) <> 'object' or jsonb_typeof(p_pitch) <> 'object' then
    raise exception 'invalid pitch payload' using errcode = '22023';
  end if;
  if coalesce((p_pitch #>> '{ask,amount}')::numeric, 0) <= 0
     or coalesce(jsonb_array_length(p_pitch -> 'deliverables'), 0) = 0 then
    raise exception 'pitch must include a price and deliverables' using errcode = '22023';
  end if;
  insert into public.pitches (profile, business, pitch) values (p_profile, p_business, p_pitch)
  returning slug into v_slug;
  return v_slug;
end $$;

create or replace function public.get_pitch(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pitch', p.pitch, 'created_at', p.created_at)
  from public.pitches p
  where p_slug ~ '^[a-f0-9]{32}$' and p.slug = p_slug;
$$;

revoke all on function public.create_pitch(jsonb, jsonb, jsonb), public.get_pitch(text) from public;
grant execute on function public.create_pitch(jsonb, jsonb, jsonb), public.get_pitch(text) to anon, authenticated;
