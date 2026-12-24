-- Granular opt-in social privacy, hard column scrubbing, FK index, trigger hardening, and account data deletion.
-- Applies cleanly after 005_core_backend.sql.

alter table public.club_profiles
  add column if not exists show_name boolean not null default false,
  add column if not exists show_streak boolean not null default false,
  add column if not exists show_flame boolean not null default false,
  add column if not exists show_attendance boolean not null default false,
  add column if not exists workouts_30d integer not null default 0 check (workouts_30d >= 0),
  add column if not exists timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64);

-- Enforce strict opt-in privacy at DB layer so non-shared fields are never even stored in club_profiles.
create or replace function public.club_profiles_enforce_privacy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Legacy compatibility: if caller toggles visible=true without granular flags, enable basic trio.
  if new.visible = true
     and not new.show_name
     and not new.show_streak
     and not new.show_flame
     and not new.show_attendance
     and (tg_op = 'INSERT' or old.visible = false)
  then
    new.show_name := true;
    new.show_streak := true;
    new.show_flame := true;
  end if;

  new.visible := (new.show_name or new.show_streak or new.show_flame or new.show_attendance);

  if not new.show_name then
    new.display_name := '';
  end if;
  if not new.show_streak then
    new.streak := 0;
  end if;
  if not new.show_flame then
    new.compliant_days := '{}';
  end if;
  if not new.show_attendance then
    new.workouts_30d := 0;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.club_profiles_enforce_privacy() from public, anon, authenticated;

drop trigger if exists club_profiles_privacy_guard on public.club_profiles;
create trigger club_profiles_privacy_guard
  before insert or update on public.club_profiles
  for each row execute function public.club_profiles_enforce_privacy();

-- Consolidate multiple permissive SELECT policies on club_profiles into one policy for performance.
drop policy if exists club_profiles_owner_read on public.club_profiles;
drop policy if exists club_profiles_friend_read on public.club_profiles;
drop policy if exists club_profiles_read on public.club_profiles;
create policy club_profiles_read on public.club_profiles for select to authenticated
  using (
    owner = (select auth.uid())
    or (
      visible = true
      and exists (
        select 1 from public.club_connections c
        where c.accepted = true
          and (
            (c.sender = (select auth.uid()) and c.recipient = club_profiles.owner)
            or (c.recipient = (select auth.uid()) and c.sender = club_profiles.owner)
          )
      )
      and not exists (
        select 1 from public.club_blocks b
        where (b.blocker = (select auth.uid()) and b.blocked = club_profiles.owner)
           or (b.blocker = club_profiles.owner and b.blocked = (select auth.uid()))
      )
    )
  );

-- Allow owner deletion of club_profiles row
grant delete on public.club_profiles to authenticated;
drop policy if exists club_profiles_owner_delete on public.club_profiles;
create policy club_profiles_owner_delete on public.club_profiles for delete to authenticated
  using ((select auth.uid()) = owner);

-- Missing FK index on club_invites.used_by
create index if not exists club_invites_used_by_idx on public.club_invites (used_by);

-- Harden trigger functions from 004: revoke direct RPC execution from public, anon, authenticated
revoke execute on function public.club_on_block() from public, anon, authenticated;
revoke execute on function public.club_check_connection() from public, anon, authenticated;
revoke execute on function public.club_check_invite_limit() from public, anon, authenticated;

-- User-scoped GDPR / account data deletion (SECURITY INVOKER so RLS protects every table).
create or replace function public.delete_my_data()
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'auth_required';
  end if;

  delete from public.calibration_entries where user_id = v_user;
  delete from public.calibrations where user_id = v_user;
  delete from public.workout_sets where user_id = v_user;
  delete from public.workout_exercises where user_id = v_user;
  delete from public.workouts where user_id = v_user;
  delete from public.plan_exercises where user_id = v_user;
  delete from public.plan_days where user_id = v_user;
  delete from public.plan_weeks where user_id = v_user;
  delete from public.training_plans where user_id = v_user;
  delete from public.measurement_revisions where user_id = v_user;
  delete from public.body_measurements where user_id = v_user;
  delete from public.progression_approvals where user_id = v_user;
  delete from public.workout_templates where user_id = v_user;
  delete from public.user_stations where user_id = v_user;
  delete from public.meals where user_id = v_user;
  delete from public.club_invites where creator = v_user;
  delete from public.club_blocks where blocker = v_user;
  delete from public.club_connections where sender = v_user or recipient = v_user;
  delete from public.club_profiles where owner = v_user;
  delete from public.athlete_records where owner = v_user;
  delete from public.user_profiles where user_id = v_user;

  return true;
end;
$$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
