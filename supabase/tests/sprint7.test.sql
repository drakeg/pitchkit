-- Sprint 7: only the service role, acting for an administrator, turns billing on or off.
\set ON_ERROR_STOP 1
create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000007a1', 'boss@s7.test'), ('00000000-0000-0000-0000-0000000007a2', 'ann@s7.test');
create temp table saved_admins as select * from public.admins;
create temp table saved_settings as select billing_enabled from private.app_settings;
insert into public.admins (user_id) values ('00000000-0000-0000-0000-0000000007a1');
insert into public.teams (owner_id, name) values ('00000000-0000-0000-0000-0000000007a1', 'Unlicensed');

do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    assert pg_temp.code($q$select public.billing_settings('00000000-0000-0000-0000-0000000007a1')$q$) = '42501', r;
    assert pg_temp.code($q$select public.set_billing_enabled('00000000-0000-0000-0000-0000000007a1', true)$q$) = '42501', r;
    reset role;
  end loop;
end $$;

set role service_role;
do $$ begin
  assert not (public.billing_settings('00000000-0000-0000-0000-0000000007a2') ->> 'is_admin')::boolean;
  assert pg_temp.code($q$select public.set_billing_enabled('00000000-0000-0000-0000-0000000007a2', true)$q$) = '42501';
  perform public.set_billing_enabled('00000000-0000-0000-0000-0000000007a1', false);
  assert not (public.billing_settings('00000000-0000-0000-0000-0000000007a1') ->> 'enabled')::boolean;
  perform public.set_billing_enabled('00000000-0000-0000-0000-0000000007a1', true);
  assert (public.billing_settings('00000000-0000-0000-0000-0000000007a1') ->> 'enabled')::boolean;
  assert (public.billing_settings('00000000-0000-0000-0000-0000000007a1') ->> 'unlicensed_teams')::int >= 1;
end $$;
reset role;

delete from auth.users where email like '%@s7.test';
delete from public.admins; insert into public.admins select * from saved_admins;
update private.app_settings set billing_enabled = (select billing_enabled from saved_settings);
do $$ begin assert has_function_privilege('service_role', 'public.site_info()', 'execute'); end $$;
