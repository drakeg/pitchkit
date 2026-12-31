-- Sprint 1: one row per email (case-insensitive) and a privacy-respecting visit -> signup funnel.

-- Duplicate signups fail with 23505; the client treats that as success.
create unique index if not exists leads_email_lower_key on public.leads (lower(email));

-- Traffic source: utm_source or referrer host, normalized client-side. No IPs, cookies or user agents.
alter table public.leads add column if not exists ref text
  check (ref is null or ref ~ '^[a-z0-9._-]{1,64}$');
grant insert (email, source, tier, ref) on public.leads to anon;

create table if not exists public.page_visits (
  id bigint generated always as identity primary key,
  ref text check (ref is null or ref ~ '^[a-z0-9._-]{1,64}$'),
  created_at timestamptz not null default now()
);
alter table public.page_visits enable row level security;
revoke all on public.page_visits from anon, authenticated;
grant insert (ref) on public.page_visits to anon;
create policy "public can record visits" on public.page_visits for insert to anon with check (true);

-- Reporting views (owner/service role only). Test signups are excluded.
create or replace view public.signup_funnel with (security_invoker = true) as
with v as (select coalesce(ref, 'direct') as ref, count(*) as visits from public.page_visits group by 1),
     l as (select coalesce(ref, 'direct') as ref, count(*) as signups from public.leads
           where email not like 'pitchkit-test+%@example.com' group by 1)
select ref, coalesce(visits, 0) as visits, coalesce(signups, 0) as signups,
       round(100.0 * coalesce(signups, 0) / nullif(visits, 0), 1) as conversion_pct
from v full join l using (ref)
order by visits desc, signups desc;

create or replace view public.signups_by_source with (security_invoker = true) as
select source, coalesce(tier, '-') as tier, count(*) as signups
from public.leads
where email not like 'pitchkit-test+%@example.com'
group by 1, 2
order by signups desc;

revoke all on public.signup_funnel, public.signups_by_source from anon, authenticated;
