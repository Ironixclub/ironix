import { mealRecord, nutrients } from "./nutrition"
import { z } from "zod"
import { bodyweight, catalog } from "./catalog"
import { profileSchema } from "./model"
import { approvalRecordKey, valid } from "./training"

const exerciseId = z.enum(catalog.map((e) => e.id))
const day = z.iso.date()
const nonnegative = z.number().nonnegative()
const loadModeSchema = z.enum([
  "total",
  "per_dumbbell",
  "per_side",
  "bodyweight_extra",
  "machine_stack",
])
const stationSchema = z.object({
  id: z
    .string()
    .regex(/^[a-zA-Z0-9-]+$/)
    .min(1)
    .max(40),
  exercise: exerciseId,
  label: z.string().trim().min(1).max(60),
  loadMode: loadModeSchema.optional(),
  kgStep: z.number().positive().max(100).optional(),
})
const planOverrideSchema = z.object({
  ids: z.array(exerciseId),
  stations: z.record(z.string(), z.string()).optional(),
})
const setSchema = z
  .object({
    durationMs: nonnegative.optional(),
    slot: z.number().int().nonnegative().optional(),
    warmup: z.boolean().optional(),
    kg: z.string(),
    reps: z.string(),
    effort: z.string(),
    rir: z.string(),
    done: z.boolean(),
  })
  .refine((s) => !s.done || valid(s))

// Unfinished inputs can contain partial decimals. Only completed sets enter totals.
export const workoutSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  date: day,
  planned: day.optional(),
  calibration: z.boolean().optional(),
  calibrationPart: z.union([z.literal(1), z.literal(2)]).optional(),
  skippedExercises: z.array(z.string().min(1).max(60)).max(60).optional(),
  repeat: z.boolean().optional(),
  light: z.boolean().optional(),
  autoRest: z.boolean().optional(),
  entry: z
    .object({
      id: exerciseId,
      index: z.number().int().nonnegative(),
      kg: z.string(),
      reps: z.string(),
      rir: z.string().optional(),
      effort: z.string().optional(),
    })
    .optional(),
  resting: z.object({ id: exerciseId, index: z.number().int().nonnegative() }).optional(),
  started: nonnegative,
  plannedMinutes: z.number().min(5).max(300).optional(),
  lastActiveAt: nonnegative.optional(),
  autoPaused: z.boolean().optional(),
  setOffset: nonnegative.optional(),
  stopwatch: z.object({ offset: nonnegative.optional(), elapsed: nonnegative }).optional(),
  end: nonnegative.optional(),
  pausedAt: nonnegative.optional(),
  pausedMs: nonnegative.optional(),
  restPausedMs: nonnegative.optional(),
  restEnd: nonnegative,
  current: z.number().int().nonnegative().optional(),
  items: z.array(
    z.object({
      plan: z
        .array(
          z.object({
            kg: z.number().min(0).max(1500).optional(),
            reps: z.number().int().min(1).max(999),
            previous: z.object({ kg: z.string(), reps: z.string() }).optional(),
            source: z.enum(["first", "history", "calibration", "review", "approval", "body"]),
            progression: z.enum(["hold", "reps", "approved", "blocked"]),
            reason: z.string().min(1),
          }),
        )
        .optional(),
      revised: z.boolean().optional(),
      kgStep: z.number().positive().max(100).optional(),
      perDumbbell: z.boolean().optional(),
      stationId: z
        .string()
        .regex(/^[a-zA-Z0-9-]+$/)
        .max(40)
        .optional(),
      stationLabel: z.string().max(60).optional(),
      loadMode: loadModeSchema.optional(),
      id: exerciseId,
      pain: z.boolean(),
      stable: z.boolean(),
      sets: z.array(setSchema),
      target: z.object({
        recovery: z.boolean().optional(),
        sets: nonnegative,
        low: nonnegative,
        high: nonnegative,
        rir: nonnegative,
        rest: nonnegative,
      }),
    }),
  ),
})
const settings = z.object({
  nutritionGoals: nutrients.optional(),
  profile: profileSchema.extend({
    // Alpha's unconfigured guest has an empty name and zero measurements.
    name: z.string(),
    age: nonnegative,
    height: nonnegative,
    weight: nonnegative,
  }),
  restDays: z.array(day).optional(),
  remindAfter: day.optional(),
  planVersion: z.number().int().min(1).optional(),
  needsCalibration: z.boolean().optional(),
  calibrationMode: z.enum(["gradual", "dedicated"]).optional(),
  activeCycle: z.record(z.string(), z.unknown()).optional(),
  cycleHistory: z.array(z.record(z.string(), z.unknown())).max(24).optional(),
  cycleReports: z.array(z.record(z.string(), z.unknown())).max(24).optional(),
  stations: z.array(stationSchema).optional(),
  defaultStations: z.record(z.string(), z.string()).optional(),
  planOverrides: z.record(day, planOverrideSchema).optional(),
  rescheduled: z.record(day, day).optional(),
  archive: z.array(day),
  blocked: z.array(exerciseId).optional(),
  pauses: z.array(z.object({ from: day, to: day.optional() })),
})
const measurement = z.object({
  bodyFat: z.number().gt(0).lt(100).optional(),
  date: day,
  weight: nonnegative.optional(),
  chest: nonnegative.optional(),
  hip: nonnegative.optional(),
  arm: nonnegative.optional(),
  waist: nonnegative.optional(),
})
const approval = z.object({
  reference: z.string().optional(),
  workout: z.string(),
  exercise: exerciseId,
  kg: nonnegative,
  stationId: z
    .string()
    .regex(/^[a-zA-Z0-9-]+$/)
    .max(40)
    .optional(),
  loadMode: loadModeSchema.optional(),
})
export const snapshotSchema = z.object({
  data: z.object({
    settings: settings.optional(),
    meals: z.array(mealRecord).optional(),
    history: z.array(workoutSchema),
    measurements: z.array(measurement),
    approvals: z.array(approval),
  }),
  draft: workoutSchema.optional(),
  pending: z.array(z.string()),
  synced: z.boolean().optional(),
  dirtyRevision: z.number().int().nonnegative().optional(),
  draftDirty: z.boolean().optional(),
  draftCleared: z.boolean().optional(),
  setupDraftDirty: z.boolean().optional(),
  prefsDirty: z.boolean().optional(),
  planDirty: z.boolean().optional(),
  lastSyncedAt: z.string().optional(),
  activePlanVersion: z.number().int().positive().optional(),
})

