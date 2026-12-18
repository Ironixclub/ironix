import { mealRecord, nutrients } from "./nutrition"
import { z } from "zod"
import { catalog } from "./catalog"
import { profileSchema } from "./model"
import { valid } from "./training"

const exerciseId = z.enum(catalog.map((e) => e.id))
const day = z.iso.date()
const nonnegative = z.number().nonnegative()
const setSchema = z
  .object({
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
  end: nonnegative.optional(),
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
  needsCalibration: z.boolean().optional(),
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
})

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
    return a.success && key === "approval:" + a.data.exercise
  }
  return false
}
