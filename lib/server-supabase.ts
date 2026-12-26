import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js"
import { exercise } from "./catalog"
import {
  empty,
  isoInTimezone,
  mergeMeasurement,
  type AiMonthlyPlanPayload,
  type Approval,
  type CycleAiAnalysis,
  type CycleFactualMetrics,
  type CycleGoal,
  type CycleReport,
  type Data,
  type Measurement,
  type Settings,
  type Station,
  type TrainingCycle,
  type Workout,
} from "./model"
import type { MealRecord } from "./nutrition"
import { computeAuthoritativeClubMetrics, type MonthlyPlanSnapshot } from "./stats"
import type { SetupDraft, Template, Tile } from "./storage"
import { approvalRecordKey, elapsedWorkoutMs, numberOf, total, working } from "./training"
import { validRecord, workoutSchema } from "./validation"

export const noStoreHeaders = { "Cache-Control": "private, no-store" }

export function createUserSupabase(authHeader: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key || !URL.canParse(url) || !/^https?:\/\//i.test(url)) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authHeader } },
  })
}

/**
 * Server-only privileged client. Used strictly for username+password auth flows
 * (createUser without sending email, username lookup) and deleting auth.users rows
 * after the user explicitly confirms account deletion and RLS delete_my_data() succeeds.
 */
export function createAdminSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !secretKey || !URL.canParse(url) || !/^https?:\/\//i.test(url)) return null
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export async function authenticateRequest(req: Request): Promise<
  | { ok: true; api: SupabaseClient; user: User; authHeader: string }
  | { ok: false; status: 401 | 503 }
> {
  const authHeader = req.headers.get("authorization")
  if (!authHeader?.startsWith("Bearer ")) return { ok: false, status: 401 }
  const api = createUserSupabase(authHeader)
  if (!api) return { ok: false, status: 503 }
  const {
    data: { user },
    error,
  } = await api.auth.getUser(authHeader.slice(7))
  if (error || !user) return { ok: false, status: 401 }
  return { ok: true, api, user, authHeader }
}

function parseNumOrNull(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null
  const n = numberOf(raw)
  return Number.isFinite(n) ? n : null
}

function parseIntOrNull(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null
  const n = Number(raw)
  return Number.isInteger(n) ? n : null
}

function msToIso(ms: number | undefined): string | null {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return null
  return new Date(ms).toISOString()
}

export type SyncPreferencesInput = {
  units?: "kg" | "t"
  tiles?: Tile[]
  templates?: Template[]
  tourSeen?: boolean
  timezone?: string
}

export type V2SyncInput = {
  version: 2
  owner: string
  today?: string
  timezone?: string
  settings?: Settings
  workouts?: Workout[]
  draft?: Workout | null
  measurements?: Measurement[]
  approvals?: Approval[]
  meals?: MealRecord[]
  setupDraft?: SetupDraft | null
  preferences?: SyncPreferencesInput
  planSnapshot?: MonthlyPlanSnapshot
  rows?: { key: string; payload: Record<string, unknown> }[]
}

function buildProfileRow(
  userId: string,
  settings?: Settings,
  preferences?: SyncPreferencesInput,
  setupDraft?: SetupDraft | null,
  timezone?: string,
) {
  const row: Record<string, unknown> = { user_id: userId }
  if (timezone) row.timezone = timezone
  if (preferences?.timezone) row.timezone = preferences.timezone
  if (preferences?.units) row.units = preferences.units
  if (preferences?.tiles) row.summary_tiles = preferences.tiles
  if (preferences?.tourSeen !== undefined) row.tour_seen = preferences.tourSeen

  if (setupDraft !== undefined) {
    if (setupDraft === null) {
      row.onboarding_draft = null
      row.onboarding_step = 0
    } else {
      row.onboarding_draft = setupDraft
      row.onboarding_step = setupDraft.step
    }
  }

  if (settings) {
    const p = settings.profile
    const isConfigured = Boolean(p.name?.trim() && p.age >= 10 && p.height >= 80 && p.weight >= 20 && p.days.length > 0)
    row.display_name = p.name.trim().slice(0, 35)
    row.sex = p.sex ?? null
    row.build_view = p.buildView ?? null
    row.age = p.age >= 10 && p.age <= 100 ? Math.round(p.age) : null
    row.height_cm = p.height >= 80 && p.height <= 250 ? p.height : null
    row.current_weight_kg = p.weight >= 20 && p.weight <= 400 ? p.weight : null
    row.goal_code = p.goal
    row.experience_level = p.level
    row.schedule_days = p.days
    row.session_minutes = Math.min(120, Math.max(20, Math.round(p.minutes)))
    row.split_style = p.style ?? "auto"
    row.split_start = p.splitStart ?? 0
    row.custom_split = p.customSplit ?? {}
    row.variety_preference = p.variety ?? "balanced"
    if (p.aiConsent !== undefined) row.ai_consent_granted = !!p.aiConsent
    if (p.aiConsentAt !== undefined) row.ai_consent_at = p.aiConsentAt || null
    if (p.barbellKg !== undefined && p.barbellKg >= 5 && p.barbellKg <= 50) {
      row.barbell_kg = p.barbellKg
    }
    if (p.plateInventory?.length) {
      row.plate_inventory = p.plateInventory
    }
    row.focus_muscles = p.focus
    row.avoid_muscles = p.avoid
    row.available_gear = p.gear
    row.other_gear = (p.otherGear ?? "").slice(0, 160)
    row.selected_exercises = p.selectedExercises ?? []
    row.blocked_exercises = settings.blocked ?? []
    row.pain_regions = p.regions ?? []
    row.elbow_note = !!p.elbow
    row.limitations = (p.limitations ?? "").slice(0, 600)
    row.program_start = p.start || null
    row.calibration_mode = settings.calibrationMode ?? "dedicated"
    row.needs_calibration = settings.needsCalibration ?? true
    row.remind_after = settings.remindAfter ?? null
    if (p.timezone) row.timezone = p.timezone
    row.onboarding_completed = isConfigured
    if (isConfigured) row.tour_seen = true
    row.nutrition_goals = settings.nutritionGoals ?? null
    row.archive_dates = settings.archive ?? []
    row.rest_days = settings.restDays ?? []
    row.rescheduled_dates = settings.rescheduled ?? {}
    row.plan_overrides = settings.planOverrides ?? {}
    row.pauses = settings.pauses ?? []
    row.default_stations = settings.defaultStations ?? {}
  }

  return row
}

