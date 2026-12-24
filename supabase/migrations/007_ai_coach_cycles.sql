-- IRONIX AI Coach monthly cycles, progress reports, AI consent, barbell config, and usage ledger.
-- Purely additive migration (safe on live Supabase after 001..006).

-- 1. Profile extensions: explicit AI consent + barbell & plate settings
alter table public.user_profiles
  add column if not exists ai_consent_granted boolean not null default false;

alter table public.user_profiles
  add column if not exists ai_consent_at timestamptz;

alter table public.user_profiles
  add column if not exists barbell_kg numeric(5, 2) not null default 20
    check (barbell_kg > 0 and barbell_kg <= 50);

alter table public.user_profiles
  add column if not exists plate_inventory numeric(5, 2)[] not null default array[25, 20, 15, 10, 5, 2.5, 1.25]::numeric(5, 2)[];

-- 2. Monthly training cycles (stores immutable initial AI/algorithm monthly plan, realistic goals, and usage metadata)
create table if not exists public.training_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  status text not null default 'active' check (status in ('calibrating', 'active', 'review_due', 'completed')),
  start_date date not null,
  end_date date not null,
  plan_id uuid references public.training_plans(id) on delete set null,
  plan_version integer check (plan_version is null or plan_version >= 1),
  source text not null default 'algorithm' check (source in ('deepseek', 'algorithm')),
  model_used text not null default '',
  goals jsonb not null default '{}'::jsonb check (jsonb_typeof(goals) = 'object'),
  plan_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(plan_payload) = 'object'),
  coach_summary text not null default '' check (char_length(coach_summary) <= 4000),
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  estimated_cost_usd numeric(10, 6) not null default 0 check (estimated_cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, cycle_number)
);

create index if not exists training_cycles_user_cycle_idx
  on public.training_cycles (user_id, cycle_number desc);
create index if not exists training_cycles_plan_idx
  on public.training_cycles (plan_id);

create trigger training_cycles_set_updated_at
  before update on public.training_cycles
  for each row execute function public.set_updated_at();

alter table public.training_cycles enable row level security;
revoke all on public.training_cycles from public, anon, authenticated;
grant select, insert, update, delete on public.training_cycles to authenticated;

create policy training_cycles_owner_select on public.training_cycles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy training_cycles_owner_insert on public.training_cycles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy training_cycles_owner_update on public.training_cycles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy training_cycles_owner_delete on public.training_cycles for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. End-of-month cycle reports (factual computed metrics + neutral AI/algorithm analysis)
create table if not exists public.cycle_reports (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.training_cycles(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  report_date date not null,
  factual_metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(factual_metrics) = 'object'),
  ai_analysis jsonb not null default '{}'::jsonb check (jsonb_typeof(ai_analysis) = 'object'),
  source text not null default 'algorithm' check (source in ('deepseek', 'algorithm')),
  model_used text not null default '',
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  estimated_cost_usd numeric(10, 6) not null default 0 check (estimated_cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id)
);

create index if not exists cycle_reports_user_date_idx
  on public.cycle_reports (user_id, report_date desc);

create trigger cycle_reports_set_updated_at
  before update on public.cycle_reports
  for each row execute function public.set_updated_at();

alter table public.cycle_reports enable row level security;
revoke all on public.cycle_reports from public, anon, authenticated;
grant select, insert, update, delete on public.cycle_reports to authenticated;

create policy cycle_reports_owner_select on public.cycle_reports for select to authenticated
  using ((select auth.uid()) = user_id);
create policy cycle_reports_owner_insert on public.cycle_reports for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy cycle_reports_owner_update on public.cycle_reports for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy cycle_reports_owner_delete on public.cycle_reports for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4. AI usage ledger: rate limiting, budget caps, audit trail, and idempotent response cache
create table if not exists public.ai_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  action text not null check (action in ('generate_initial_plan', 'analyze_and_next_cycle')),
  idempotency_key text not null check (char_length(idempotency_key) between 4 and 128),
  status text not null check (status in ('ok', 'fallback', 'error', 'budget_exceeded', 'rate_limited')),
  model text not null default '',
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  estimated_cost_usd numeric(10, 6) not null default 0 check (estimated_cost_usd >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  error_code text not null default '',
  response_payload jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, action, idempotency_key)
);

create index if not exists ai_usage_ledger_user_created_idx
  on public.ai_usage_ledger (user_id, created_at desc);

alter table public.ai_usage_ledger enable row level security;
revoke all on public.ai_usage_ledger from public, anon, authenticated;
grant select, insert, update, delete on public.ai_usage_ledger to authenticated;

create policy ai_usage_ledger_owner_select on public.ai_usage_ledger for select to authenticated
  using ((select auth.uid()) = user_id);
create policy ai_usage_ledger_owner_insert on public.ai_usage_ledger for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy ai_usage_ledger_owner_update on public.ai_usage_ledger for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy ai_usage_ledger_owner_delete on public.ai_usage_ledger for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 5. Keep account deletion complete for new tables
create or replace function public.delete_my_data()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  delete from public.ai_usage_ledger where user_id = v_user;
  delete from public.cycle_reports where user_id = v_user;
  delete from public.training_cycles where user_id = v_user;
  delete from public.workout_sets where user_id = v_user;
  delete from public.workout_exercises where user_id = v_user;
  delete from public.workouts where user_id = v_user;
  delete from public.calibration_entries where user_id = v_user;
  delete from public.calibrations where user_id = v_user;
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
