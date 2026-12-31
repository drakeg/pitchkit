-- Sprint 0 baseline: founding-user email captures. Insert-only for anonymous clients.
create table public.leads (
  id bigint generated always as identity primary key,
  email text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source text not null check (source in ('nav','hero','demo','final','pricing')),
  tier text check (tier is null or tier in ('Free Pitch','Athlete Pro','Team License')),
  created_at timestamptz not null default now()
);
alter table public.leads enable row level security;
revoke all on public.leads from anon, authenticated;
grant insert (email, source, tier) on public.leads to anon;
create policy "public can insert leads" on public.leads for insert to anon with check (true);
