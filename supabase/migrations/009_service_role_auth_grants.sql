-- Restore least-privilege table grants for Supabase server-only `service_role`
-- required by /api/auth/register, /api/auth/login, and /api/auth/me (sb_secret_ / service_role keys).
-- Preserves all RLS policies and keeps anon/authenticated privileges strictly unchanged.

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete on table public.user_identities to service_role;
    grant select, insert, update, delete on table public.auth_rate_limits to service_role;
    grant select, insert, update on table public.user_profiles to service_role;
  end if;
end
$$;
