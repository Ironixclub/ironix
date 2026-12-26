import { z } from "zod"

export const exerciseMediaSchema = z.object({
  type: z.enum(["image", "video", "animation"]),
  url: z
    .string()
    .min(1)
    .refine((v) => v.startsWith("/") || /^https:\/\//i.test(v), "URL must be relative or https"),
  author: z.string().trim().min(1).max(160),
  license: z.string().trim().min(1).max(120),
  poster: z
    .string()
    .min(1)
    .refine((v) => v.startsWith("/") || /^https:\/\//i.test(v), "Poster must be relative or https")
    .optional(),
  altText: z.string().trim().min(1).max(300),
  reviewStatus: z.enum(["unverified", "reviewed", "approved"]),
  fallback: z.object({
    kind: z.enum(["atlas", "text"]),
    exerciseId: z.string().min(1),
    note: z.string().min(1).max(240),
  }),
})

export type ExerciseMedia = z.infer<typeof exerciseMediaSchema>

export type ResolvedMedia =
  { kind: "media"; media: ExerciseMedia } | { kind: "fallback"; fallback: ExerciseMedia["fallback"] }

export function defaultFallback(exerciseId: string): ExerciseMedia["fallback"] {
  return {
    kind: "atlas",
    exerciseId,
    note: "Локальная миниатюра и текстовая инструкция IRONIX",
  }
}

export function resolveExerciseMedia(ex: { id: string; media?: ExerciseMedia }): ResolvedMedia {
  const m = ex.media
  if (m && m.reviewStatus === "approved" && exerciseMediaSchema.safeParse(m).success) {
    return { kind: "media", media: m }
  }
  return { kind: "fallback", fallback: m?.fallback ?? defaultFallback(ex.id) }
}

// Review refers to visual consistency of the rendering, not clinical or coaching approval.
const rendered = new Set([
  "bench",
  "legs",
  "pulldown",
  "row",
  "dbbench",
  "curl",
  "lateral",
  "wrist",
  "incline-dumbbell-press",
  "press",
  "chest-supported-dumbbell-row",
  "push",
  "close",
  "crunch",
  "abduction",
  "air",
  "goblet",
  "lunge",
  "ext",
  "seated-leg-curl",
  "hip-abduction-machine",
])
export function demonstration(ex: { id: string; name: string; media?: ExerciseMedia }): ResolvedMedia {
  const fallback = resolveExerciseMedia(ex)
  if (ex.media || !rendered.has(ex.id)) return fallback
  const base = "/motion/" + ex.id
  return {
    kind: "media",
    media: {
      type: "animation",
      author: "IRONIX",
      license: "Original IRONIX project asset",
      url: base + ".mp4",
      poster: base + ".webp",
      altText: ex.name + " · пример траектории",
      reviewStatus: "reviewed",
      fallback: defaultFallback(ex.id),
    },
  }
}
