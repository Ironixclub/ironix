import { z } from "zod"
import { catalog } from "./catalog"
import { profileSchema } from "./model"
import { valid } from "./training"

const exerciseId = z.enum(catalog.map((e) => e.id))
const day = z.iso.date()
const nonnegative = z.number().nonnegative()
const setSchema = z
  .object({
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
  autoRest: z.boolean().optional(),
  started: nonnegative,
  end: nonnegative.optional(),
  restEnd: nonnegative,
  current: z.number().int().nonnegative().optional(),
  items: z.array(
    z.object({
      perDumbbell: z.boolean().optional(),
      id: exerciseId,
      pain: z.boolean(),
      stable: z.boolean(),
      sets: z.array(setSchema),
      target: z.object({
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
  profile: profileSchema.extend({
    // Alpha's unconfigured guest has an empty name and zero measurements.
    name: z.string(),
    age: nonnegative,
    height: nonnegative,
    weight: nonnegative,
  }),
  needsCalibration: z.boolean().optional(),
  archive: z.array(day),
  blocked: z.array(exerciseId).optional(),
  pauses: z.array(z.object({ from: day, to: day.optional() })),
})
const measurement = z.object({
  date: day,
  weight: nonnegative.optional(),
  chest: nonnegative.optional(),
  hip: nonnegative.optional(),
  arm: nonnegative.optional(),
  waist: nonnegative.optional(),
})
const approval = z.object({ workout: z.string(), exercise: exerciseId, kg: nonnegative })
export const snapshotSchema = z.object({
  data: z.object({
    settings: settings.optional(),
    history: z.array(workoutSchema),
    measurements: z.array(measurement),
    approvals: z.array(approval),
  }),
  draft: workoutSchema.optional(),
  pending: z.array(z.string()),
  synced: z.boolean().optional(),
})

export function validRecord(key: string, payload: unknown) {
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
