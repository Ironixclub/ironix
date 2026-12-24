-- IRONIX normalized core backend schema (idempotent).
-- Applies cleanly after 001_ironix.sql, 002_club_connections.sql, 003_meals.sql, 004_club_privacy.sql.
-- Preserves all existing data and keeps athlete_records backward-compatible.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- 1. User profiles & preferences (one row per authenticated user)
create table if not exists public.user_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 35),
  sex text check (sex is null or sex in ('female', 'male')),
  build_view text check (build_view is null or build_view in ('m1', 'm2', 'm3', 'f1', 'f2', 'f3')),
  age integer check (age is null or (age >= 10 and age <= 100)),
  height_cm numeric(5, 2) check (height_cm is null or (height_cm >= 80 and height_cm <= 250)),
  current_weight_kg numeric(5, 2) check (current_weight_kg is null or (current_weight_kg >= 20 and current_weight_kg <= 400)),
  goal_code smallint check (goal_code is null or (goal_code >= 0 and goal_code <= 5)),
  experience_level smallint check (experience_level is null or (experience_level >= 0 and experience_level <= 2)),
  schedule_days smallint[] not null default '{}',
  session_minutes smallint not null default 60 check (session_minutes >= 20 and session_minutes <= 120),
  split_style text not null default 'auto' check (split_style in ('auto', 'full', 'split', 'ppl', 'groups')),
  split_start smallint not null default 0 check (split_start >= 0 and split_start <= 3),
  custom_split jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_split) = 'object'),
  variety_preference text not null default 'balanced' check (variety_preference in ('stable', 'balanced', 'varied')),
  focus_muscles text[] not null default '{}',
  avoid_muscles text[] not null default '{}',
  available_gear smallint[] not null default '{}',
  other_gear text not null default '' check (char_length(other_gear) <= 160),
  selected_exercises text[] not null default '{}',
  blocked_exercises text[] not null default '{}',
  pain_regions text[] not null default '{}',
  elbow_note boolean not null default false,
  limitations text not null default '' check (char_length(limitations) <= 600),
  program_start date,
  calibration_mode text not null default 'dedicated' check (calibration_mode in ('gradual', 'dedicated')),
  needs_calibration boolean not null default true,
  remind_after date,
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  onboarding_completed boolean not null default false,
  onboarding_step smallint not null default 0 check (onboarding_step >= 0 and onboarding_step <= 8),
  onboarding_draft jsonb,
  tour_seen boolean not null default false,
  units text not null default 'kg' check (units in ('kg', 't')),
  summary_tiles text[] not null default array['rings', 'volume', 'time', 'history'],
  nutrition_goals jsonb,
  archive_dates date[] not null default '{}',
  rest_days date[] not null default '{}',
  rescheduled_dates jsonb not null default '{}'::jsonb check (jsonb_typeof(rescheduled_dates) = 'object'),
  plan_overrides jsonb not null default '{}'::jsonb check (jsonb_typeof(plan_overrides) = 'object'),
  pauses jsonb not null default '[]'::jsonb check (jsonb_typeof(pauses) = 'array'),
  default_stations jsonb not null default '{}'::jsonb check (jsonb_typeof(default_stations) = 'object'),
  schema_version integer not null default 1 check (schema_version >= 1),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists user_profiles_set_updated_at on public.user_profiles;
create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.user_profiles to authenticated;