export const setupDraftSchema = z.object({
  step: z.number().int().min(0).max(8),
  profile: profileSchema.extend({
    name: z.string().max(35),
    age: z.number().nonnegative(),
    height: z.number().nonnegative(),
    weight: z.number().nonnegative(),
    days: z.array(z.number().int().min(0).max(6)).max(7),
    gear: z.array(z.number().int().nonnegative()),
  }),
  rawFields: z.object({
    age: z.string(),
    height: z.string(),
    weight: z.string(),
    bodyFat: z.string().optional(),
  }),
  open: z.boolean(),
  updatedAt: z.number().nonnegative(),
})

const templateItemSchema = z
  .object({
    id: exerciseId,
    sets: z.number().int().min(1).max(12),
    rest: z.number().int().min(0).max(900),
    reps: z.number().int().min(1).max(999).optional(),
    kg: z.number().min(0).max(1500).optional(),
    stationId: z.string().max(40).optional(),
  })
  .refine((x) => x.kg !== 0 || bodyweight(x.id))

export const syncTemplateSchema = z.object({
  key: z.string().min(1).max(160),
  title: z.string().trim().min(1).max(60),
  items: z
    .array(templateItemSchema)
    .min(1)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
  date: day.optional(),
})

export const tileEnumSchema = z.enum(["rings", "volume", "time", "history", "streak", "sets"])

export const preferencesSchema = z.object({
  units: z.enum(["kg", "t"]).optional(),
  tiles: z
    .array(tileEnumSchema)
    .refine((a) => new Set(a).size === a.length)
    .optional(),
  templates: z.array(syncTemplateSchema).max(60).optional(),
  tourSeen: z.boolean().optional(),
  timezone: z.string().min(1).max(64).optional(),
})

