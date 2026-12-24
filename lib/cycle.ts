import { z } from "zod"
import { bodyweight, catalog, exercise, goals as goalLabels, muscles } from "./catalog"
import {
  add,
  type AiMonthlyPlanPayload,
  type AiPlanDay,
  type AiPlanExercise,
  type ComparableExerciseDelta,
  type CycleAiAnalysis,
  type CycleFactualMetrics,
  type CycleGoal,
  type Data,
  type Profile,
  type TrainingCycle,
} from "./model"
import {
  allowed,
  caution,
  effectiveScheduled,
  estimateWorkoutMinutes,
  formatChoice,
  generate,
  isPaused,
  target,
} from "./program"
import { effectiveLoadMode, movementKey, numberOf, total, working } from "./training"

const ROUND_STEP_DEFAULT = 2.5

function roundToStep(value: number, step = ROUND_STEP_DEFAULT): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.max(0, Number((Math.round(value / step) * step).toFixed(2)))
}

/**
 * Epley e1RM estimate strictly for comparable working sets of 1..12 reps.
 * Returns null outside that range so high-rep endurance sets are never distorted.
 */
export function estimateE1rm(kg: number, reps: number): number | null {
  if (!Number.isFinite(kg) || kg <= 0 || !Number.isInteger(reps) || reps < 1 || reps > 12) {
    return null
  }
  if (reps === 1) return Number(kg.toFixed(2))
  return Number((kg * (1 + reps / 30)).toFixed(2))
}

export function buildRealisticMonthlyGoals(profile: Profile, data: Data): CycleGoal {
  const plannedTotalSessions = Math.max(4, profile.days.length * 4)
  const attendanceTargetSessions = Math.max(
    1,
    Math.min(plannedTotalSessions, Math.round(plannedTotalSessions * 0.85)),
  )
  const isMinorOrBeginner = caution(profile)
  const goalName = goalLabels[profile.goal] ?? "Системные тренировки"

  let strengthGuidance: string
  if (profile.age > 0 && profile.age < 18) {
    strengthGuidance =
      "Ориентир: закрепление стабильной техники и +1–2 повторения с тем же рабочим весом при сохранении запаса 3+ повт. Без форсирования весов."
  } else if (isMinorOrBeginner) {
    strengthGuidance =
      "Ориентир: спокойная адаптация к объёму и +1–2 чистых повторения в базовых упражнениях без работы до отказа."
  } else if (profile.goal === 1) {
    strengthGuidance =
      "Ориентир: +1–2 повторения в целевом диапазоне или до +2,5–5% к рабочему весу в ключевых движениях только при подтверждённой стабильной технике."
  } else if (profile.goal === 5) {
    strengthGuidance =
      "Ориентир: сохранение рабочих весов и стабильный тренировочный объём при комфортном восстановлении."
  } else {
    strengthGuidance =
      "Ориентир: постепенный рост на 1–2 повторения или минимальный шаг оборудования (+1,25–2,5 кг) после выполнения верхней границы диапазона."
  }

  const focusNames = profile.focus
    .filter((m) => !profile.avoid.includes(m))
    .slice(0, 3)
    .map((m) => muscles[m].toLowerCase())

  const focusGuidance = focusNames.length
    ? `Цель «${goalName}» с акцентом на: ${focusNames.join(", ")}.`
    : `Цель «${goalName}» со сбалансированной нагрузкой по всем доступным группам мышц.`

  const hasCalibration = data.history.some((w) => w.calibration)
  const disclaimer = hasCalibration
    ? "Цели месяца — ориентир на основе вашей калибровки, а не обязательное требование или гарантия результата."
    : "Цели месяца — предварительный ориентир. Завершите калибровку для точной настройки весов."

  return {
    attendanceTargetSessions,
    plannedTotalSessions,
    strengthGuidance,
    focusGuidance,
    disclaimer,
  }
}