drop policy if exists user_profiles_owner_select on public.user_profiles;
drop policy if exists user_profiles_owner_insert on public.user_profiles;
drop policy if exists user_profiles_owner_update on public.user_profiles;
drop policy if exists user_profiles_owner_delete on public.user_profiles;
create policy user_profiles_owner_select on public.user_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy user_profiles_owner_insert on public.user_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy user_profiles_owner_update on public.user_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy user_profiles_owner_delete on public.user_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Gym stations / machines scoped to owner
create table if not exists public.user_stations (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[a-zA-Z0-9-]+$' and char_length(id) <= 40),
  exercise_id text not null,
  label text not null check (char_length(label) between 1 and 60),
  load_mode text check (load_mode is null or load_mode in ('total', 'per_dumbbell', 'per_side', 'bodyweight_extra', 'machine_stack')),
  kg_step numeric(6, 3) check (kg_step is null or (kg_step > 0 and kg_step <= 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists user_stations_exercise_idx on public.user_stations (user_id, exercise_id);

drop trigger if exists user_stations_set_updated_at on public.user_stations;
create trigger user_stations_set_updated_at
  before update on public.user_stations
  for each row execute function public.set_updated_at();

alter table public.user_stations enable row level security;
revoke all on public.user_stations from public, anon, authenticated;
grant select, insert, update, delete on public.user_stations to authenticated;

drop policy if exists user_stations_owner_select on public.user_stations;
drop policy if exists user_stations_owner_insert on public.user_stations;
drop policy if exists user_stations_owner_update on public.user_stations;
drop policy if exists user_stations_owner_delete on public.user_stations;
create policy user_stations_owner_select on public.user_stations for select to authenticated
  using ((select auth.uid()) = user_id);
create policy user_stations_owner_insert on public.user_stations for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy user_stations_owner_update on public.user_stations for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy user_stations_owner_delete on public.user_stations for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Custom & overridden workout templates synced across devices
create table if not exists public.workout_templates (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  template_key text not null,
  template_slot text not null default 'base',
  title text not null check (char_length(title) between 1 and 60),
  for_date date,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, template_key, template_slot)
);

drop trigger if exists workout_templates_set_updated_at on public.workout_templates;
create trigger workout_templates_set_updated_at
  before update on public.workout_templates
  for each row execute function public.set_updated_at();

alter table public.workout_templates enable row level security;
revoke all on public.workout_templates from public, anon, authenticated;
grant select, insert, update, delete on public.workout_templates to authenticated;

drop policy if exists workout_templates_owner_select on public.workout_templates;
drop policy if exists workout_templates_owner_insert on public.workout_templates;
drop policy if exists workout_templates_owner_update on public.workout_templates;
drop policy if exists workout_templates_owner_delete on public.workout_templates;
create policy workout_templates_owner_select on public.workout_templates for select to authenticated
  using ((select auth.uid()) = user_id);
create policy workout_templates_owner_insert on public.workout_templates for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy workout_templates_owner_update on public.workout_templates for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workout_templates_owner_delete on public.workout_templates for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Body measurements (daily snapshot) + append-only measurement_revisions history
create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_date date not null,
  weight_kg numeric(5, 2) check (weight_kg is null or (weight_kg >= 20 and weight_kg <= 400)),
  body_fat_pct numeric(5, 2) check (body_fat_pct is null or (body_fat_pct > 0 and body_fat_pct < 100)),
  waist_cm numeric(5, 2) check (waist_cm is null or (waist_cm >= 1 and waist_cm <= 500)),
  chest_cm numeric(5, 2) check (chest_cm is null or (chest_cm >= 1 and chest_cm <= 500)),
  hip_cm numeric(5, 2) check (hip_cm is null or (hip_cm >= 1 and hip_cm <= 500)),
  arm_cm numeric(5, 2) check (arm_cm is null or (arm_cm >= 1 and arm_cm <= 500)),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, measured_date)
);

create index if not exists body_measurements_user_date_idx
  on public.body_measurements (user_id, measured_date desc);

drop trigger if exists body_measurements_set_updated_at on public.body_measurements;
create trigger body_measurements_set_updated_at
  before update on public.body_measurements
  for each row execute function public.set_updated_at();

alter table public.body_measurements enable row level security;
revoke all on public.body_measurements from public, anon, authenticated;
grant select, insert, update, delete on public.body_measurements to authenticated;

