import { z } from "zod"
export const labels = { kcal: "Калории", protein: "Белки", fat: "Жиры", carbs: "Углеводы" }
export type Metric = keyof typeof labels
export const metrics = Object.keys(labels) as Metric[]
export const unit = (k: Metric) => (k === "kcal" ? "ккал" : "г")
export const categories = ["Завтрак", "Обед", "Ужин", "Перекус"] as const
export const nutrients = z.strictObject({
  kcal: z.number().min(0).max(100000).optional(),
  protein: z.number().min(0).max(10000).optional(),
  fat: z.number().min(0).max(10000).optional(),
  carbs: z.number().min(0).max(10000).optional(),
})
export type Nutrients = z.infer<typeof nutrients>
export const component = z.strictObject({
  name: z.string().trim().min(1).max(70),
  grams: z.number().positive().max(50000).optional(),
})
export type Ingredient = z.infer<typeof component>
const stamp = z.number().int().nonnegative()
const identity = { id: z.uuid(), created: stamp, updated: stamp }
export const mealSchema = z
  .strictObject({
    ...identity,
    date: z.iso.date(),
    time: z.iso.time({ precision: -1 }),
    name: z.string().trim().min(1).max(100),
    category: z.enum(categories).optional(),
    amount: z.number().positive().max(50000),
    unit: z.enum(["g", "portion"]),
    per100: z.boolean(),
    values: nutrients,
    ingredients: z.array(component).max(24),
    estimate: z.boolean(),
  })
  .refine((m) => !m.per100 || m.unit === "g")
  .refine((m) => nutrients.safeParse(serving(m)).success)
export const mealRecord = z
  .union([mealSchema, z.strictObject({ ...identity, deleted: z.literal(true) })])
  .refine((m) => m.created <= m.updated)
export type Meal = z.infer<typeof mealSchema>
export type MealRecord = z.infer<typeof mealRecord>
export const adult = (age?: number) => !!age && Number.isInteger(age) && age >= 19 && age <= 100
export function decimal(text: string) {
  const raw = text.trim()
  if (!raw) return undefined
  return /^\d+(?:[.,]\d{1,3})?$/.test(raw) ? Number(raw.replace(",", ".")) : NaN
}
export function scale(values: Nutrients, factor: number) {
  const result: Nutrients = {}
  for (const k of metrics) if (values[k] !== undefined) result[k] = values[k] * factor
  return result
}
export function serving(meal: { values: Nutrients; amount: number; per100: boolean }): Nutrients {
  return scale(meal.values, meal.per100 ? meal.amount / 100 : 1)
}
export function mealsFor(rows: MealRecord[] = [], date: string) {
  return rows
    .filter((m): m is Meal => !("deleted" in m) && m.date === date)
    .sort((a, b) => a.time.localeCompare(b.time) || a.created - b.created)
}
export function totalsFor(meals: Meal[]) {
  const result: Nutrients = {}
  const incomplete = new Set<Metric>()
  for (const m of meals) {
    const portion = serving(m)
    for (const k of metrics) {
      if (portion[k] === undefined) incomplete.add(k)
      else result[k] = (result[k] ?? 0) + portion[k]
    }
  }
  return { result, incomplete }
}
export function upsertMeal(rows: MealRecord[] = [], entry: MealRecord) {
  const m = mealRecord.parse(entry)
  return [m, ...rows.filter((r) => r.id !== m.id)]
}
export function removeMeal(m: Meal, now: number): MealRecord {
  return { id: m.id, created: m.created, updated: Math.max(now, m.updated + 1), deleted: true }
}

export function mealIdentity(previous?: Meal, now = Date.now()) {
  return {
    id: previous?.id ?? crypto.randomUUID(),
    created: previous?.created ?? now,
    updated: Math.max(now, (previous?.updated ?? 0) + 1),
  }
}
