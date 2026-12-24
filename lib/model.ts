import type { MealRecord, Nutrients } from "./nutrition"
import { z } from "zod"
import { groups, gear, goals } from "./catalog"
export const regions = [
  "Плечевой сустав",
  "Запястье",
  "Колено",
  "Тазобедренный сустав",
  "Голеностоп",
  "Верх спины",
  "Поясница",
] as const
export const profileSchema = z.object({
  sex: z.enum(["female", "male"]).optional(),
  buildView: z.enum(["m1", "m2", "m3", "f1", "f2", "f3"]).optional(),
  name: z.string().trim().min(1).max(35),
  age: z.number().int().min(10).max(100),
  height: z.number().min(80).max(250),
  weight: z.number().min(20).max(400),
  goal: z
    .number()
    .int()
    .min(0)
    .max(goals.length - 1),
  level: z.number().int().min(0).max(2),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  minutes: z.number().min(20).max(120),
  splitStart: z.number().int().min(0).max(3).optional(),
  style: z.enum(["auto", "full", "split", "ppl", "groups"]).optional(),
  variety: z.enum(["stable", "balanced", "varied"]).optional(),
  selectedExercises: z.array(z.string().min(1).max(60)).max(30).optional(),
  customSplit: z.record(z.string().min(1).max(40), z.array(z.string().min(1).max(60)).max(20)).optional(),
  aiConsent: z.boolean().optional(),
  aiConsentAt: z.string().max(64).optional(),
  barbellKg: z.number().min(5).max(50).optional(),
  plateInventory: z.array(z.number().min(0.25).max(50)).max(12).optional(),
  timezone: z.string().min(1).max(64).optional(),
  otherGear: z.string().max(160).optional(),
  focus: z.array(z.enum(groups)),
  gear: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(gear.length - 1),
    )
    .min(1),
  avoid: z.array(z.enum(groups)),
  regions: z.array(z.enum(regions)).optional(),
  elbow: z.boolean().optional(),
  limitations: z.string().max(600),
  start: z.iso.date(),
})
export type Profile = z.infer<typeof profileSchema>
export type LoadMode = "total" | "per_dumbbell" | "per_side" | "bodyweight_extra" | "machine_stack"
export type Station = {
  id: string
  exercise: string
  label: string
  loadMode?: LoadMode
  kgStep?: number
}
export type PlanOverride = {
  ids: string[]
  stations?: Record<string, string>
}
export type Target = {
  recovery?: boolean
  sets: number
  low: number
  high: number
  rest: number
  rir: number
}
export type Prescription = {
  id: string
  sets: number
  reps?: number
  kg?: number
  rest: number
  stationId?: string
}
export type Plan = {
  custom?: Prescription[]
  unscheduled?: boolean
  repeat?: boolean
  reason?: string
  calibration?: boolean
  calibrationPart?: 1 | 2
  originalDate?: string
  date: string
  title: string
  ids: string[]
  target: Target
  minutes: number
}
export type SetGoal = {
  kg?: number
  reps: number
  previous?: { kg: string; reps: string }
  source: "first" | "history" | "calibration" | "review" | "approval" | "body"
  progression: "hold" | "reps" | "approved" | "blocked"
  reason: string
}
export type RepSet = {
  durationMs?: number
  slot?: number
  warmup?: boolean
  kg: string
  reps: string
  rir: string
  effort: string
  done: boolean
}
export type Movement = {
  plan?: SetGoal[]
  revised?: boolean
  kgStep?: number
  perDumbbell?: boolean
  stationId?: string
  stationLabel?: string
  loadMode?: LoadMode
  id: string
  sets: RepSet[]
  target: Target
  pain: boolean
  stable: boolean
}
export type Workout = {
  // Elapsed training time at the start of the set, excluding all workout pauses.
  setOffset?: number
  stopwatch?: { offset?: number; elapsed: number }
  entry?: { id: string; index: number; kg: string; reps: string; rir?: string; effort?: string }
  resting?: { id: string; index: number }
  repeat?: boolean
  light?: boolean
  calibration?: boolean
  calibrationPart?: 1 | 2
  skippedExercises?: string[]
  autoRest?: boolean
  id: string
  title: string
  date: string
  planned?: string
  started: number
  end?: number
  plannedMinutes?: number
  lastActiveAt?: number
  autoPaused?: boolean
  pausedAt?: number
  pausedMs?: number
  restPausedMs?: number
  restEnd: number
  current?: number
  items: Movement[]
}
export type Measurement = {
  date: string
  bodyFat?: number
  weight?: number
  waist?: number
  chest?: number
  hip?: number
  arm?: number
}
// A measurement is a sparse patch for a single local calendar day.
export function mergeMeasurement(rows: Measurement[], patch: Measurement) {
  const same = rows.filter((row) => row.date === patch.date)
  const day: Measurement = Object.assign(
    {},
    ...same.reverse(),
    Object.fromEntries(Object.entries(patch).filter(([, n]) => n !== undefined)),
  )
  return [day, ...rows.filter((row) => row.date !== patch.date)].sort((a, b) =>
    b.date.localeCompare(a.date),
  )
}
export function parseMeasurement(field: Exclude<keyof Measurement, "date">, text: string) {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text.trim())) return
  const n = Number(text.replace(",", "."))
  const ok =
    field === "bodyFat"
      ? n > 0 && n < 100
      : field === "weight"
        ? n >= 20 && n <= 400
        : n >= 1 && n <= 500
  return ok ? n : undefined
}
export type CycleGoal = {
  attendanceTargetSessions: number
  plannedTotalSessions: number
  strengthGuidance: string
  focusGuidance: string
  disclaimer: string
}
export type AiPlanExercise = {
  id: string
  sets: number
  repsLow: number
  repsHigh: number
  kg?: number
  rest: number
  rir: number
  note?: string
}
export type AiPlanDay = {
  weekNumber: number
  date: string
  title: string
  reason?: string
  isDeload?: boolean
  minutes: number
  exercises: AiPlanExercise[]
}
export type AiMonthlyPlanPayload = {
  cycleNumber: number
  startDate: string
  endDate: string
  summary: string
  progressionRule: string
  days: AiPlanDay[]
}
export type ComparableExerciseDelta = {
  exerciseId: string
  exerciseName: string
  stationId: string
  loadMode: string
  startDate: string
  endDate: string
  startKg: number
  startReps: number
  startE1rm: number | null
  endKg: number
  endReps: number
  endE1rm: number | null
  deltaKg: number
  deltaReps: number
  deltaPct: number | null
}
export type CycleFactualMetrics = {
  cycleNumber: number
  startDate: string
  endDate: string
  plannedSessions: number
  completedPlannedSessions: number
  totalWorkouts: number
  adherencePct: number
  totalVolumeKg: number
  totalWorkingSets: number
  totalWorkingReps: number
  comparableExercises: ComparableExerciseDelta[]
  bodyWeight: {
    startKg: number
    endKg: number
    deltaKg: number
    count: number
  } | null
  painEvents: { count: number; exercises: string[] }
  skippedExercisesCount: number
  repeatCalibrationDone: boolean
  insufficientData: string[]
}
export type CycleAiAnalysis = {
  summary: string
  observations: string[]
  possibleCauses: string[]
  recommendations: string[]
  nextCycleFocus: string
  safetyNotes: string[]
}
export type TrainingCycle = {
  id: string
  cycleNumber: number
  status: "calibrating" | "active" | "review_due" | "completed"
  startDate: string
  endDate: string
  planVersion?: number
  source: "deepseek" | "algorithm"
  modelUsed?: string
  goals: CycleGoal
  planPayload: AiMonthlyPlanPayload
  coachSummary: string
  promptTokens?: number
  completionTokens?: number
  cachedTokens?: number
  estimatedCostUsd?: number
  createdAt?: string
}
export type CycleReport = {
  id: string
  cycleId: string
  cycleNumber: number
  reportDate: string
  factualMetrics: CycleFactualMetrics
  aiAnalysis: CycleAiAnalysis
  source: "deepseek" | "algorithm"
  modelUsed?: string
  promptTokens?: number
  completionTokens?: number
  cachedTokens?: number
  estimatedCostUsd?: number
}
export type Settings = {
  nutritionGoals?: Nutrients
  restDays?: string[]
  remindAfter?: string
  planVersion?: number
  needsCalibration?: boolean
  calibrationMode?: "gradual" | "dedicated"
  activeCycle?: TrainingCycle
  cycleHistory?: TrainingCycle[]
  cycleReports?: CycleReport[]
  stations?: Station[]
  defaultStations?: Record<string, string>
  planOverrides?: Record<string, PlanOverride>
  rescheduled?: Record<string, string>
  profile: Profile
  blocked?: string[]
  archive: string[]
  pauses: { from: string; to?: string }[]
}
export type Approval = {
  reference?: string
  workout: string
  exercise: string
  kg: number
  stationId?: string
  loadMode?: LoadMode
}
export type Data = {
  meals?: MealRecord[]
  settings?: Settings
  history: Workout[]
  measurements: Measurement[]
  approvals: Approval[]
}
export function hasConfiguredPlan(data: Data): boolean {
  return !!data.settings && profileSchema.safeParse(data.settings.profile).success
}
export const empty = (): Data => ({ history: [], measurements: [], approvals: [] })
export const pad = (n: number) => String(n).padStart(2, "0")
export const iso = (d = new Date()) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-")
export function localTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz && tz.length <= 64 ? tz : "UTC"
  } catch {
    return "UTC"
  }
}
export function isoInTimezone(date = new Date(), timeZone?: string): string {
  if (!timeZone) return iso(date)
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date)
    const y = parts.find((p) => p.type === "year")?.value
    const m = parts.find((p) => p.type === "month")?.value
    const d = parts.find((p) => p.type === "day")?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {
    /* fallback to local clock */
  }
  return iso(date)
}
export const local = (day: string) => new Date(day + "T12:00:00")
export function add(day: string, n: number) {
  const d = local(day)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const weekday = (day: string) => (local(day).getDay() + 6) % 7
export const monday = (day: string) => add(day, -weekday(day))
export const dateLabel = (day: string, full = false) =>
  local(day).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(full ? { weekday: "long" } : {}),
  })
export const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
export function clock(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  return [Math.floor(sec / 3600) || null, Math.floor(sec / 60) % 60, sec % 60]
    .filter((x) => x !== null)
    .map(pad)
    .join(":")
}
export function plural(n: number, forms: string[]) {
  return forms[
    n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2
  ]
}
export const countExercises = (n: number) =>
  n + " " + plural(n, ["упражнение", "упражнения", "упражнений"])
export function starter(today: string): Profile {
  return {
    name: "",
    age: 0,
    height: 0,
    weight: 0,
    goal: 0,
    level: 1,
    days: [0, 2, 4].map((i) => weekday(add(today, i))),
    minutes: 60,
    focus: [],
    gear: gear.map((_, i) => i),
    avoid: [],
    limitations: "",
    start: today,
  }
}
// Only server adapters implement these independent capabilities.
export interface AIProvider {
  analyzeFood(jpeg: Uint8Array, signal: AbortSignal): Promise<import("./assistance").Estimate>
  consult(
    input: import("./assistance").Question,
    signal: AbortSignal,
  ): Promise<import("./assistance").Advice>
}