drop policy if exists body_measurements_owner_select on public.body_measurements;
drop policy if exists body_measurements_owner_insert on public.body_measurements;
drop policy if exists body_measurements_owner_update on public.body_measurements;
drop policy if exists body_measurements_owner_delete on public.body_measurements;
create policy body_measurements_owner_select on public.body_measurements for select to authenticated
  using ((select auth.uid()) = user_id);
create policy body_measurements_owner_insert on public.body_measurements for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy body_measurements_owner_update on public.body_measurements for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy body_measurements_owner_delete on public.body_measurements for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.measurement_revisions (
  id uuid primary key default gen_random_uuid(),
  measurement_id uuid not null references public.body_measurements(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_date date not null,
  weight_kg numeric(5, 2),
  body_fat_pct numeric(5, 2),
  waist_cm numeric(5, 2),
  chest_cm numeric(5, 2),
  hip_cm numeric(5, 2),
  arm_cm numeric(5, 2),
  source text not null default 'manual',
  recorded_at timestamptz not null default now()
);

create index if not exists measurement_revisions_measurement_idx
  on public.measurement_revisions (measurement_id);
create index if not exists measurement_revisions_user_date_idx
  on public.measurement_revisions (user_id, measured_date desc, recorded_at desc);

alter table public.measurement_revisions enable row level security;
revoke all on public.measurement_revisions from public, anon, authenticated;
grant select, insert, delete on public.measurement_revisions to authenticated;

drop policy if exists measurement_revisions_owner_select on public.measurement_revisions;
drop policy if exists measurement_revisions_owner_insert on public.measurement_revisions;
drop policy if exists measurement_revisions_owner_delete on public.measurement_revisions;
create policy measurement_revisions_owner_select on public.measurement_revisions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy measurement_revisions_owner_insert on public.measurement_revisions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy measurement_revisions_owner_delete on public.measurement_revisions for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.log_measurement_revision()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.weight_kg is distinct from old.weight_kg
     or new.body_fat_pct is distinct from old.body_fat_pct
     or new.waist_cm is distinct from old.waist_cm
     or new.chest_cm is distinct from old.chest_cm
     or new.hip_cm is distinct from old.hip_cm
     or new.arm_cm is distinct from old.arm_cm
  then
    insert into public.measurement_revisions (
      measurement_id, user_id, measured_date,
      weight_kg, body_fat_pct, waist_cm, chest_cm, hip_cm, arm_cm, source
    )
    values (
      new.id, new.user_id, new.measured_date,
      new.weight_kg, new.body_fat_pct, new.waist_cm, new.chest_cm, new.hip_cm, new.arm_cm, new.source
    );
  end if;
  return new;
end;
$$;

revoke execute on function public.log_measurement_revision() from public, anon, authenticated;

drop trigger if exists body_measurements_log_revision on public.body_measurements;
create trigger body_measurements_log_revision
  after insert or update on public.body_measurements
  for each row execute function public.log_measurement_revision();

-- 5. Calibrations (both part 1 & part 2) and per-set entries
create table if not exists public.calibrations (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  part smallint not null check (part in (1, 2)),
  calibration_date date not null,
  title text not null,
  status text not null check (status in ('in_progress', 'paused', 'completed', 'abandoned')),
  progress_pct smallint not null default 0 check (progress_pct between 0 and 100),
  completed_sets integer not null default 0 check (completed_sets >= 0),
  total_sets integer not null default 0 check (total_sets >= 0),
  skipped_exercises text[] not null default '{}',
  excluded_muscles text[] not null default '{}',
  current_item_index integer not null default 0 check (current_item_index >= 0),
  started_at timestamptz not null,
  completed_at timestamptz,
  paused_at timestamptz,
  paused_ms bigint not null default 0 check (paused_ms >= 0),
  workout_payload jsonb not null check (jsonb_typeof(workout_payload) = 'object'),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calibrations_user_part_started_idx
  on public.calibrations (user_id, part, started_at desc);
create index if not exists calibrations_user_status_idx
  on public.calibrations (user_id, status);

drop trigger if exists calibrations_set_updated_at on public.calibrations;
create trigger calibrations_set_updated_at
  before update on public.calibrations
  for each row execute function public.set_updated_at();

alter table public.calibrations enable row level security;
revoke all on public.calibrations from public, anon, authenticated;
grant select, insert, update, delete on public.calibrations to authenticated;

drop policy if exists calibrations_owner_select on public.calibrations;
drop policy if exists calibrations_owner_insert on public.calibrations;
drop policy if exists calibrations_owner_update on public.calibrations;
drop policy if exists calibrations_owner_delete on public.calibrations;
create policy calibrations_owner_select on public.calibrations for select to authenticated
  using ((select auth.uid()) = user_id);
create policy calibrations_owner_insert on public.calibrations for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy calibrations_owner_update on public.calibrations for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy calibrations_owner_delete on public.calibrations for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.calibration_entries (
  id uuid primary key default gen_random_uuid(),
  calibration_id text not null references public.calibrations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_index smallint not null check (item_index >= 0),
  set_index smallint not null check (set_index >= 0),
  muscle_group text not null,
  exercise_id text not null,
  station_id text,
  station_label text,
  load_mode text,
  weight_kg numeric(7, 3) check (weight_kg is null or (weight_kg >= 0 and weight_kg <= 1500)),
  reps integer check (reps is null or (reps >= 1 and reps <= 999)),
  done boolean not null default false,
  skipped boolean not null default false,
  warmup boolean not null default false,
  subjective_effort text not null default '',
  rir smallint check (rir is null or (rir >= 0 and rir <= 10)),
  pain boolean not null default false,
  stable_technique boolean not null default false,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  recorded_at timestamptz not null default now(),
  unique (calibration_id, item_index, set_index)
);

create index if not exists calibration_entries_calibration_idx
  on public.calibration_entries (calibration_id);
create index if not exists calibration_entries_user_exercise_idx
  on public.calibration_entries (user_id, exercise_id);

alter table public.calibration_entries enable row level security;
revoke all on public.calibration_entries from public, anon, authenticated;
grant select, insert, update, delete on public.calibration_entries to authenticated;

drop policy if exists calibration_entries_owner_select on public.calibration_entries;
drop policy if exists calibration_entries_owner_insert on public.calibration_entries;
drop policy if exists calibration_entries_owner_update on public.calibration_entries;
drop policy if exists calibration_entries_owner_delete on public.calibration_entries;
create policy calibration_entries_owner_select on public.calibration_entries for select to authenticated
  using ((select auth.uid()) = user_id);
create policy calibration_entries_owner_insert on public.calibration_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy calibration_entries_owner_update on public.calibration_entries for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy calibration_entries_owner_delete on public.calibration_entries for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Versioned monthly training plans: training_plans -> plan_weeks -> plan_days -> plan_exercises
create table if not exists public.training_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version integer not null check (version >= 1),
  status text not null default 'active' check (status in ('active', 'superseded', 'archived')),
  start_date date not null,
  end_date date not null,
  goal_code smallint not null check (goal_code between 0 and 5),
  split_style text not null check (split_style in ('full', 'split', 'ppl', 'groups')),
  split_start smallint not null default 0 check (split_start >= 0 and split_start <= 3),
  session_minutes smallint not null check (session_minutes between 20 and 120),
  calculation_source text not null default 'algorithm'
    check (calculation_source in ('onboarding', 'calibration', 'manual_edit', 'recalibration', 'algorithm')),
  reason text not null default '',
  fingerprint text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, version)
);

