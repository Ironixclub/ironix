import { exercise, type Muscle } from "./catalog"
import { add, type Data, type Measurement, type Workout } from "./model"
import { compliantDaysForClub, formatChoice, generate, isPaused, streak } from "./program"
import { defaultLoadMode, movement, numberOf, working } from "./training"

export type MuscleGroupStat = {
  muscle: Muscle
  sets: number
  reps: number
  volume: number
  sessions: number
}

export function muscleGroupStats(
  history: Workout[],
  fromDate?: string,
  toDate?: string,
): MuscleGroupStat[] {
  const map = new Map<Muscle, { sets: number; reps: number; volume: number; sessions: Set<string> }>()
  for (const w of history) {
    if (fromDate && w.date < fromDate) continue
    if (toDate && w.date > toDate) continue
    for (const m of w.items) {
      const done = m.sets.filter(working)
      if (!done.length) continue
      const muscle = exercise(m.id).main
      const cur = map.get(muscle) ?? { sets: 0, reps: 0, volume: 0, sessions: new Set<string>() }
      cur.sessions.add(w.id)
      for (const s of done) {
        const kg = numberOf(s.kg)
        const reps = Number(s.reps)
        cur.sets += 1
        cur.reps += Number.isFinite(reps) ? reps : 0
        cur.volume += (Number.isFinite(kg) ? kg : 0) * (Number.isFinite(reps) ? reps : 0)
      }
      map.set(muscle, cur)
    }
  }
  return Array.from(map.entries())
    .map(([muscle, v]) => ({
      muscle,
      sets: v.sets,
      reps: v.reps,
      volume: +v.volume.toFixed(2),
      sessions: v.sessions.size,
    }))
    .sort((a, b) => b.volume - a.volume || b.sets - a.sets)
}

export type CalibrationExerciseDelta = {
  exerciseId: string
  part1Kg: number
  part1Reps: number
  part2Kg: number
  part2Reps: number
  deltaKg: number
  deltaReps: number
}

export type CalibrationComparison = {
  part1?: { id: string; date: string; exercises: number; sets: number; volume: number }
  part2?: { id: string; date: string; exercises: number; sets: number; volume: number }
  common: CalibrationExerciseDelta[]
}

function summarizeCalibration(w: Workout) {
  const doneSets = w.items.flatMap((m) => m.sets.filter(working))
  return {
    id: w.id,
    date: w.date,
    exercises: w.items.filter((m) => m.sets.some(working)).length,
    sets: doneSets.length,
    volume: +doneSets.reduce((sum, s) => sum + numberOf(s.kg) * Number(s.reps), 0).toFixed(2),
  }
}

export function calibrationComparison(history: Workout[]): CalibrationComparison {
  const part1 = history
    .filter((w) => w.calibration && !w.repeat)
    .sort((a, b) => a.started - b.started)
    .at(-1)
  const part2 = history
    .filter((w) => (w.calibration && w.repeat) || w.calibrationPart === 2)
    .sort((a, b) => b.started - a.started)[0]

  const common: CalibrationExerciseDelta[] = []
  if (part1 && part2) {
    const p1Map = new Map<string, { kg: number; reps: number }>()
    for (const m of part1.items) {
      const done = m.sets.filter(working)
      if (!done.length) continue
      const best = done.reduce((a, b) => (numberOf(b.kg) > numberOf(a.kg) ? b : a))
      p1Map.set(m.id, { kg: numberOf(best.kg), reps: Number(best.reps) })
    }
    for (const m of part2.items) {
      const prev = p1Map.get(m.id)
      if (!prev) continue
      const done = m.sets.filter(working)
      if (!done.length) continue
      const best = done.reduce((a, b) => (numberOf(b.kg) > numberOf(a.kg) ? b : a))
      const part2Kg = numberOf(best.kg)
      const part2Reps = Number(best.reps)
      common.push({
        exerciseId: m.id,
        part1Kg: prev.kg,
        part1Reps: prev.reps,
        part2Kg,
        part2Reps,
        deltaKg: +(part2Kg - prev.kg).toFixed(2),
        deltaReps: part2Reps - prev.reps,
      })
    }
  }

  return {
    part1: part1 ? summarizeCalibration(part1) : undefined,
    part2: part2 ? summarizeCalibration(part2) : undefined,
    common,
  }
}

