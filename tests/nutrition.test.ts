import { test } from "node:test"
import assert from "node:assert/strict"
import { empty, starter } from "../lib/model"
import { validRecord } from "../lib/validation"
import { entries, parseEntries, decodeSnapshot, update } from "../lib/storage"
import {
  adult,
  decimal,
  mealsFor,
  removeMeal,
  scale,
  serving,
  totalsFor,
  upsertMeal,
  type Meal,
} from "../lib/nutrition"
const date = "2026-12-16"
const m: Meal = {
  id: crypto.randomUUID(),
  created: 100,
  updated: 100,
  date,
  time: "14:20",
  name: "Рис",
  amount: 250,
  unit: "g",
  per100: true,
  values: { kcal: 130, protein: 2.5, fat: 0 },
  estimate: false,
  ingredients: [],
}
test("per 100 g, per serving, partial totals and explicit zero", () => {
  assert.deepEqual(serving(m), { kcal: 325, protein: 6.25, fat: 0 })
  assert.equal(serving({ ...m, per100: false }).kcal, 130)
  const { result, incomplete } = totalsFor([m, { ...m, values: { kcal: 100 } }])
  assert.deepEqual(result, { kcal: 575, protein: 6.25, fat: 0 })
  assert.equal(incomplete.has("protein"), true)
  assert.equal(incomplete.has("kcal"), false)
  assert.deepEqual(totalsFor([]).result, {})
  assert.equal(decimal(" 1,25 "), 1.25)
  assert.equal(decimal(""), undefined)
  for (const x of ["-1", "3,", "e5", "1..3"]) assert.ok(Number.isNaN(decimal(x)))
  assert.equal(scale({ kcal: 201 }, 0.5).kcal, 100.5)
})
test("meal ID is idempotent, date changes and deletions sync without food contents", () => {
  let rows = upsertMeal([m], m)
  const next = "2026-12-17"
  rows = upsertMeal(rows, { ...m, date: next, updated: 102 })
  assert.equal(mealsFor(rows, date).length, 0)
  assert.equal(mealsFor(rows, next).length, 1)
  const data = { ...empty(), meals: rows }
  const updated = update(
    { data, pending: [] },
    { data: { ...data, meals: upsertMeal(rows, removeMeal(m, 105)) }, pending: [] },
    "synthetic",
  )
  const key = "meal:" + m.id
  assert.deepEqual(updated.pending, [key])
  assert.equal(validRecord(key, m), true)
  for (const bad of [
    { amount: 0 },
    { values: { fat: -4 } },
    { time: "25:71" },
    { date: "2026-02-31" },
    { photo: "raw" },
    { unit: "portion" },
  ])
    assert.equal(validRecord(key, { ...m, ...bad }), false)
  assert.equal(validRecord(key, { ...m, id: crypto.randomUUID() }), false)
  const map = entries(updated.data)
  assert.equal(validRecord(key, map[key]), true)
  assert.ok(!("name" in map[key]))
  assert.deepEqual(mealsFor(parseEntries(map).meals, next), [])
})
test("old snapshots and adult-only controls preserve goal IDs and profiles", () => {
  for (const age of [0, 15, 18, 19, 40]) {
    assert.equal(adult(age), age >= 19)
    for (const goal of [0, 5]) {
      const data = {
        ...empty(),
        settings: { profile: { ...starter(date), age, goal }, pauses: [], archive: [] },
      }
      assert.deepEqual(decodeSnapshot(JSON.stringify({ data, pending: [] }), "guest")!.data, data)
      assert.equal(validRecord("settings", { ...data.settings, nutritionGoals: { protein: 80 } }), true)
    }
  }
  assert.equal(adult(undefined), false)
})