create unique index if not exists training_plans_one_active_per_user_idx
  on public.training_plans (user_id) where status = 'active';
create index if not exists training_plans_user_created_idx
  on public.training_plans (user_id, created_at desc);

drop trigger if exists training_plans_set_updated_at on public.training_plans;
create trigger training_plans_set_updated_at
  before update on public.training_plans
  for each row execute function public.set_updated_at();

alter table public.training_plans enable row level security;
revoke all on public.training_plans from public, anon, authenticated;
grant select, insert, update, delete on public.training_plans to authenticated;

drop policy if exists training_plans_owner_select on public.training_plans;
drop policy if exists training_plans_owner_insert on public.training_plans;
drop policy if exists training_plans_owner_update on public.training_plans;
drop policy if exists training_plans_owner_delete on public.training_plans;
create policy training_plans_owner_select on public.training_plans for select to authenticated
  using ((select auth.uid()) = user_id);
create policy training_plans_owner_insert on public.training_plans for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy training_plans_owner_update on public.training_plans for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy training_plans_owner_delete on public.training_plans for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.plan_weeks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 6),
  start_date date not null,
  end_date date not null,
  unique (plan_id, week_number)
);

create index if not exists plan_weeks_plan_idx on public.plan_weeks (plan_id);
create index if not exists plan_weeks_user_idx on public.plan_weeks (user_id);