export function measurementDynamics(
  measurements: Measurement[],
  field: Exclude<keyof Measurement, "date">,
  fromDate?: string,
) {
  const rows = measurements
    .filter((m) => m[field] !== undefined && (!fromDate || m.date >= fromDate))
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!rows.length) return null
  const first = rows[0]
  const last = rows[rows.length - 1]
  const startVal = first[field]!
  const endVal = last[field]!
  return {
    count: rows.length,
    startDate: first.date,
    endDate: last.date,
    startValue: startVal,
    endValue: endVal,
    delta: +(endVal - startVal).toFixed(2),
  }
}

export function attendanceStats(history: Workout[], today: string) {
  const uniqueCompleted = Array.from(new Map(history.map((w) => [w.id, w])).values()).filter(
    (w) => w.date <= today,
  )
  const from7 = add(today, -6)
  const from30 = add(today, -29)
  const days7 = new Set(uniqueCompleted.filter((w) => w.date >= from7).map((w) => w.date)).size
  const days30 = new Set(uniqueCompleted.filter((w) => w.date >= from30).map((w) => w.date)).size
  const allDays = new Set(uniqueCompleted.map((w) => w.date)).size
  return {
    sessions7d: uniqueCompleted.filter((w) => w.date >= from7).length,
    sessions30d: uniqueCompleted.filter((w) => w.date >= from30).length,
    sessionsAll: uniqueCompleted.length,
    days7d: days7,
    days30d: days30,
    daysAll: allDays,
  }
}

export function computeAuthoritativeClubMetrics(data: Data, today: string) {
  const stats = attendanceStats(data.history, today)
  return {
    streak: streak(data, today),
    compliantDays: compliantDaysForClub(data, today),
    workouts30d: stats.days30d,
  }
}

export type MonthlyPlanSnapshot = {
  startDate: string
  endDate: string
  goalCode: number
  splitStyle: "full" | "split" | "ppl" | "groups"
  splitStart: number
  sessionMinutes: number
  calculationSource: "onboarding" | "calibration" | "manual_edit" | "recalibration" | "algorithm"
  reason: string
  fingerprint: string
  weeks: { weekNumber: number; startDate: string; endDate: string }[]
  days: {
    weekNumber: number
    scheduledDate: string
    originalDate?: string
    dayIndex: number
    title: string
    plannedMinutes: number
    isRecovery: boolean
    isPaused: boolean
    isRescheduled: boolean
    reason?: string
    targetSets: number
    targetRepsLow: number
    targetRepsHigh: number
    targetRestSec: number
    targetRir: number
    exercises: {
      orderIndex: number
      exerciseId: string
      muscleGroup: string
      stationId?: string
      loadMode?: "total" | "per_dumbbell" | "per_side" | "bodyweight_extra" | "machine_stack"
      recommendedSets: number
      recommendedRepsLow: number
      recommendedRepsHigh: number
      recommendedKg?: number
      restSeconds: number
      targetRir: number
      goalSource: "first" | "history" | "calibration" | "review" | "approval" | "body" | "custom"
      progressionState: "hold" | "reps" | "approved" | "blocked"
      calculationReason: string
      prescribedSlots: Record<string, unknown>[]
    }[]
  }[]
}

function stableHash(input: string): string {
  // Deterministic non-cryptographic FNV-1a 64-bit hex fingerprint (safe in both browser and Node).
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= ch + i
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")
}