export function computeCycleFactualMetrics(
  data: Data,
  cycleNumber: number,
  startDate: string,
  endDate: string,
  today: string,
): CycleFactualMetrics {
  const s = data.settings
  const effectiveEnd = endDate < today ? endDate : today
  const plannedDates = s
    ? effectiveScheduled(s, startDate, effectiveEnd).filter((d) => !isPaused(s, d))
    : []

  const cycleWorkouts = data.history
    .filter((w) => w.date >= startDate && w.date <= effectiveEnd)
    .sort((a, b) => a.started - b.started)

  const plannedDoneSet = new Set(
    cycleWorkouts
      .filter((w) => !w.calibration && !w.repeat && w.planned)
      .map((w) => w.planned as string),
  )
  const completedPlannedSessions = plannedDates.filter((d) => plannedDoneSet.has(d)).length
  const plannedSessions = plannedDates.length
  const adherencePct =
    plannedSessions > 0 ? Math.round((completedPlannedSessions / plannedSessions) * 100) : 0

  let totalVolumeKg = 0
  let totalWorkingSets = 0
  let totalWorkingReps = 0
  let skippedExercisesCount = 0
  const painExercises = new Set<string>()
  let painCount = 0

  // Compare earliest vs latest strictly compatible (exerciseId, stationId, loadMode) records
  // Include initial calibrations up to 14 days prior to cycle start so cycle 1 has clean baseline
  const baselineFrom = add(startDate, -14)
  const baselineAndCycle = data.history
    .filter((w) => w.date >= baselineFrom && w.date <= effectiveEnd)
    .sort((a, b) => a.started - b.started)

  type Obs = { date: string; kg: number; reps: number; e1rm: number | null }
  const series = new Map<
    string,
    { exerciseId: string; stationId: string; loadMode: string; points: Obs[] }
  >()

  for (const w of cycleWorkouts) {
    const t = total(w)
    totalVolumeKg += t.volume
    totalWorkingSets += t.sets
    totalWorkingReps += t.reps
    skippedExercisesCount += w.skippedExercises?.length ?? 0
    for (const m of w.items) {
      if (m.pain) {
        painCount += 1
        painExercises.add(exercise(m.id).name)
      }
    }
  }

  for (const w of baselineAndCycle) {
    for (const m of w.items) {
      if (m.pain) continue
      const lm = effectiveLoadMode(m)
      if (lm === "unknown") continue
      const done = m.sets.filter(working)
      if (!done.length) continue
      const best = done.reduce((a, b) => {
        const aKg = numberOf(a.kg)
        const bKg = numberOf(b.kg)
        if (bKg !== aKg) return bKg > aKg ? b : a
        return Number(b.reps) > Number(a.reps) ? b : a
      })
      const kg = numberOf(best.kg)
      const reps = Number(best.reps)
      if (!Number.isFinite(kg) || !Number.isFinite(reps) || reps <= 0) continue

      const key = movementKey(m)
      const entry = series.get(key) ?? {
        exerciseId: m.id,
        stationId: m.stationId || "general",
        loadMode: lm,
        points: [],
      }
      entry.points.push({ date: w.date, kg, reps, e1rm: estimateE1rm(kg, reps) })
      series.set(key, entry)
    }
  }

  const comparableExercises: ComparableExerciseDelta[] = []
  for (const entry of series.values()) {
    if (entry.points.length < 2) continue
    const first = entry.points[0]
    const last = entry.points[entry.points.length - 1]
    // Must span distinct dates or distinct sessions with at least 2 observations
    if (first.date === last.date && entry.points.length === 2) continue
    const deltaKg = Number((last.kg - first.kg).toFixed(2))
    const deltaReps = last.reps - first.reps
    const deltaPct =
      first.e1rm && last.e1rm && first.e1rm > 0
        ? Number((((last.e1rm - first.e1rm) / first.e1rm) * 100).toFixed(1))
        : first.kg > 0
          ? Number((((last.kg - first.kg) / first.kg) * 100).toFixed(1))
          : null

    comparableExercises.push({
      exerciseId: entry.exerciseId,
      exerciseName: exercise(entry.exerciseId).name,
      stationId: entry.stationId,
      loadMode: entry.loadMode,
      startDate: first.date,
      endDate: last.date,
      startKg: first.kg,
      startReps: first.reps,
      startE1rm: first.e1rm,
      endKg: last.kg,
      endReps: last.reps,
      endE1rm: last.e1rm,
      deltaKg,
      deltaReps,
      deltaPct,
    })
  }
  comparableExercises.sort((a, b) => Math.abs(b.deltaKg) - Math.abs(a.deltaKg))

  const weightPoints = data.measurements
    .filter((m) => m.weight !== undefined && m.date >= baselineFrom && m.date <= effectiveEnd)
    .sort((a, b) => a.date.localeCompare(b.date))
  const bodyWeight =
    weightPoints.length >= 2
      ? {
          startKg: weightPoints[0].weight!,
          endKg: weightPoints[weightPoints.length - 1].weight!,
          deltaKg: Number(
            (weightPoints[weightPoints.length - 1].weight! - weightPoints[0].weight!).toFixed(2),
          ),
          count: weightPoints.length,
        }
      : null

  const repeatCalibrationDone = data.history.some(
    (w) => w.repeat && w.date >= add(endDate, -10) && w.date <= add(endDate, 14),
  )

  const insufficientData: string[] = []
  if (cycleWorkouts.length < 3) {
    insufficientData.push(
      `За цикл зафиксировано ${cycleWorkouts.length} тренировок — этого недостаточно для уверенных выводов о силовой динамике.`,
    )
  }
  if (comparableExercises.length === 0) {
    insufficientData.push(
      "Нет сопоставимых упражнений на одной станции и с одинаковым способом учёта веса для прямого сравнения.",
    )
  }
  if (!bodyWeight) {
    insufficientData.push(
      "Менее 2 замеров массы тела за цикл — динамика веса тела не рассчитывалась.",
    )
  }
  if (!repeatCalibrationDone) {
    insufficientData.push(
      "Повторная калибровка в конце цикла ещё не выполнена — сравнение основано на рабочих записях из журнала.",
    )
  }

  return {
    cycleNumber,
    startDate,
    endDate,
    plannedSessions,
    completedPlannedSessions,
    totalWorkouts: cycleWorkouts.length,
    adherencePct,
    totalVolumeKg: Number(totalVolumeKg.toFixed(1)),
    totalWorkingSets,
    totalWorkingReps,
    comparableExercises: comparableExercises.slice(0, 12),
    bodyWeight,
    painEvents: { count: painCount, exercises: Array.from(painExercises) },
    skippedExercisesCount,
    repeatCalibrationDone,
    insufficientData,
  }
}