alter table public.plan_weeks enable row level security;
revoke all on public.plan_weeks from public, anon, authenticated;
grant select, insert, update, delete on public.plan_weeks to authenticated;

drop policy if exists plan_weeks_owner_select on public.plan_weeks;
drop policy if exists plan_weeks_owner_insert on public.plan_weeks;
drop policy if exists plan_weeks_owner_update on public.plan_weeks;
drop policy if exists plan_weeks_owner_delete on public.plan_weeks;
create policy plan_weeks_owner_select on public.plan_weeks for select to authenticated
  using ((select auth.uid()) = user_id);
create policy plan_weeks_owner_insert on public.plan_weeks for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy plan_weeks_owner_update on public.plan_weeks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy plan_weeks_owner_delete on public.plan_weeks for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  week_id uuid not null references public.plan_weeks(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scheduled_date date not null,
  original_date date,
  day_index smallint not null check (day_index >= 0),
  title text not null,
  planned_minutes smallint not null check (planned_minutes >= 0),
  is_recovery boolean not null default false,
  is_paused boolean not null default false,
  is_rescheduled boolean not null default false,
  reason text,
  target_sets smallint not null check (target_sets >= 0),
  target_reps_low smallint not null check (target_reps_low >= 0),
  target_reps_high smallint not null check (target_reps_high >= 0),
  target_rest_sec smallint not null check (target_rest_sec >= 0),
  target_rir smallint not null check (target_rir >= 0),
  unique (plan_id, scheduled_date)
);

create index if not exists plan_days_plan_idx on public.plan_days (plan_id);
create index if not exists plan_days_week_idx on public.plan_days (week_id);
create index if not exists plan_days_user_date_idx on public.plan_days (user_id, scheduled_date);

alter table public.plan_days enable row level security;
revoke all on public.plan_days from public, anon, authenticated;
grant select, insert, update, delete on public.plan_days to authenticated;

drop policy if exists plan_days_owner_select on public.plan_days;
drop policy if exists plan_days_owner_insert on public.plan_days;
drop policy if exists plan_days_owner_update on public.plan_days;
drop policy if exists plan_days_owner_delete on public.plan_days;
create policy plan_days_owner_select on public.plan_days for select to authenticated
  using ((select auth.uid()) = user_id);