export function buildMonthlyPlanSnapshot(
  data: Data,
  today: string,
  calculationSource: MonthlyPlanSnapshot["calculationSource"] = "algorithm",
): MonthlyPlanSnapshot | null {
  const s = data.settings
  if (!s || !s.profile.name || !s.profile.days.length) return null
  const p = s.profile
  const choice = formatChoice(p, data)
  const block = generate(p, today, data)
  const offset = Math.max(0, Math.floor((Date.parse(today) - Date.parse(p.start)) / 86400000 / 28)) * 28
  const startDate = add(p.start, offset)
  const endDate = add(startDate, 27)
  const weeks = [1, 2, 3, 4].map((w) => ({
    weekNumber: w,
    startDate: add(startDate, (w - 1) * 7),
    endDate: add(startDate, w * 7 - 1),
  }))

  const days: MonthlyPlanSnapshot["days"] = block.map((planDay, idx) => {
    const diffDays = Math.max(0, Math.floor((Date.parse(planDay.date) - Date.parse(startDate)) / 86400000))
    const weekNumber = Math.min(4, Math.max(1, Math.floor(diffDays / 7) + 1))
    const overrideStations = s.planOverrides?.[planDay.date]?.stations
    const exercises = planDay.ids.map((id, orderIndex) => {
      const stationId = overrideStations?.[id] ?? s.defaultStations?.[id]
      const mov = movement(data, id, planDay.target, false, stationId ? { stationId } : undefined)
      const firstGoal = mov.plan?.[0]
      return {
        orderIndex,
        exerciseId: id,
        muscleGroup: exercise(id).main,
        ...(mov.stationId ? { stationId: mov.stationId } : {}),
        loadMode: mov.loadMode ?? defaultLoadMode(id),
        recommendedSets: mov.target.sets,
        recommendedRepsLow: mov.target.low,
        recommendedRepsHigh: mov.target.high,
        ...(firstGoal?.kg !== undefined ? { recommendedKg: firstGoal.kg } : {}),
        restSeconds: mov.target.rest,
        targetRir: mov.target.rir,
        goalSource: firstGoal?.source ?? "first",
        progressionState: firstGoal?.progression ?? "hold",
        calculationReason: firstGoal?.reason ?? choice.reason,
        prescribedSlots: (mov.plan ?? []).map((slot) => ({ ...slot })),
      }
    })
    return {
      weekNumber,
      scheduledDate: planDay.date,
      ...(planDay.originalDate ? { originalDate: planDay.originalDate } : {}),
      dayIndex: idx,
      title: planDay.title,
      plannedMinutes: planDay.minutes,
      isRecovery: !!planDay.target.recovery,
      isPaused: isPaused(s, planDay.date),
      isRescheduled: !!planDay.originalDate,
      ...(planDay.reason ? { reason: planDay.reason } : {}),
      targetSets: planDay.target.sets,
      targetRepsLow: planDay.target.low,
      targetRepsHigh: planDay.target.high,
      targetRestSec: planDay.target.rest,
      targetRir: planDay.target.rir,
      exercises,
    }
  })

  const signature = JSON.stringify({
    startDate,
    goal: p.goal,
    style: choice.style,
    splitStart: p.splitStart ?? 0,
    minutes: p.minutes,
    variety: p.variety ?? "balanced",
    avoid: p.avoid,
    focus: p.focus,
    gear: p.gear,
    days: days.map((d) => ({
      d: d.scheduledDate,
      o: d.originalDate,
      t: d.title,
      p: d.isPaused,
      e: d.exercises.map((x) => [x.exerciseId, x.stationId, x.recommendedSets, x.recommendedKg]),
    })),
  })

  return {
    startDate,
    endDate,
    goalCode: p.goal,
    splitStyle: choice.style,
    splitStart: p.splitStart ?? 0,
    sessionMinutes: p.minutes,
    calculationSource,
    reason: choice.reason,
    fingerprint: stableHash(signature),
    weeks,
    days,
  }
}