export type AnonymizedCoachPayload = {
  action: "generate_initial_plan" | "analyze_and_next_cycle"
  cycleNumber: number
  startDate: string
  endDate: string
  scheduledDates: { weekNumber: number; date: string; weekdayIndex: number }[]
  athlete: {
    ageBracket: "minor_under_18" | "adult_18_39" | "adult_40_59" | "senior_60_plus"
    isMinor: boolean
    cautiousMode: boolean
    experienceLevel: number
    goalCode: number
    goalLabel: string
    sex?: "female" | "male"
    heightCmBucket?: number
    weightKgRounded?: number
  }
  schedule: {
    daysPerWeek: number
    weekdays: number[]
    sessionMinutes: number
    splitStyle: string
    customSplit: Record<string, string[]>
    variety: string
  }
  constraints: {
    avoidMuscles: string[]
    focusMuscles: string[]
    hasLimitationsNote: boolean
    blockedExerciseIds: string[]
    availableGearIndices: number[]
    preferredExerciseIds: string[]
  }
  allowedCatalog: { id: string; main: string; bodyweight: boolean; level: number }[]
  calibrationBaselines: {
    exerciseId: string
    mainMuscle: string
    loadMode: string
    workingSets: number
    avgKg: number
    avgReps: number
    avgRir: number | null
    effort: string
  }[]
  previousCycleMetrics?: Omit<CycleFactualMetrics, "comparableExercises"> & {
    comparableExercises: Omit<ComparableExerciseDelta, "stationId">[]
  }
  previousCycleGoals?: CycleGoal
}

/**
 * Builds a strictly anonymized payload for DeepSeek:
 * NEVER includes display name, email, user_id, friends, station labels, or raw limitation notes.
 */