create policy plan_days_owner_insert on public.plan_days for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy plan_days_owner_update on public.plan_days for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy plan_days_owner_delete on public.plan_days for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.plan_exercises (
  id uuid primary key default gen_random_uuid(),
  plan_day_id uuid not null references public.plan_days(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  order_index smallint not null check (order_index >= 0),
  exercise_id text not null,
  muscle_group text not null,
  station_id text,
  load_mode text,
  recommended_sets smallint not null check (recommended_sets >= 0),
  recommended_reps_low smallint not null check (recommended_reps_low >= 0),
  recommended_reps_high smallint not null check (recommended_reps_high >= 0),
  recommended_kg numeric(7, 3) check (recommended_kg is null or (recommended_kg >= 0 and recommended_kg <= 1500)),
  rest_seconds smallint not null check (rest_seconds >= 0),
  target_rir smallint not null check (target_rir >= 0),
  goal_source text not null default 'first'
    check (goal_source in ('first', 'history', 'calibration', 'review', 'approval', 'body', 'custom')),
  progression_state text not null default 'hold'
    check (progression_state in ('hold', 'reps', 'approved', 'blocked')),
  calculation_reason text not null default '',
  prescribed_slots jsonb not null default '[]'::jsonb check (jsonb_typeof(prescribed_slots) = 'array'),
  unique (plan_day_id, order_index)
);

create index if not exists plan_exercises_day_idx on public.plan_exercises (plan_day_id);
create index if not exists plan_exercises_user_idx on public.plan_exercises (user_id);

alter table public.plan_exercises enable row level security;
revoke all on public.plan_exercises from public, anon, authenticated;
grant select, insert, update, delete on public.plan_exercises to authenticated;

drop policy if exists plan_exercises_owner_select on public.plan_exercises;
drop policy if exists plan_exercises_owner_insert on public.plan_exercises;
drop policy if exists plan_exercises_owner_update on public.plan_exercises;
drop policy if exists plan_exercises_owner_delete on public.plan_exercises;
create policy plan_exercises_owner_select on public.plan_exercises for select to authenticated
  using ((select auth.uid()) = user_id);
create policy plan_exercises_owner_insert on public.plan_exercises for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy plan_exercises_owner_update on public.plan_exercises for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy plan_exercises_owner_delete on public.plan_exercises for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 7. Actual workouts (in-progress, paused, completed, cancelled) separated from prescribed plan
create table if not exists public.workouts (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plan_day_id uuid references public.plan_days(id) on delete set null,
  title text not null,
  workout_date date not null,
  planned_date date,
  status text not null check (status in ('in_progress', 'paused', 'completed', 'cancelled')),
  is_calibration boolean not null default false,
  is_repeat_calibration boolean not null default false,
  calibration_part smallint check (calibration_part is null or calibration_part in (1, 2)),
  is_light boolean not null default false,
  auto_rest boolean not null default true,
  started_at timestamptz not null,
  ended_at timestamptz,
  planned_minutes smallint check (planned_minutes is null or (planned_minutes >= 5 and planned_minutes <= 300)),
  active_duration_ms bigint not null default 0 check (active_duration_ms >= 0),
  paused_at timestamptz,
  paused_ms bigint not null default 0 check (paused_ms >= 0),
  auto_paused boolean not null default false,
  last_active_at timestamptz,
  rest_end_at timestamptz,
  rest_paused_ms bigint check (rest_paused_ms is null or rest_paused_ms >= 0),
  current_item_index integer not null default 0 check (current_item_index >= 0),
  total_exercises integer not null default 0 check (total_exercises >= 0),
  total_sets integer not null default 0 check (total_sets >= 0),
  working_sets integer not null default 0 check (working_sets >= 0),
  total_reps integer not null default 0 check (total_reps >= 0),
  total_volume_kg numeric(12, 2) not null default 0 check (total_volume_kg >= 0),
  draft_state jsonb,
  raw_payload jsonb not null check (jsonb_typeof(raw_payload) = 'object'),
  client_updated_at timestamptz not null default now(),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workouts_user_date_started_idx
  on public.workouts (user_id, workout_date desc, started_at desc);
create index if not exists workouts_user_status_idx
  on public.workouts (user_id, status);
create index if not exists workouts_plan_day_idx
  on public.workouts (plan_day_id);

drop trigger if exists workouts_set_updated_at on public.workouts;
create trigger workouts_set_updated_at
  before update on public.workouts
  for each row execute function public.set_updated_at();

alter table public.workouts enable row level security;
revoke all on public.workouts from public, anon, authenticated;
grant select, insert, update, delete on public.workouts to authenticated;

drop policy if exists workouts_owner_select on public.workouts;
drop policy if exists workouts_owner_insert on public.workouts;
drop policy if exists workouts_owner_update on public.workouts;
drop policy if exists workouts_owner_delete on public.workouts;
create policy workouts_owner_select on public.workouts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy workouts_owner_insert on public.workouts for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy workouts_owner_update on public.workouts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workouts_owner_delete on public.workouts for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id text not null references public.workouts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  order_index smallint not null check (order_index >= 0),
  exercise_id text not null,
  muscle_group text not null,
  station_id text,
  station_label text,
  load_mode text,
  kg_step numeric(6, 3) check (kg_step is null or (kg_step > 0 and kg_step <= 100)),
  per_dumbbell boolean not null default false,
  pain_reported boolean not null default false,
  stable_technique boolean not null default false,
  revised boolean not null default false,
  prescribed_target jsonb not null,
  prescribed_plan jsonb,
  unique (workout_id, order_index)
);

create index if not exists workout_exercises_workout_idx on public.workout_exercises (workout_id);
create index if not exists workout_exercises_user_exercise_idx on public.workout_exercises (user_id, exercise_id);

alter table public.workout_exercises enable row level security;
revoke all on public.workout_exercises from public, anon, authenticated;
grant select, insert, update, delete on public.workout_exercises to authenticated;

drop policy if exists workout_exercises_owner_select on public.workout_exercises;
drop policy if exists workout_exercises_owner_insert on public.workout_exercises;
drop policy if exists workout_exercises_owner_update on public.workout_exercises;
drop policy if exists workout_exercises_owner_delete on public.workout_exercises;
create policy workout_exercises_owner_select on public.workout_exercises for select to authenticated
  using ((select auth.uid()) = user_id);
create policy workout_exercises_owner_insert on public.workout_exercises for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy workout_exercises_owner_update on public.workout_exercises for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workout_exercises_owner_delete on public.workout_exercises for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  workout_id text not null references public.workouts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  set_index smallint not null check (set_index >= 0),
  plan_slot smallint,
  is_warmup boolean not null default false,
  prescribed_kg numeric(7, 3) check (prescribed_kg is null or (prescribed_kg >= 0 and prescribed_kg <= 1500)),
  prescribed_reps integer check (prescribed_reps is null or (prescribed_reps >= 0 and prescribed_reps <= 999)),
  actual_kg numeric(7, 3) check (actual_kg is null or (actual_kg >= 0 and actual_kg <= 1500)),
  actual_kg_raw text not null default '',
  actual_reps integer check (actual_reps is null or (actual_reps >= 0 and actual_reps <= 999)),
  actual_reps_raw text not null default '',
  rir smallint check (rir is null or (rir >= 0 and rir <= 10)),
  rir_raw text not null default '',
  effort text not null default '',
  done boolean not null default false,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  was_manually_adjusted boolean not null default false,
  unique (workout_exercise_id, set_index)
);

