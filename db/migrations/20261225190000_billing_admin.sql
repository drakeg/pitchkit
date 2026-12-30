-- Sprint 7: the administrator turns billing on and off from the app.
-- Called by the billing function (service role) after it has checked the Stripe setup, so
-- a browser can never switch billing on for a site that can't take payments.
-- Safe to re-run.

create or replace function public.billing_settings(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_admin', exists (select 1 from public.admins where user_id = p_user_id),
    'enabled', private.billing_enabled(),
    -- Teams that lose their roster features while billing is on, until their owner buys a license.
    'unlicensed_teams', (select count(*) from public.teams t where not private.owns_plan(t.owner_id, 'team')));
$$;

create or replace function public.set_billing_enabled(p_user_id uuid, p_enabled boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = p_user_id) then
    raise exception 'only the administrator can do this' using errcode = '42501';
  end if;
  update private.app_settings set billing_enabled = p_enabled where singleton;
end $$;

revoke all on function public.billing_settings(uuid), public.set_billing_enabled(uuid, boolean) from public, anon, authenticated;
grant execute on function public.billing_settings(uuid), public.set_billing_enabled(uuid, boolean) to service_role;

-- The self-hosted functions service reads the site's name, logo and colors for auth emails.
grant execute on function public.site_info() to service_role;