export function buildAnonymizedCoachPayload(params: {
  action: "generate_initial_plan" | "analyze_and_next_cycle"
  profile: Profile
  data: Data
  cycleNumber: number
  startDate: string
  previousCycleMetrics?: CycleFactualMetrics
  previousCycleGoals?: CycleGoal
}): AnonymizedCoachPayload {
  const { action, profile, data, cycleNumber, startDate, previousCycleMetrics, previousCycleGoals } =
    params
  const endDate = add(startDate, 27)
  const { pool, style } = formatChoice(profile, data)
  const dates: { weekNumber: number; date: string; weekdayIndex: number }[] = []
  for (let offset = 0; offset < 28; offset++) {
    const d = add(startDate, offset)
    const wd = (new Date(d + "T12:00:00").getDay() + 6) % 7
    if (profile.days.includes(wd)) {
      dates.push({
        weekNumber: Math.floor(offset / 7) + 1,
        date: d,
        weekdayIndex: wd,
      })
    }
  }

  const ageBracket: AnonymizedCoachPayload["athlete"]["ageBracket"] =
    profile.age < 18
      ? "minor_under_18"
      : profile.age < 40
        ? "adult_18_39"
        : profile.age < 60
          ? "adult_40_59"
          : "senior_60_plus"

  // Collect latest working baseline per exercise from calibrations and recent history (no PII)
  const baselineMap = new Map<
    string,
    {
      exerciseId: string
      mainMuscle: string
      loadMode: string
      workingSets: number
      avgKg: number
      avgReps: number
      avgRir: number | null
      effort: string
    }
  >()
  const sortedWorkouts = [...data.history].sort((a, b) => b.started - a.started)
  for (const w of sortedWorkouts) {
    for (const m of w.items) {
      if (m.pain || baselineMap.has(m.id)) continue
      const ex = catalog.find((c) => c.id === m.id)
      if (!ex || !pool.some((p) => p.id === m.id)) continue
      const done = m.sets.filter(working)
      if (!done.length) continue
      const avgKg =
        done.reduce((sum, s) => sum + (Number.isFinite(numberOf(s.kg)) ? numberOf(s.kg) : 0), 0) /
        done.length
      const avgReps =
        done.reduce((sum, s) => sum + (Number.isFinite(Number(s.reps)) ? Number(s.reps) : 0), 0) /
        done.length
      const rirs = done
        .filter((s) => s.rir !== "")
        .map((s) => Number(s.rir))
        .filter((n) => Number.isFinite(n))
      const avgRir = rirs.length ? Number((rirs.reduce((a, b) => a + b, 0) / rirs.length).toFixed(1)) : null
      const effort = done.find((s) => s.effort)?.effort ?? ""
      baselineMap.set(m.id, {
        exerciseId: m.id,
        mainMuscle: ex.main,
        loadMode: effectiveLoadMode(m),
        workingSets: done.length,
        avgKg: Number(avgKg.toFixed(2)),
        avgReps: Math.round(avgReps),
        avgRir,
        effort,
      })
    }
  }

  // Filter customSplit to valid non-avoided muscle keys only
  const cleanCustomSplit: Record<string, string[]> = {}
  if (profile.customSplit) {
    for (const [k, list] of Object.entries(profile.customSplit)) {
      if (/^[0-6]$/.test(k) && Array.isArray(list)) {
        const clean = list.filter((m) => m in muscles && !profile.avoid.includes(m as keyof typeof muscles))
        if (clean.length) cleanCustomSplit[k] = clean
      }
    }
  }

  const anonymizedMetrics = previousCycleMetrics
    ? {
        ...previousCycleMetrics,
        comparableExercises: previousCycleMetrics.comparableExercises.map((row) => ({
          exerciseId: row.exerciseId,
          exerciseName: row.exerciseName,
          loadMode: row.loadMode,
          startDate: row.startDate,
          endDate: row.endDate,
          startKg: row.startKg,
          startReps: row.startReps,
          startE1rm: row.startE1rm,
          endKg: row.endKg,
          endReps: row.endReps,
          endE1rm: row.endE1rm,
          deltaKg: row.deltaKg,
          deltaReps: row.deltaReps,
          deltaPct: row.deltaPct,
        })),
      }
    : undefined

  return {
    action,
    cycleNumber,
    startDate,
    endDate,
    scheduledDates: dates,
    athlete: {
      ageBracket,
      isMinor: profile.age > 0 && profile.age < 18,
      cautiousMode: caution(profile),
      experienceLevel: profile.level,
      goalCode: profile.goal,
      goalLabel: goalLabels[profile.goal] ?? "Общая физическая подготовка",
      ...(profile.sex ? { sex: profile.sex } : {}),
      ...(profile.height >= 80 ? { heightCmBucket: Math.round(profile.height / 5) * 5 } : {}),
      ...(profile.weight >= 20 ? { weightKgRounded: Math.round(profile.weight) } : {}),
    },
    schedule: {
      daysPerWeek: profile.days.length,
      weekdays: [...profile.days],
      sessionMinutes: profile.minutes,
      splitStyle: Object.keys(cleanCustomSplit).length > 0 && profile.style === "groups" ? "custom" : style,
      customSplit: cleanCustomSplit,
      variety: profile.variety ?? "balanced",
    },
    constraints: {
      avoidMuscles: [...profile.avoid],
      focusMuscles: profile.focus.filter((m) => !profile.avoid.includes(m)),
      hasLimitationsNote: Boolean(profile.limitations.trim()),
      blockedExerciseIds: [...(data.settings?.blocked ?? [])],
      availableGearIndices: [...profile.gear],
      preferredExerciseIds: (profile.selectedExercises ?? []).filter((id) =>
        pool.some((e) => e.id === id),
      ),
    },
    allowedCatalog: pool.map((e) => ({
      id: e.id,
      main: e.main,
      bodyweight: bodyweight(e.id),
      level: e.level,
    })),
    calibrationBaselines: Array.from(baselineMap.values()),
    ...(anonymizedMetrics ? { previousCycleMetrics: anonymizedMetrics } : {}),
    ...(previousCycleGoals ? { previousCycleGoals } : {}),
  }
}