type ProfileRow = {
  user_id: string
  display_name: string
  sex: "female" | "male" | null
  build_view: "m1" | "m2" | "m3" | "f1" | "f2" | "f3" | null
  age: number | null
  height_cm: number | null
  current_weight_kg: number | null
  goal_code: number | null
  experience_level: number | null
  schedule_days: number[] | null
  session_minutes: number | null
  split_style: "auto" | "full" | "split" | "ppl" | "groups" | null
  split_start: number | null
  custom_split: Record<string, string[]> | null
  variety_preference: "stable" | "balanced" | "varied" | null
  ai_consent_granted: boolean | null
  ai_consent_at: string | null
  barbell_kg: number | null
  plate_inventory: number[] | null
  focus_muscles: string[] | null
  avoid_muscles: string[] | null
  available_gear: number[] | null
  other_gear: string | null
  selected_exercises: string[] | null
  blocked_exercises: string[] | null
  pain_regions: string[] | null
  elbow_note: boolean | null
  limitations: string | null
  program_start: string | null
  calibration_mode: "gradual" | "dedicated" | null
  needs_calibration: boolean | null
  remind_after: string | null
  timezone: string | null
  onboarding_completed: boolean | null
  onboarding_draft: SetupDraft | null
  tour_seen: boolean | null
  units: "kg" | "t" | null
  summary_tiles: Tile[] | null
  nutrition_goals: Settings["nutritionGoals"] | null
  archive_dates: string[] | null
  rest_days: string[] | null
  rescheduled_dates: Record<string, string> | null
  plan_overrides: Settings["planOverrides"] | null
  pauses: Settings["pauses"] | null
  default_stations: Record<string, string> | null
}

type StationRow = {
  id: string
  exercise_id: string
  label: string
  load_mode: Station["loadMode"] | null
  kg_step: number | null
}

type TemplateRow = {
  template_key: string
  template_slot: string
  title: string
  for_date: string | null
  items: Template["items"]
}

type MeasurementRow = {
  measured_date: string
  weight_kg: number | null
  body_fat_pct: number | null
  waist_cm: number | null
  chest_cm: number | null
  hip_cm: number | null
  arm_cm: number | null
}

function rowToSettings(
  row: ProfileRow | null,
  stations: StationRow[],
  activePlanVersion: number | undefined,
): Settings | undefined {
  if (!row) return undefined
  if (!row.onboarding_completed && !row.display_name && !row.age && !row.program_start) return undefined
  return {
    ...(row.nutrition_goals ? { nutritionGoals: row.nutrition_goals } : {}),
    ...(row.rest_days?.length ? { restDays: row.rest_days } : {}),
    ...(row.remind_after ? { remindAfter: row.remind_after } : {}),
    ...(activePlanVersion ? { planVersion: activePlanVersion } : {}),
    needsCalibration: row.needs_calibration ?? true,
    calibrationMode: row.calibration_mode ?? "dedicated",
    ...(stations.length
      ? {
          stations: stations.map((s) => ({
            id: s.id,
            exercise: s.exercise_id,
            label: s.label,
            ...(s.load_mode ? { loadMode: s.load_mode } : {}),
            ...(s.kg_step !== null && s.kg_step !== undefined ? { kgStep: Number(s.kg_step) } : {}),
          })),
        }
      : {}),
    ...(row.default_stations && Object.keys(row.default_stations).length
      ? { defaultStations: row.default_stations }
      : {}),
    ...(row.plan_overrides && Object.keys(row.plan_overrides).length
      ? { planOverrides: row.plan_overrides }
      : {}),
    ...(row.rescheduled_dates && Object.keys(row.rescheduled_dates).length
      ? { rescheduled: row.rescheduled_dates }
      : {}),
    ...(row.blocked_exercises?.length ? { blocked: row.blocked_exercises } : {}),
    archive: row.archive_dates ?? [],
    pauses: row.pauses ?? [],
    profile: {
      ...(row.sex ? { sex: row.sex } : {}),
      ...(row.build_view ? { buildView: row.build_view } : {}),
      name: row.display_name ?? "",
      age: row.age ?? 0,
      height: row.height_cm !== null ? Number(row.height_cm) : 0,
      weight: row.current_weight_kg !== null ? Number(row.current_weight_kg) : 0,
      goal: row.goal_code ?? 0,
      level: row.experience_level ?? 0,
      days: (row.schedule_days ?? []).map(Number),
      minutes: row.session_minutes ?? 60,
      ...(row.split_style ? { style: row.split_style } : {}),
      splitStart: row.split_start ?? 0,
      ...(row.variety_preference ? { variety: row.variety_preference } : {}),
      ...(row.selected_exercises?.length ? { selectedExercises: row.selected_exercises } : {}),
      ...(row.custom_split && Object.keys(row.custom_split).length ? { customSplit: row.custom_split } : {}),
      ...(row.ai_consent_granted !== null && row.ai_consent_granted !== undefined
        ? { aiConsent: !!row.ai_consent_granted }
        : {}),
      ...(row.ai_consent_at ? { aiConsentAt: row.ai_consent_at } : {}),
      ...(row.barbell_kg !== null && row.barbell_kg !== undefined
        ? { barbellKg: Number(row.barbell_kg) }
        : {}),
      ...(row.plate_inventory?.length ? { plateInventory: row.plate_inventory.map(Number) } : {}),
      ...(row.timezone ? { timezone: row.timezone } : {}),
      ...(row.other_gear ? { otherGear: row.other_gear } : {}),
      focus: (row.focus_muscles ?? []) as Settings["profile"]["focus"],
      gear: (row.available_gear ?? []).map(Number),
      avoid: (row.avoid_muscles ?? []) as Settings["profile"]["avoid"],
      ...(row.pain_regions?.length ? { regions: row.pain_regions as Settings["profile"]["regions"] } : {}),
      ...(row.elbow_note ? { elbow: true } : {}),
      limitations: row.limitations ?? "",
      start: row.program_start ?? isoInTimezone(new Date(), row.timezone ?? "UTC"),
    },
  }
}