create index if not exists workout_sets_exercise_idx on public.workout_sets (workout_exercise_id);
create index if not exists workout_sets_workout_idx on public.workout_sets (workout_id);
create index if not exists workout_sets_user_workout_idx on public.workout_sets (user_id, workout_id);

alter table public.workout_sets enable row level security;
revoke all on public.workout_sets from public, anon, authenticated;
grant select, insert, update, delete on public.workout_sets to authenticated;

drop policy if exists workout_sets_owner_select on public.workout_sets;
drop policy if exists workout_sets_owner_insert on public.workout_sets;
drop policy if exists workout_sets_owner_update on public.workout_sets;
drop policy if exists workout_sets_owner_delete on public.workout_sets;
create policy workout_sets_owner_select on public.workout_sets for select to authenticated
  using ((select auth.uid()) = user_id);
create policy workout_sets_owner_insert on public.workout_sets for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy workout_sets_owner_update on public.workout_sets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workout_sets_owner_delete on public.workout_sets for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 8. Explicit load progression approvals
create table if not exists public.progression_approvals (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  approval_key text not null,
  workout_id text not null,
  reference_workout_id text,
  exercise_id text not null,
  station_id text,
  load_mode text,
  approved_kg numeric(7, 3) not null check (approved_kg >= 0 and approved_kg <= 1500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, approval_key)
);