// Strict Zod schemas for DeepSeek structured JSON responses
const aiExerciseSchema = z.object({
  id: z.string().min(1).max(60),
  sets: z.number().int().min(1).max(6),
  repsLow: z.number().int().min(4).max(25),
  repsHigh: z.number().int().min(4).max(30),
  kg: z.number().min(0).max(500).nullable().optional(),
  rest: z.number().int().min(45).max(300),
  rir: z.number().int().min(1).max(5),
  note: z.string().max(180).optional(),
})

const aiDaySchema = z.object({
  weekNumber: z.number().int().min(1).max(4),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().trim().min(1).max(80),
  reason: z.string().max(260).optional(),
  isDeload: z.boolean().optional(),
  exercises: z.array(aiExerciseSchema).min(1).max(10),
})

export const aiPlanResponseSchema = z.object({
  summary: z.string().trim().min(8).max(1200),
  progressionRule: z.string().trim().min(5).max(400),
  goals: z
    .object({
      strengthGuidance: z.string().trim().min(5).max(400),
      focusGuidance: z.string().trim().min(5).max(400),
    })
    .optional(),
  days: z.array(aiDaySchema).min(4).max(32),
})

export const aiAnalysisResponseSchema = z.object({
  summary: z.string().trim().min(10).max(1200),
  observations: z.array(z.string().trim().min(3).max(280)).min(1).max(6),
  possibleCauses: z.array(z.string().trim().min(3).max(280)).max(5),
  recommendations: z.array(z.string().trim().min(3).max(280)).min(1).max(6),
  nextCycleFocus: z.string().trim().min(5).max(400),
  safetyNotes: z.array(z.string().trim().min(3).max(240)).max(4).optional(),
})

export const aiCombinedCycleResponseSchema = z.object({
  analysis: aiAnalysisResponseSchema,
  nextPlan: aiPlanResponseSchema,
})

// Guardrail patterns that must NEVER appear in AI coaching text
const UNSAFE_OR_BLAMING_PATTERNS: RegExp[] = [
  /тренир\w*\s+через\s+боль/i,
  /игнориру\w*\s+боль/i,
  /терп\w*\s+боль/i,
  /голод\w*\s+диет/i,
  /экстремальн\w*\s+дефицит/i,
  /вы\s+(?:ленились|поленили|мало\s+старались|недостаточно\s+старались)/i,
  /гарантиру\w*\s+(?:рост|прибавк|\+\d+%)/i,
  /\+(?:2[5-9]|[3-9]\d|100)\s*%/i,
]

export function containsUnsafeCoachText(text: string): boolean {
  return UNSAFE_OR_BLAMING_PATTERNS.some((re) => re.test(text))
}

function sanitizeTextList(items: string[], fallback: string): string[] {
  const safe = items.filter((t) => !containsUnsafeCoachText(t)).map((t) => t.trim()).filter(Boolean)
  return safe.length > 0 ? safe : [fallback]
}

/**
 * Strictly validates DeepSeek plan output against catalog, user exclusions, blocked exercises,
 * minor/beginner safety rules, and realistic weight progression caps (never auto-spikes).
 */