function rowToMeasurement(r: MeasurementRow): Measurement {
  return {
    date: r.measured_date,
    ...(r.weight_kg !== null ? { weight: Number(r.weight_kg) } : {}),
    ...(r.body_fat_pct !== null ? { bodyFat: Number(r.body_fat_pct) } : {}),
    ...(r.waist_cm !== null ? { waist: Number(r.waist_cm) } : {}),
    ...(r.chest_cm !== null ? { chest: Number(r.chest_cm) } : {}),
    ...(r.hip_cm !== null ? { hip: Number(r.hip_cm) } : {}),
    ...(r.arm_cm !== null ? { arm: Number(r.arm_cm) } : {}),
  }
}

function validateCalibrationExclusions(w: Workout, avoidMuscles: string[]): string | null {
  if (!w.calibration || !avoidMuscles.length) return null
  const avoidSet = new Set(avoidMuscles)
  for (const item of w.items) {
    const ex = exercise(item.id)
    if (avoidSet.has(ex.main) || ex.secondary.some((g) => avoidSet.has(g))) {
      return `excluded_muscle_in_calibration:${item.id}`
    }
  }
  return null
}

async function upsertWorkoutNormalized(
  api: SupabaseClient,
  userId: string,
  w: Workout,
  avoidMuscles: string[],
  isDraft: boolean,
): Promise<{ error?: string; status?: number }> {
  if (isDraft && w.calibration) {
    const bad = validateCalibrationExclusions(w, avoidMuscles)
    if (bad) return { error: bad, status: 400 }
  }

  const status = w.end !== undefined ? "completed" : w.pausedAt !== undefined ? "paused" : "in_progress"
  const sums = total(w)
  const workingSets = w.items.reduce((n, m) => n + m.sets.filter(working).length, 0)
  const activeMs = elapsedWorkoutMs(w, w.end ?? w.pausedAt ?? w.lastActiveAt ?? w.started)

  // Link to active plan_day when planned_date matches
  let planDayId: string | null = null
  if (w.planned) {
    const { data: dayRow } = await api
      .from("plan_days")
      .select("id, training_plans!inner(status)")
      .eq("user_id", userId)
      .eq("scheduled_date", w.planned)
      .eq("training_plans.status", "active")
      .limit(1)
      .maybeSingle()
    if (dayRow?.id) planDayId = dayRow.id
  }

  const calPart: 1 | 2 | null = w.calibration ? (w.calibrationPart ?? (w.repeat ? 2 : 1)) : null
  const workoutRow = {
    id: w.id,
    user_id: userId,
    plan_day_id: planDayId,
    title: w.title,
    workout_date: w.date,
    planned_date: w.planned ?? null,
    status,
    is_calibration: !!w.calibration,
    is_repeat_calibration: !!w.repeat,
    calibration_part: calPart,
    is_light: !!w.light,
    auto_rest: w.autoRest !== false,
    started_at: new Date(w.started).toISOString(),
    ended_at: msToIso(w.end),
    planned_minutes: w.plannedMinutes ? Math.min(300, Math.max(5, Math.round(w.plannedMinutes))) : null,
    active_duration_ms: Math.max(0, Math.round(activeMs)),
    paused_at: msToIso(w.pausedAt),
    paused_ms: Math.max(0, Math.round(w.pausedMs ?? 0)),
    auto_paused: !!w.autoPaused,
    last_active_at: msToIso(w.lastActiveAt),
    rest_end_at: msToIso(w.restEnd),
    rest_paused_ms: w.restPausedMs !== undefined ? Math.max(0, Math.round(w.restPausedMs)) : null,
    current_item_index: Math.max(0, w.current ?? 0),
    total_exercises: sums.exercises,
    total_sets: sums.sets,
    working_sets: workingSets,
    total_reps: sums.reps,
    total_volume_kg: sums.volume,
    draft_state:
      w.end === undefined
        ? {
            entry: w.entry ?? null,
            resting: w.resting ?? null,
            setOffset: w.setOffset ?? null,
            stopwatch: w.stopwatch ?? null,
            skippedExercises: w.skippedExercises ?? [],
          }
        : null,
    raw_payload: w,
    client_updated_at: new Date(w.lastActiveAt ?? w.end ?? Date.now()).toISOString(),
  }

  const { error: wErr } = await api.from("workouts").upsert(workoutRow, { onConflict: "id" })
  if (wErr) return { error: wErr.message, status: 502 }

  // Upsert exercises (keeping order_index unique)
  const exRows = w.items.map((m, orderIndex) => ({
    workout_id: w.id,
    user_id: userId,
    order_index: orderIndex,
    exercise_id: m.id,
    muscle_group: exercise(m.id).main,
    station_id: m.stationId ?? null,
    station_label: m.stationLabel ?? null,
    load_mode: m.loadMode ?? null,
    kg_step: m.kgStep ?? null,
    per_dumbbell: !!m.perDumbbell,
    pain_reported: !!m.pain,
    stable_technique: !!m.stable,
    revised: !!m.revised,
    prescribed_target: m.target,
    prescribed_plan: m.plan ?? null,
  }))

  // Remove trailing exercises if user deleted/shortened exercise list
  const { error: delExtraExErr } = await api
    .from("workout_exercises")
    .delete()
    .eq("workout_id", w.id)
    .gte("order_index", exRows.length)
  if (delExtraExErr) return { error: delExtraExErr.message, status: 502 }

  if (exRows.length) {
    const { data: savedExercises, error: exErr } = await api
      .from("workout_exercises")
      .upsert(exRows, { onConflict: "workout_id,order_index" })
      .select("id, order_index")
    if (exErr) return { error: exErr.message, status: 502 }

    const exIdByOrder = new Map<number, string>(
      (savedExercises ?? []).map((r) => [r.order_index as number, r.id as string]),
    )

    for (let i = 0; i < w.items.length; i++) {
      const m = w.items[i]
      const weId = exIdByOrder.get(i)
      if (!weId) continue

      const { error: delExtraSetErr } = await api
        .from("workout_sets")
        .delete()
        .eq("workout_exercise_id", weId)
        .gte("set_index", m.sets.length)
      if (delExtraSetErr) return { error: delExtraSetErr.message, status: 502 }

      if (m.sets.length) {
        const setRows = m.sets.map((s, setIndex) => {
          const slotGoal = s.slot !== undefined && !s.warmup ? m.plan?.[s.slot] : undefined
          const prescribedKg = slotGoal?.kg ?? null
          const prescribedReps = slotGoal?.reps ?? null
          const actualKg = parseNumOrNull(s.kg)
          const actualReps = parseIntOrNull(s.reps)
          const manualDiff =
            s.done &&
            ((prescribedKg !== null && actualKg !== null && actualKg !== prescribedKg) ||
              (prescribedReps !== null && actualReps !== null && actualReps !== prescribedReps))
          return {
            workout_exercise_id: weId,
            workout_id: w.id,
            user_id: userId,
            set_index: setIndex,
            plan_slot: s.slot ?? null,
            is_warmup: !!s.warmup,
            prescribed_kg: prescribedKg,
            prescribed_reps: prescribedReps,
            actual_kg: actualKg,
            actual_kg_raw: s.kg ?? "",
            actual_reps: actualReps,
            actual_reps_raw: s.reps ?? "",
            rir: parseIntOrNull(s.rir),
            rir_raw: s.rir ?? "",
            effort: s.effort ?? "",
            done: !!s.done,
            duration_ms: s.durationMs !== undefined ? Math.max(0, Math.round(s.durationMs)) : null,
            was_manually_adjusted: Boolean(manualDiff || m.revised),
          }
        })
        const { error: setErr } = await api
          .from("workout_sets")
          .upsert(setRows, { onConflict: "workout_exercise_id,set_index" })
        if (setErr) return { error: setErr.message, status: 502 }
      }
    }
  }

  // Mirror calibration records & per-set entries into dedicated calibrations tables
  if (w.calibration && calPart) {
    const totalSets = w.items.reduce((n, m) => n + Math.max(m.sets.length, m.target.sets), 0)
    const completedSets = w.items.reduce((n, m) => n + m.sets.filter((s) => s.done).length, 0)
    const progressPct =
      status === "completed"
        ? 100
        : totalSets > 0
          ? Math.min(99, Math.round((completedSets / totalSets) * 100))
          : 0
    const skippedSet = new Set(w.skippedExercises ?? [])
    const calRow = {
      id: w.id,
      user_id: userId,
      part: calPart,
      calibration_date: w.date,
      title: w.title,
      status,
      progress_pct: progressPct,
      completed_sets: completedSets,
      total_sets: totalSets,
      skipped_exercises: [...skippedSet],
      excluded_muscles: avoidMuscles,
      current_item_index: Math.max(0, w.current ?? 0),
      started_at: new Date(w.started).toISOString(),
      completed_at: msToIso(w.end),
      paused_at: msToIso(w.pausedAt),
      paused_ms: Math.max(0, Math.round(w.pausedMs ?? 0)),
      workout_payload: w,
    }
    const { error: calErr } = await api.from("calibrations").upsert(calRow, { onConflict: "id" })
    if (calErr) return { error: calErr.message, status: 502 }

    const calEntries = w.items.flatMap((m, itemIndex) =>
      m.sets.map((s, setIndex) => ({
        calibration_id: w.id,
        user_id: userId,
        item_index: itemIndex,
        set_index: setIndex,
        muscle_group: exercise(m.id).main,
        exercise_id: m.id,
        station_id: m.stationId ?? null,
        station_label: m.stationLabel ?? null,
        load_mode: m.loadMode ?? null,
        weight_kg: parseNumOrNull(s.kg),
        reps: parseIntOrNull(s.reps),
        done: !!s.done,
        skipped: skippedSet.has(m.id) && !s.done,
        warmup: !!s.warmup,
        subjective_effort: s.effort ?? "",
        rir: parseIntOrNull(s.rir),
        pain: !!m.pain,
        stable_technique: !!m.stable,
        duration_ms: s.durationMs !== undefined ? Math.max(0, Math.round(s.durationMs)) : null,
      })),
    )
    if (calEntries.length) {
      const { error: ceErr } = await api
        .from("calibration_entries")
        .upsert(calEntries, { onConflict: "calibration_id,item_index,set_index" })
      if (ceErr) return { error: ceErr.message, status: 502 }
    }
  }

  // Keep legacy athlete_records updated for completed workouts
  if (w.end !== undefined) {
    const { error: arErr } = await api
      .from("athlete_records")
      .upsert({ owner: userId, key: "workout:" + w.id, payload: w }, { onConflict: "owner,key" })
    if (arErr) return { error: arErr.message, status: 502 }
  }

  return {}
}

