-- Sprint 10: our own sign-in. Sessions and emailed links, used only by server/auth.js.
-- Only hashes of tokens are stored, so a leaked backup can't sign anyone in. Safe to re-run.

alter table auth.users alter column id set default gen_random_uuid();
create unique index if not exists app_users_email_key on auth.users (lower(email));

create table if not exists auth.app_sessions (
  token_hash bytea primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  recovery_until timestamptz -- opened by a password link: may set a new password until then
);
create index if not exists app_sessions_user_id_idx on auth.app_sessions (user_id);

create table if not exists auth.app_tokens (
  token_hash bytea primary key,
  kind text not null check (kind in ('confirm', 'recover', 'link')),
  email text not null,
  user_id uuid references auth.users (id) on delete cascade, -- null: the link creates the account
  next text,
  expires_at timestamptz not null
);
create index if not exists app_tokens_user_id_idx on auth.app_tokens (user_id);

-- Sign-in attempts share the hourly counters that already guard create_pitch.
create or replace function auth.app_hit(p_bucket text, p_limit int)
returns boolean language sql volatile security definer set search_path = '' as $$
  select private.hit_rate_limit('auth:' || encode(extensions.digest(p_bucket, 'sha256'), 'hex'), p_limit);
$$;
create or replace function auth.app_is_admin(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin_user(p_user_id);
$$;
revoke all on function auth.app_hit(text, int), auth.app_is_admin(uuid) from public;
revoke all on auth.users, auth.app_sessions, auth.app_tokens from anon, authenticated, service_role;

-- Self-hosted: the server connects as this limited role. On Neon it connects as the owner.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant usage on schema auth, extensions, public to authenticator;
    grant select, insert, update, delete on auth.users, auth.app_sessions, auth.app_tokens to authenticator;
    grant execute on function auth.app_hit(text, int), auth.app_is_admin(uuid) to authenticator;
  end if;
end $$;