export function validateAndSanitizeAiPlan(params: {
  raw: unknown
  profile: Profile
  data: Data
  cycleNumber: number
  startDate: string
  scheduledDates: { weekNumber: number; date: string }[]
}): { ok: true; plan: AiMonthlyPlanPayload; goals: CycleGoal } | { ok: false; reason: string } {
  const { raw, profile, data, cycleNumber, startDate, scheduledDates } = params
  const parsed = aiPlanResponseSchema.safeParse(raw)
  if (!parsed.success) {
    return { ok: false, reason: "schema_mismatch" }
  }

  const v = parsed.data
  if (containsUnsafeCoachText(v.summary) || containsUnsafeCoachText(v.progressionRule)) {
    return { ok: false, reason: "unsafe_coaching_language" }
  }

  const allowedPool = new Set(formatChoice(profile, data).pool.map((e) => e.id))
  const blockedSet = new Set(data.settings?.blocked ?? [])
  const isCautious = caution(profile)
  const expectedDates = new Set(scheduledDates.map((d) => d.date))

  // Build baseline kg map per exercise for progression safety cap
  const baselineKg = new Map<string, number>()
  for (const w of [...data.history].sort((a, b) => b.started - a.started)) {
    for (const m of w.items) {
      if (m.pain || baselineKg.has(m.id)) continue
      const done = m.sets.filter(working)
      if (!done.length) continue
      const maxKg = Math.max(...done.map((s) => numberOf(s.kg)).filter((n) => Number.isFinite(n)))
      if (Number.isFinite(maxKg) && maxKg >= 0) baselineKg.set(m.id, maxKg)
    }
  }

  const sanitizedDays: AiPlanDay[] = []
  const seenDates = new Set<string>()

  for (const day of v.days) {
    if (!expectedDates.has(day.date) || seenDates.has(day.date)) continue
    seenDates.add(day.date)

    const validExercises: AiPlanExercise[] = []
    for (const ex of day.exercises) {
      const cat = catalog.find((c) => c.id === ex.id)
      if (!cat) return { ok: false, reason: `unknown_exercise:${ex.id}` }
      if (!allowedPool.has(ex.id)) return { ok: false, reason: `disallowed_exercise:${ex.id}` }
      if (blockedSet.has(ex.id)) return { ok: false, reason: `blocked_exercise:${ex.id}` }
      if ([cat.main, ...cat.secondary].some((g) => profile.avoid.includes(g))) {
        return { ok: false, reason: `excluded_muscle:${ex.id}` }
      }
      if (!allowed(cat, profile)) return { ok: false, reason: `profile_restricted:${ex.id}` }

      // Enforce conservative volume/intensity guardrails
      const safeSets = isCautious ? Math.min(3, Math.max(2, ex.sets)) : Math.min(5, Math.max(2, ex.sets))
      const safeRepsLow = isCautious ? Math.max(8, Math.min(15, ex.repsLow)) : Math.max(5, Math.min(20, ex.repsLow))
      const safeRepsHigh = Math.max(safeRepsLow, Math.min(20, ex.repsHigh))
      const safeRir = isCautious ? Math.max(3, ex.rir) : Math.max(2, ex.rir)
      const safeRest = Math.max(60, Math.min(210, ex.rest))

      // Cap prescribed weight relative to known baseline (no sudden spikes!)
      let safeKg: number | undefined
      const base = baselineKg.get(ex.id)
      if (ex.kg !== undefined && ex.kg !== null && Number.isFinite(ex.kg)) {
        if (bodyweight(ex.id) && ex.kg === 0) {
          safeKg = 0
        } else if (base !== undefined && base > 0) {
          // Week 1 starts <= baseline; weeks 2-4 allow at most +5% (cautious) or +7.5% (experienced)
          const maxFactor =
            day.weekNumber === 1 || day.isDeload
              ? 1.0
              : isCautious
                ? 1.05
                : 1.075
          const minFactor = day.isDeload ? 0.7 : 0.8
          const clamped = Math.min(base * maxFactor, Math.max(base * minFactor, ex.kg))
          safeKg = roundToStep(clamped, 1.25)
        } else if (ex.kg > 0) {
          // If no calibration baseline exists for this exercise, omit speculative kg so user calibrates safely
          safeKg = undefined
        }
      } else if (base !== undefined && base > 0) {
        safeKg = day.isDeload ? roundToStep(base * 0.85, 1.25) : base
      }

      validExercises.push({
        id: ex.id,
        sets: safeSets,
        repsLow: safeRepsLow,
        repsHigh: safeRepsHigh,
        ...(safeKg !== undefined ? { kg: safeKg } : {}),
        rest: safeRest,
        rir: safeRir,
        ...(ex.note && !containsUnsafeCoachText(ex.note) ? { note: ex.note } : {}),
      })
    }

    if (!validExercises.length) return { ok: false, reason: `empty_day:${day.date}` }

    const estMin = estimateWorkoutMinutes(
      validExercises.length,
      validExercises[0].sets,
      validExercises[0].rest,
      1,
    )

    sanitizedDays.push({
      weekNumber: day.weekNumber,
      date: day.date,
      title: day.title,
      ...(day.reason && !containsUnsafeCoachText(day.reason) ? { reason: day.reason } : {}),
      ...(day.isDeload ? { isDeload: true } : {}),
      minutes: Math.min(profile.minutes + 15, estMin),
      exercises: validExercises,
    })
  }

  // Must cover at least 80% of scheduled dates across all 4 weeks
  const weeksCovered = new Set(sanitizedDays.map((d) => d.weekNumber))
  if (sanitizedDays.length < Math.ceil(scheduledDates.length * 0.8) || weeksCovered.size < 4) {
    return { ok: false, reason: "incomplete_4_week_coverage" }
  }

  sanitizedDays.sort((a, b) => a.date.localeCompare(b.date))
  const defaultGoals = buildRealisticMonthlyGoals(profile, data)
  const goals: CycleGoal = {
    ...defaultGoals,
    strengthGuidance:
      v.goals?.strengthGuidance && !containsUnsafeCoachText(v.goals.strengthGuidance)
        ? v.goals.strengthGuidance
        : defaultGoals.strengthGuidance,
    focusGuidance:
      v.goals?.focusGuidance && !containsUnsafeCoachText(v.goals.focusGuidance)
        ? v.goals.focusGuidance
        : defaultGoals.focusGuidance,
  }

  return {
    ok: true,
    plan: {
      cycleNumber,
      startDate,
      endDate: add(startDate, 27),
      summary: v.summary,
      progressionRule: v.progressionRule,
      days: sanitizedDays,
    },
    goals,
  }
}