export const planSnapshotExerciseSchema = z.object({
  orderIndex: z.number().int().min(0),
  exerciseId: z.string().min(1).max(60),
  muscleGroup: z.string().min(1).max(40),
  stationId: z.string().max(40).optional(),
  loadMode: loadModeSchema.optional(),
  recommendedSets: z.number().int().min(0).max(20),
  recommendedRepsLow: z.number().int().min(0).max(999),
  recommendedRepsHigh: z.number().int().min(0).max(999),
  recommendedKg: z.number().min(0).max(1500).optional(),
  restSeconds: z.number().int().min(0).max(900),
  targetRir: z.number().int().min(0).max(10),
  goalSource: z.enum(["first", "history", "calibration", "review", "approval", "body", "custom"]),
  progressionState: z.enum(["hold", "reps", "approved", "blocked"]),
  calculationReason: z.string().max(500),
  prescribedSlots: z.array(z.record(z.string(), z.unknown())).max(20),
})

export const planSnapshotDaySchema = z.object({
  weekNumber: z.number().int().min(1).max(6),
  scheduledDate: day,
  originalDate: day.optional(),
  dayIndex: z.number().int().min(0),
  title: z.string().min(1).max(120),
  plannedMinutes: z.number().int().min(0).max(300),
  isRecovery: z.boolean(),
  isPaused: z.boolean(),
  isRescheduled: z.boolean(),
  reason: z.string().max(500).optional(),
  targetSets: z.number().int().min(0).max(20),
  targetRepsLow: z.number().int().min(0).max(999),
  targetRepsHigh: z.number().int().min(0).max(999),
  targetRestSec: z.number().int().min(0).max(900),
  targetRir: z.number().int().min(0).max(10),
  exercises: z.array(planSnapshotExerciseSchema).max(30),
})

export const planSnapshotSchema = z.object({
  startDate: day,
  endDate: day,
  goalCode: z.number().int().min(0).max(5),
  splitStyle: z.enum(["full", "split", "ppl", "groups"]),
  splitStart: z.number().int().min(0).max(3),
  sessionMinutes: z.number().int().min(20).max(120),
  calculationSource: z.enum(["onboarding", "calibration", "manual_edit", "recalibration", "algorithm"]),
  reason: z.string().max(500),
  fingerprint: z.string().min(1).max(128),
  weeks: z.array(
    z.object({
      weekNumber: z.number().int().min(1).max(6),
      startDate: day,
      endDate: day,
    }),
  ),
  days: z.array(planSnapshotDaySchema).max(60),
})

export const legacySyncRequestSchema = z.object({
  owner: z.uuid(),
  includeMeals: z.boolean().optional(),
  rows: z.array(
    z.object({
      key: z.string().regex(/^(settings|(approval|measurement|workout|meal):[a-zA-Z0-9-]+)$/),
      payload: z.record(z.string(), z.unknown()),
    }),
  ),
})

export const v2SyncRequestSchema = z.object({
  version: z.literal(2),
  owner: z.uuid(),
  today: day.optional(),
  timezone: z.string().min(1).max(64).optional(),
  settings: settings.optional(),
  workouts: z.array(workoutSchema).max(100).optional(),
  draft: workoutSchema.nullable().optional(),
  measurements: z.array(measurement).max(200).optional(),
  approvals: z.array(approval).max(200).optional(),
  meals: z.array(mealRecord).max(200).optional(),
  setupDraft: setupDraftSchema.nullable().optional(),
  preferences: preferencesSchema.optional(),
  planSnapshot: planSnapshotSchema.optional(),
  // Optional legacy rows sent during transition
  rows: z
    .array(
      z.object({
        key: z.string().regex(/^(settings|(approval|measurement|workout|meal):[a-zA-Z0-9-]+)$/),
        payload: z.record(z.string(), z.unknown()),
      }),
    )
    .optional(),
})

export const syncRequestSchema = z.union([v2SyncRequestSchema, legacySyncRequestSchema])

export function validRecord(key: string, payload: unknown) {
  if (key.startsWith("meal:")) {
    const m = mealRecord.safeParse(payload)
    return m.success && key === "meal:" + m.data.id
  }
  if (key === "settings") return settings.safeParse(payload).success
  if (key.startsWith("workout:")) {
    const w = workoutSchema.safeParse(payload)
    return w.success && w.data.end !== undefined && key === "workout:" + w.data.id
  }
  if (key.startsWith("measurement:")) {
    const m = measurement.safeParse(payload)
    return m.success && key === "measurement:" + m.data.date
  }
  if (key.startsWith("approval:")) {
    const a = approval.safeParse(payload)
    return a.success && key === approvalRecordKey(a.data)
  }
  return false
}