create index if not exists progression_approvals_user_exercise_idx
  on public.progression_approvals (user_id, exercise_id);

drop trigger if exists progression_approvals_set_updated_at on public.progression_approvals;
create trigger progression_approvals_set_updated_at
  before update on public.progression_approvals
  for each row execute function public.set_updated_at();

alter table public.progression_approvals enable row level security;
revoke all on public.progression_approvals from public, anon, authenticated;
grant select, insert, update, delete on public.progression_approvals to authenticated;

drop policy if exists progression_approvals_owner_select on public.progression_approvals;
drop policy if exists progression_approvals_owner_insert on public.progression_approvals;
drop policy if exists progression_approvals_owner_update on public.progression_approvals;
drop policy if exists progression_approvals_owner_delete on public.progression_approvals;
create policy progression_approvals_owner_select on public.progression_approvals for select to authenticated
  using ((select auth.uid()) = user_id);
create policy progression_approvals_owner_insert on public.progression_approvals for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy progression_approvals_owner_update on public.progression_approvals for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy progression_approvals_owner_delete on public.progression_approvals for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 9. Meals diary (normalized index + payload + tombstones)
create table if not exists public.meals (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  meal_date date,
  deleted boolean not null default false,
  created_ms bigint not null check (created_ms >= 0),
  updated_ms bigint not null check (updated_ms >= 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

create index if not exists meals_user_date_idx on public.meals (user_id, meal_date desc);

drop trigger if exists meals_set_updated_at on public.meals;
create trigger meals_set_updated_at
  before update on public.meals
  for each row execute function public.set_updated_at();

alter table public.meals enable row level security;
revoke all on public.meals from public, anon, authenticated;
grant select, insert, update, delete on public.meals to authenticated;

drop policy if exists meals_owner_select on public.meals;
drop policy if exists meals_owner_insert on public.meals;
drop policy if exists meals_owner_update on public.meals;
drop policy if exists meals_owner_delete on public.meals;
create policy meals_owner_select on public.meals for select to authenticated
  using ((select auth.uid()) = user_id);
create policy meals_owner_insert on public.meals for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy meals_owner_update on public.meals for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy meals_owner_delete on public.meals for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 10. Allow owner deletion on legacy athlete_records for GDPR/account deletion
grant delete on public.athlete_records to authenticated;
drop policy if exists personal_delete on public.athlete_records;
create policy personal_delete on public.athlete_records for delete to authenticated
  using ((select auth.uid()) = owner);

-- 11. Real exercise stats view (security_invoker ensures caller RLS applies)
create or replace view public.user_exercise_stats
with (security_invoker = true)
as
select
  w.user_id,
  we.exercise_id,
  coalesce(we.station_id, 'general') as station_id,
  coalesce(we.load_mode, 'default') as load_mode,
  count(distinct w.id) as sessions_count,
  count(ws.id) as working_sets_count,
  coalesce(sum(ws.actual_reps), 0) as total_reps,
  coalesce(round(sum(coalesce(ws.actual_kg, 0) * coalesce(ws.actual_reps, 0)), 2), 0) as total_volume_kg,
  max(ws.actual_kg) as max_weight_kg,
  max(w.workout_date) as last_performed_date
from public.workouts w
join public.workout_exercises we on we.workout_id = w.id
join public.workout_sets ws on ws.workout_exercise_id = we.id
where w.status = 'completed'
  and ws.done = true
  and ws.is_warmup = false
group by
  w.user_id,
  we.exercise_id,
  coalesce(we.station_id, 'general'),
  coalesce(we.load_mode, 'default');

revoke all on public.user_exercise_stats from public, anon, authenticated;
grant select on public.user_exercise_stats to authenticated;