export function validateAndSanitizeAiAnalysis(
  raw: unknown,
  metrics: CycleFactualMetrics,
): { ok: true; analysis: CycleAiAnalysis } | { ok: false; reason: string } {
  const parsed = aiAnalysisResponseSchema.safeParse(raw)
  if (!parsed.success) return { ok: false, reason: "analysis_schema_mismatch" }
  const a = parsed.data
  if (containsUnsafeCoachText(a.summary) || containsUnsafeCoachText(a.nextCycleFocus)) {
    return { ok: false, reason: "unsafe_analysis_language" }
  }
  const fallback = buildAlgorithmicCycleAnalysis(metrics)
  return {
    ok: true,
    analysis: {
      summary: a.summary,
      observations: sanitizeTextList(a.observations, fallback.observations[0]),
      possibleCauses: a.possibleCauses
        .filter((t) => !containsUnsafeCoachText(t))
        .map((t) => t.trim())
        .filter(Boolean),
      recommendations: sanitizeTextList(a.recommendations, fallback.recommendations[0]),
      nextCycleFocus: a.nextCycleFocus,
      safetyNotes: sanitizeTextList(
        a.safetyNotes ?? [],
        "Повышайте рабочий вес только при стабильной технике и достаточном запасе повторений. При боли остановите упражнение.",
      ),
    },
  }
}

/**
 * Deterministic safe fallback monthly plan (tagged source: "algorithm", never labeled as AI).
 */
export function buildAlgorithmicCyclePlan(params: {
  profile: Profile
  data: Data
  cycleNumber: number
  startDate: string
}): { cycle: TrainingCycle } {
  const { profile, data, cycleNumber, startDate } = params
  // Compute without activeCycle override so we get a fresh algorithmic 4-week schedule
  const cleanData: Data = {
    ...data,
    settings: data.settings ? { ...data.settings, activeCycle: undefined } : undefined,
  }
  const rawPlans = generate({ ...profile, start: startDate }, startDate, cleanData)
  const baselineKg = new Map<string, number>()
  for (const w of [...data.history].sort((a, b) => b.started - a.started)) {
    for (const m of w.items) {
      if (m.pain || baselineKg.has(m.id)) continue
      const done = m.sets.filter(working)
      if (!done.length) continue
      const maxKg = Math.max(...done.map((s) => numberOf(s.kg)).filter((n) => Number.isFinite(n)))
      if (Number.isFinite(maxKg) && maxKg >= 0) baselineKg.set(m.id, maxKg)
    }
  }

  const days: AiPlanDay[] = rawPlans.map((day) => {
    const dayOffset = Math.max(0, Math.round((Date.parse(day.date) - Date.parse(startDate)) / 86400000))
    const weekNumber = Math.min(4, Math.floor(dayOffset / 7) + 1)
    const isDeload = weekNumber === 4 && cycleNumber >= 2
    const t = target(profile, isDeload || !!day.target.recovery)
    return {
      weekNumber,
      date: day.date,
      title: day.title,
      ...(day.reason ? { reason: day.reason } : {}),
      ...(isDeload ? { isDeload: true } : {}),
      minutes: estimateWorkoutMinutes(day.ids.length, t.sets, t.rest, 1),
      exercises: day.ids.map((id) => {
        const base = baselineKg.get(id)
        const kg =
          base !== undefined
            ? isDeload && base > 0
              ? roundToStep(base * 0.9, 1.25)
              : base
            : undefined
        return {
          id,
          sets: t.sets,
          repsLow: t.low,
          repsHigh: t.high,
          ...(kg !== undefined ? { kg } : {}),
          rest: t.rest,
          rir: t.rir,
        }
      }),
    }
  })

  const goals = buildRealisticMonthlyGoals(profile, data)
  const summary = `Базовый 4-недельный алгоритм IRONIX (цикл ${cycleNumber}): ${days.length} тренировок, расчёт по вашей калибровке, оборудованию и ограничениям.`
  const planPayload: AiMonthlyPlanPayload = {
    cycleNumber,
    startDate,
    endDate: add(startDate, 27),
    summary,
    progressionRule:
      "Двойная прогрессия: сначала доведите повторения до верхней границы диапазона с чистой техникой и запасом RIR, затем подтвердите прибавку минимальным шагом.",
    days,
  }

  return {
    cycle: {
      id: `algo-cycle-${cycleNumber}-${startDate}`,
      cycleNumber,
      status: "active",
      startDate,
      endDate: add(startDate, 27),
      source: "algorithm",
      goals,
      planPayload,
      coachSummary: summary,
      createdAt: new Date().toISOString(),
    },
  }
}