export async function upsertPlanSnapshot(
  api: SupabaseClient,
  userId: string,
  snapshot: MonthlyPlanSnapshot,
): Promise<{ version?: number; planId?: string; error?: string }> {
  const { data: activePlan, error: activeErr } = await api
    .from("training_plans")
    .select("id, version, fingerprint")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle()
  if (activeErr) return { error: activeErr.message }

  if (activePlan && activePlan.fingerprint === snapshot.fingerprint) {
    return { version: activePlan.version as number, planId: activePlan.id as string }
  }

  const { data: maxRows, error: maxErr } = await api
    .from("training_plans")
    .select("version")
    .eq("user_id", userId)
    .order("version", { ascending: false })
    .limit(1)
  if (maxErr) return { error: maxErr.message }
  const nextVersion = maxRows?.length ? Number(maxRows[0].version) + 1 : 1

  if (activePlan?.id) {
    const { error: supErr } = await api
      .from("training_plans")
      .update({ status: "superseded" })
      .eq("id", activePlan.id)
      .eq("user_id", userId)
    if (supErr) return { error: supErr.message }
  }

  const { data: insertedPlan, error: planErr } = await api
    .from("training_plans")
    .insert({
      user_id: userId,
      version: nextVersion,
      status: "active",
      start_date: snapshot.startDate,
      end_date: snapshot.endDate,
      goal_code: snapshot.goalCode,
      split_style: snapshot.splitStyle,
      split_start: snapshot.splitStart,
      session_minutes: snapshot.sessionMinutes,
      calculation_source: snapshot.calculationSource,
      reason: snapshot.reason,
      fingerprint: snapshot.fingerprint,
    })
    .select("id, version")
    .single()
  if (planErr || !insertedPlan) return { error: planErr?.message ?? "plan_insert_failed" }

  const planId = insertedPlan.id as string
  const { data: insertedWeeks, error: weekErr } = await api
    .from("plan_weeks")
    .insert(
      snapshot.weeks.map((wk) => ({
        plan_id: planId,
        user_id: userId,
        week_number: wk.weekNumber,
        start_date: wk.startDate,
        end_date: wk.endDate,
      })),
    )
    .select("id, week_number")
  if (weekErr) return { error: weekErr.message }

  const weekIdByNum = new Map<number, string>(
    (insertedWeeks ?? []).map((w) => [w.week_number as number, w.id as string]),
  )

  const dayRows = snapshot.days
    .map((d) => {
      const weekId = weekIdByNum.get(d.weekNumber)
      if (!weekId) return null
      return {
        plan_id: planId,
        week_id: weekId,
        user_id: userId,
        scheduled_date: d.scheduledDate,
        original_date: d.originalDate ?? null,
        day_index: d.dayIndex,
        title: d.title,
        planned_minutes: d.plannedMinutes,
        is_recovery: d.isRecovery,
        is_paused: d.isPaused,
        is_rescheduled: d.isRescheduled,
        reason: d.reason ?? null,
        target_sets: d.targetSets,
        target_reps_low: d.targetRepsLow,
        target_reps_high: d.targetRepsHigh,
        target_rest_sec: d.targetRestSec,
        target_rir: d.targetRir,
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  if (dayRows.length) {
    const { data: insertedDays, error: dayErr } = await api
      .from("plan_days")
      .insert(dayRows)
      .select("id, scheduled_date")
    if (dayErr) return { error: dayErr.message }

    const dayIdByDate = new Map<string, string>(
      (insertedDays ?? []).map((d) => [d.scheduled_date as string, d.id as string]),
    )
    const exRows = snapshot.days.flatMap((d) => {
      const dayId = dayIdByDate.get(d.scheduledDate)
      if (!dayId) return []
      return d.exercises.map((ex) => ({
        plan_day_id: dayId,
        user_id: userId,
        order_index: ex.orderIndex,
        exercise_id: ex.exerciseId,
        muscle_group: ex.muscleGroup,
        station_id: ex.stationId ?? null,
        load_mode: ex.loadMode ?? null,
        recommended_sets: ex.recommendedSets,
        recommended_reps_low: ex.recommendedRepsLow,
        recommended_reps_high: ex.recommendedRepsHigh,
        recommended_kg: ex.recommendedKg ?? null,
        rest_seconds: ex.restSeconds,
        target_rir: ex.targetRir,
        goal_source: ex.goalSource,
        progression_state: ex.progressionState,
        calculation_reason: ex.calculationReason,
        prescribed_slots: ex.prescribedSlots,
      }))
    })
    if (exRows.length) {
      const { error: peErr } = await api.from("plan_exercises").insert(exRows)
      if (peErr) return { error: peErr.message }
    }
  }

  return { version: nextVersion, planId }
}

async function refreshClubMetricsIfVisible(
  api: SupabaseClient,
  userId: string,
  data: Data,
  today: string,
  timezone: string,
) {
  const { data: cp } = await api
    .from("club_profiles")
    .select("owner, visible, show_name, show_streak, show_flame, show_attendance")
    .eq("owner", userId)
    .maybeSingle()
  if (!cp || !cp.visible) return
  const metrics = computeAuthoritativeClubMetrics(data, today)
  const displayName = (data.settings?.profile.name ?? "").trim().slice(0, 35)
  await api
    .from("club_profiles")
    .update({
      show_name: !!cp.show_name,
      show_streak: !!cp.show_streak,
      show_flame: !!cp.show_flame,
      show_attendance: !!cp.show_attendance,
      display_name: cp.show_name ? displayName : "",
      streak: cp.show_streak ? metrics.streak : 0,
      compliant_days: cp.show_flame ? metrics.compliantDays : [],
      workouts_30d: cp.show_attendance ? metrics.workouts30d : 0,
      timezone,
    })
    .eq("owner", userId)
}

export async function hydrateUserState(api: SupabaseClient, userId: string) {
  const [
    profileRes,
    stationsRes,
    templatesRes,
    measurementsRes,
    completedWorkoutsRes,
    completedCalibrationsRes,
    activeDraftRes,
    approvalsRes,
    mealsRes,
    planRes,
    cyclesRes,
    reportsRes,
    legacyRes,
  ] = await Promise.all([
    api.from("user_profiles").select("*").eq("user_id", userId).maybeSingle(),
    api.from("user_stations").select("*").eq("user_id", userId),
    api.from("workout_templates").select("*").eq("user_id", userId),
    api
      .from("body_measurements")
      .select("measured_date,weight_kg,body_fat_pct,waist_cm,chest_cm,hip_cm,arm_cm")
      .eq("user_id", userId)
      .order("measured_date", { ascending: false }),
    api
      .from("workouts")
      .select("raw_payload,started_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("started_at", { ascending: false }),
    api
      .from("calibrations")
      .select("workout_payload")
      .eq("user_id", userId)
      .eq("status", "completed"),
    api
      .from("workouts")
      .select("raw_payload,updated_at")
      .eq("user_id", userId)
      .in("status", ["in_progress", "paused"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    api
      .from("progression_approvals")
      .select("workout_id,reference_workout_id,exercise_id,station_id,load_mode,approved_kg")
      .eq("user_id", userId),
    api.from("meals").select("payload").eq("user_id", userId),
    api
      .from("training_plans")
      .select("version")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle(),
    api
      .from("training_cycles")
      .select("*")
      .eq("user_id", userId)
      .order("cycle_number", { ascending: false })
      .limit(12),
    api
      .from("cycle_reports")
      .select("*")
      .eq("user_id", userId)
      .order("report_date", { ascending: false })
      .limit(12),
    api.from("athlete_records").select("key,payload").eq("owner", userId),
  ])

  const firstError =
    profileRes.error ||
    stationsRes.error ||
    templatesRes.error ||
    measurementsRes.error ||
    completedWorkoutsRes.error ||
    completedCalibrationsRes.error ||
    activeDraftRes.error ||
    approvalsRes.error ||
    mealsRes.error ||
    planRes.error ||
    cyclesRes.error ||
    reportsRes.error ||
    legacyRes.error
  if (firstError) return { error: firstError.message }

  const profileRow = (profileRes.data as ProfileRow | null) ?? null
  const activePlanVersion = planRes.data?.version ? Number(planRes.data.version) : undefined
  const settings = rowToSettings(
    profileRow,
    (stationsRes.data as StationRow[] | null) ?? [],
    activePlanVersion,
  )
  const data = empty()
  if (settings) {
    const cycles: TrainingCycle[] = (cyclesRes.data ?? []).map((c) => ({
      id: String(c.id),
      cycleNumber: Number(c.cycle_number),
      status: c.status as TrainingCycle["status"],
      startDate: String(c.start_date),
      endDate: String(c.end_date),
      ...(c.plan_version ? { planVersion: Number(c.plan_version) } : {}),
      source: c.source as "deepseek" | "algorithm",
      ...(c.model_used ? { modelUsed: String(c.model_used) } : {}),
      goals: (c.goals ?? {}) as CycleGoal,
      planPayload: (c.plan_payload ?? {}) as AiMonthlyPlanPayload,
      coachSummary: String(c.coach_summary ?? ""),
      promptTokens: Number(c.prompt_tokens ?? 0),
      completionTokens: Number(c.completion_tokens ?? 0),
      cachedTokens: Number(c.cached_tokens ?? 0),
      estimatedCostUsd: Number(c.estimated_cost_usd ?? 0),
      ...(c.created_at ? { createdAt: String(c.created_at) } : {}),
    }))
    const cycleNumById = new Map(cycles.map((c) => [c.id, c.cycleNumber]))
    const reports: CycleReport[] = (reportsRes.data ?? []).map((r) => ({
      id: String(r.id),
      cycleId: String(r.cycle_id),
      cycleNumber: cycleNumById.get(String(r.cycle_id)) ?? 1,
      reportDate: String(r.report_date),
      factualMetrics: (r.factual_metrics ?? {}) as CycleFactualMetrics,
      aiAnalysis: (r.ai_analysis ?? {}) as CycleAiAnalysis,
      source: r.source as "deepseek" | "algorithm",
      ...(r.model_used ? { modelUsed: String(r.model_used) } : {}),
      promptTokens: Number(r.prompt_tokens ?? 0),
      completionTokens: Number(r.completion_tokens ?? 0),
      cachedTokens: Number(r.cached_tokens ?? 0),
      estimatedCostUsd: Number(r.estimated_cost_usd ?? 0),
    }))
    const activeCycle = cycles.find((c) => c.status === "active") ?? cycles[0]
    if (activeCycle) settings.activeCycle = activeCycle
    if (cycles.length) settings.cycleHistory = cycles
    if (reports.length) settings.cycleReports = reports
    data.settings = settings
  }

  for (const r of (measurementsRes.data as MeasurementRow[] | null) ?? []) {
    data.measurements.push(rowToMeasurement(r))
  }
  data.measurements.sort((a, b) => b.date.localeCompare(a.date))

  const historyMap = new Map<string, Workout>()
  for (const row of completedWorkoutsRes.data ?? []) {
    const parsed = workoutSchema.safeParse(row.raw_payload)
    if (parsed.success) historyMap.set(parsed.data.id, parsed.data as Workout)
  }
  for (const row of completedCalibrationsRes.data ?? []) {
    const parsed = workoutSchema.safeParse(row.workout_payload)
    if (parsed.success && !historyMap.has(parsed.data.id)) {
      historyMap.set(parsed.data.id, parsed.data as Workout)
    }
  }

  for (const a of approvalsRes.data ?? []) {
    data.approvals.push({
      workout: a.workout_id,
      exercise: a.exercise_id,
      kg: Number(a.approved_kg),
      ...(a.reference_workout_id ? { reference: a.reference_workout_id } : {}),
      ...(a.station_id ? { stationId: a.station_id } : {}),
      ...(a.load_mode ? { loadMode: a.load_mode } : {}),
    })
  }

  const meals: MealRecord[] = []
  for (const m of mealsRes.data ?? []) {
    meals.push(m.payload as MealRecord)
  }
  if (meals.length) data.meals = meals

  // Backward-compatibility merge from legacy athlete_records if any records exist only there
  for (const r of legacyRes.data ?? []) {
    const key = r.key as string
    const payload = r.payload as Record<string, unknown>
    if (key === "settings" && !data.settings && validRecord(key, payload)) {
      data.settings = payload as unknown as Settings
    } else if (key.startsWith("workout:") && validRecord(key, payload)) {
      const w = payload as unknown as Workout
      if (!historyMap.has(w.id)) historyMap.set(w.id, w)
    } else if (key.startsWith("measurement:") && validRecord(key, payload)) {
      const m = payload as unknown as Measurement
      if (!data.measurements.some((x) => x.date === m.date)) {
        data.measurements = mergeMeasurement(data.measurements, m)
      }
    } else if (key.startsWith("approval:") && validRecord(key, payload)) {
      const a = payload as unknown as Approval
      if (!data.approvals.some((x) => approvalRecordKey(x) === key)) {
        data.approvals.push(a)
      }
    } else if (key.startsWith("meal:") && validRecord(key, payload)) {
      const meal = payload as unknown as MealRecord
      if (!(data.meals ?? []).some((x) => x.id === meal.id)) {
        ;(data.meals ??= []).push(meal)
      }
    }
  }

  data.history = Array.from(historyMap.values()).sort((a, b) => b.started - a.started)

  let draft: Workout | undefined
  if (activeDraftRes.data?.raw_payload) {
    const parsedDraft = workoutSchema.safeParse(activeDraftRes.data.raw_payload)
    if (parsedDraft.success) draft = parsedDraft.data as Workout
  }

  const templates: Template[] = ((templatesRes.data as TemplateRow[] | null) ?? []).map((t) => ({
    key: t.template_key,
    title: t.title,
    items: t.items,
    ...(t.for_date ? { date: t.for_date } : {}),
  }))

  return {
    ok: true as const,
    syncedAt: new Date().toISOString(),
    activePlanVersion,
    data,
    draft: draft ?? null,
    setupDraft: profileRow?.onboarding_draft ?? null,
    preferences: {
      units: profileRow?.units ?? "kg",
      tiles: (profileRow?.summary_tiles ?? ["rings", "volume", "time", "history"]) as Tile[],
      templates,
      tourSeen: Boolean(profileRow?.tour_seen || profileRow?.onboarding_completed),
      timezone: profileRow?.timezone ?? "UTC",
    },
  }
}

export async function syncUserBackend(api: SupabaseClient, userId: string, body: V2SyncInput) {
  let avoidMuscles: string[] = body.settings?.profile.avoid ?? []
  if (!body.settings) {
    const { data: existingProfile } = await api
      .from("user_profiles")
      .select("avoid_muscles")
      .eq("user_id", userId)
      .maybeSingle()
    avoidMuscles = (existingProfile?.avoid_muscles as string[] | null) ?? []
  }

  // 1. Profile, settings, setupDraft, and preferences (never upsert on read-only hydration)
  if (body.settings || body.preferences || body.setupDraft !== undefined) {
    const profileRow = buildProfileRow(
      userId,
      body.settings,
      body.preferences,
      body.setupDraft,
      body.timezone,
    )
    const { error: pErr } = await api
      .from("user_profiles")
      .upsert(profileRow, { onConflict: "user_id" })
    if (pErr) return { ok: false as const, status: 502, error: pErr.message }

    if (body.settings) {
      const { error: arErr } = await api
        .from("athlete_records")
        .upsert({ owner: userId, key: "settings", payload: body.settings }, { onConflict: "owner,key" })
      if (arErr) return { ok: false as const, status: 502, error: arErr.message }
    }
  }

  // 2. Gym stations
  if (body.settings?.stations) {
    const stationRows = body.settings.stations.map((s) => ({
      user_id: userId,
      id: s.id,
      exercise_id: s.exercise,
      label: s.label,
      load_mode: s.loadMode ?? null,
      kg_step: s.kgStep ?? null,
    }))
    if (stationRows.length) {
      const { error: stErr } = await api
        .from("user_stations")
        .upsert(stationRows, { onConflict: "user_id,id" })
      if (stErr) return { ok: false as const, status: 502, error: stErr.message }
    }
  }

  // 3. Custom & plan templates (replace owner's templates when explicitly sent)
  if (body.preferences?.templates) {
    const { error: delTplErr } = await api
      .from("workout_templates")
      .delete()
      .eq("user_id", userId)
    if (delTplErr) return { ok: false as const, status: 502, error: delTplErr.message }
    if (body.preferences.templates.length) {
      const tplRows = body.preferences.templates.map((t) => ({
        user_id: userId,
        template_key: t.key,
        template_slot: t.date ? "date:" + t.date : "base",
        title: t.title,
        for_date: t.date ?? null,
        items: t.items,
      }))
      const { error: insTplErr } = await api
        .from("workout_templates")
        .upsert(tplRows, { onConflict: "user_id,template_key,template_slot" })
      if (insTplErr) return { ok: false as const, status: 502, error: insTplErr.message }
    }
  }

  // 4. Body measurements (merge sparse patches per day; trigger appends measurement_revisions)
  if (body.measurements?.length) {
    const dates = [...new Set(body.measurements.map((m) => m.date))]
    const { data: existingMeas, error: emErr } = await api
      .from("body_measurements")
      .select("measured_date,weight_kg,body_fat_pct,waist_cm,chest_cm,hip_cm,arm_cm")
      .eq("user_id", userId)
      .in("measured_date", dates)
    if (emErr) return { ok: false as const, status: 502, error: emErr.message }

    const existingMap = new Map<string, Measurement>(
      ((existingMeas as MeasurementRow[] | null) ?? []).map((r) => [r.measured_date, rowToMeasurement(r)]),
    )
    for (const patch of body.measurements) {
      const prev = existingMap.get(patch.date)
      const merged: Measurement = {
        ...prev,
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
        date: patch.date,
      }
      existingMap.set(patch.date, merged)
    }

    const upsertRows = Array.from(existingMap.values()).map((m) => ({
      user_id: userId,
      measured_date: m.date,
      weight_kg: m.weight ?? null,
      body_fat_pct: m.bodyFat ?? null,
      waist_cm: m.waist ?? null,
      chest_cm: m.chest ?? null,
      hip_cm: m.hip ?? null,
      arm_cm: m.arm ?? null,
      source: "manual",
    }))
    const { error: mErr } = await api
      .from("body_measurements")
      .upsert(upsertRows, { onConflict: "user_id,measured_date" })
    if (mErr) return { ok: false as const, status: 502, error: mErr.message }

    const { error: arMeasErr } = await api.from("athlete_records").upsert(
      Array.from(existingMap.values()).map((m) => ({
        owner: userId,
        key: "measurement:" + m.date,
        payload: m,
      })),
      { onConflict: "owner,key" },
    )
    if (arMeasErr) return { ok: false as const, status: 502, error: arMeasErr.message }
  }

  // 5. Versioned monthly plan snapshot
  if (body.planSnapshot) {
    const planRes = await upsertPlanSnapshot(api, userId, body.planSnapshot)
    if (planRes.error) return { ok: false as const, status: 502, error: planRes.error }
  }

  // 6. Completed workouts
  if (body.workouts?.length) {
    for (const w of body.workouts) {
      const res = await upsertWorkoutNormalized(api, userId, w, avoidMuscles, false)
      if (res.error) return { ok: false as const, status: res.status ?? 502, error: res.error }
    }
  }

  // 7. Active / paused draft (workout or calibration Part 1 / Part 2) or explicit discard
  if (body.draft !== undefined) {
    if (body.draft === null) {
      const { error: cancelW } = await api
        .from("workouts")
        .update({ status: "cancelled" })
        .eq("user_id", userId)
        .in("status", ["in_progress", "paused"])
      if (cancelW) return { ok: false as const, status: 502, error: cancelW.message }
      const { error: cancelC } = await api
        .from("calibrations")
        .update({ status: "abandoned" })
        .eq("user_id", userId)
        .in("status", ["in_progress", "paused"])
      if (cancelC) return { ok: false as const, status: 502, error: cancelC.message }
    } else {
      // Mark any other stale draft as cancelled if a different workout ID is now active
      const { error: cancelOld } = await api
        .from("workouts")
        .update({ status: "cancelled" })
        .eq("user_id", userId)
        .neq("id", body.draft.id)
        .in("status", ["in_progress", "paused"])
      if (cancelOld) return { ok: false as const, status: 502, error: cancelOld.message }

      const draftRes = await upsertWorkoutNormalized(api, userId, body.draft, avoidMuscles, true)
      if (draftRes.error)
        return { ok: false as const, status: draftRes.status ?? 502, error: draftRes.error }
    }
  }

  // 8. Progression approvals
  if (body.approvals?.length) {
    const appRows = body.approvals.map((a) => ({
      user_id: userId,
      approval_key: approvalRecordKey(a),
      workout_id: a.workout,
      reference_workout_id: a.reference ?? null,
      exercise_id: a.exercise,
      station_id: a.stationId ?? null,
      load_mode: a.loadMode ?? null,
      approved_kg: a.kg,
    }))
    const { error: aErr } = await api
      .from("progression_approvals")
      .upsert(appRows, { onConflict: "user_id,approval_key" })
    if (aErr) return { ok: false as const, status: 502, error: aErr.message }

    const { error: arAppErr } = await api.from("athlete_records").upsert(
      body.approvals.map((a) => ({
        owner: userId,
        key: approvalRecordKey(a),
        payload: a,
      })),
      { onConflict: "owner,key" },
    )
    if (arAppErr) return { ok: false as const, status: 502, error: arAppErr.message }
  }

  // 9. Meals
  if (body.meals?.length) {
    const mealRows = body.meals.map((m) => ({
      id: m.id,
      user_id: userId,
      meal_date: "deleted" in m ? null : m.date,
      deleted: "deleted" in m ? true : false,
      created_ms: m.created,
      updated_ms: m.updated,
      payload: m,
    }))
    const { error: mlErr } = await api.from("meals").upsert(mealRows, { onConflict: "id" })
    if (mlErr) return { ok: false as const, status: 502, error: mlErr.message }

    const { error: arMlErr } = await api.from("athlete_records").upsert(
      body.meals.map((m) => ({
        owner: userId,
        key: "meal:" + m.id,
        payload: m,
      })),
      { onConflict: "owner,key" },
    )
    if (arMlErr) return { ok: false as const, status: 502, error: arMlErr.message }
  }

  // 10. Hydrate authoritative state from DB
  const hydrated = await hydrateUserState(api, userId)
  if ("error" in hydrated) return { ok: false as const, status: 502, error: hydrated.error }

  const tz = body.timezone ?? hydrated.preferences.timezone ?? "UTC"
  const today = body.today ?? isoInTimezone(new Date(), tz)
  await refreshClubMetricsIfVisible(api, userId, hydrated.data, today, tz)

  return hydrated
}