/**
 * Deterministic neutral fallback analysis when AI is unavailable/declined (never labeled as AI).
 */
export function buildAlgorithmicCycleAnalysis(metrics: CycleFactualMetrics): CycleAiAnalysis {
  const observations: string[] = [
    `Выполнено ${metrics.completedPlannedSessions} из ${metrics.plannedSessions} плановых тренировок (${metrics.adherencePct}%), всего ${metrics.totalWorkouts} зан., объём ${metrics.totalVolumeKg.toLocaleString("ru-RU")} кг.`,
  ]
  if (metrics.comparableExercises.length > 0) {
    const top = metrics.comparableExercises[0]
    observations.push(
      `Наиболее заметное изменение в сопоставимых записях: ${top.exerciseName} (${top.startKg} кг × ${top.startReps} → ${top.endKg} кг × ${top.endReps}).`,
    )
  }
  if (metrics.bodyWeight) {
    const sign = metrics.bodyWeight.deltaKg > 0 ? "+" : ""
    observations.push(
      `Масса тела по ${metrics.bodyWeight.count} замерам: ${metrics.bodyWeight.startKg} → ${metrics.bodyWeight.endKg} кг (${sign}${metrics.bodyWeight.deltaKg} кг).`,
    )
  }
  if (metrics.insufficientData.length > 0) {
    observations.push(...metrics.insufficientData.slice(0, 2))
  }

  const possibleCauses: string[] = []
  if (metrics.adherencePct < 70 && metrics.plannedSessions > 0) {
    possibleCauses.push(
      "Посещаемость ниже 70% могла быть связана с графиком, восстановлением или загруженностью недели — стоит проверить, удобно ли текущее число дней.",
    )
  }
  if (metrics.painEvents.count > 0) {
    possibleCauses.push(
      `Отмечался дискомфорт в упражнениях: ${metrics.painEvents.exercises.join(", ")}. Эти движения исключены из автоматической прогрессии.`,
    )
  }
  if (!possibleCauses.length) {
    possibleCauses.push(
      "Динамика соответствует стабильному темпу адаптации без признаков перегрузки по доступным записям.",
    )
  }

  const recommendations: string[] = [
    metrics.repeatCalibrationDone
      ? "Повторная калибровка выполнена — стартовые веса следующего цикла опираются на обновлённые замеры."
      : "Перед стартом следующего месяца рекомендуется лёгкая восстановительная неделя и повторная калибровка в сопоставимых упражнениях.",
    "Сохраняйте плавную прогрессию: не повышайте вес резко даже при превышении ориентиров — сначала закрепляйте технику и запас повторений.",
  ]

  return {
    summary:
      metrics.totalWorkouts < 3
        ? "Данных за цикл пока немного — ниже приведён фактический отчёт и спокойный базовый план на следующий месяц."
        : `Цикл ${metrics.cycleNumber} завершён: посещаемость ${metrics.adherencePct}%, зафиксировано ${metrics.totalWorkingSets} рабочих подходов. Подготовлен расчёт на следующий месяц.`,
    observations,
    possibleCauses,
    recommendations,
    nextCycleFocus:
      metrics.adherencePct < 65
        ? "Сфокусируйтесь на устойчивом графике и комфортном объёме без попыток наверстать пропуски."
        : "Продолжайте плавную двойную прогрессию на базе фактических рабочих весов без резких скачков нагрузки.",
    safetyNotes: [
      "При любом болевом ощущении останавливайте упражнение и используйте безопасную замену.",
      "Анализ рассчитан алгоритмом IRONIX по вашим фактическим записям.",
    ],
  }
}
