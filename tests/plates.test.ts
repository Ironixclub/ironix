import { test } from "node:test"
import assert from "node:assert/strict"
import {
  calculateBarbellPlates,
  formatPlatesPerSide,
  isBarbellExercise,
} from "../lib/plates"

test("isBarbellExercise detects barbell exercises accurately", () => {
  assert.equal(isBarbellExercise("bench"), true)
  assert.equal(isBarbellExercise("squat"), true)
  assert.equal(isBarbellExercise("dbbench"), false)
  assert.equal(isBarbellExercise("push"), false)
})

test("exact plate breakdown for standard 20 kg barbell", () => {
  const res = calculateBarbellPlates(60, 20)
  assert.equal(res.status, "exact")
  assert.equal(res.perSideKg, 20)
  assert.deepEqual(res.perSide, [{ kg: 20, count: 1 }])
  assert.equal(formatPlatesPerSide(res.perSide), "20 кг")

  const res2 = calculateBarbellPlates(87.5, 20)
  assert.equal(res2.status, "exact")
  assert.equal(res2.perSideKg, 33.75)
  assert.deepEqual(res2.perSide, [
    { kg: 25, count: 1 },
    { kg: 5, count: 1 },
    { kg: 2.5, count: 1 },
    { kg: 1.25, count: 1 },
  ])
  assert.equal(formatPlatesPerSide(res2.perSide), "25 + 5 + 2,5 + 1,25 кг")
})

test("minimum-plate DP chooses optimal combination (e.g. 20+20 instead of 25+15)", () => {
  // 100 kg on 20 kg bar = 40 kg/side -> 2x20 (2 plates) or 25+15 (2 plates)
  const res = calculateBarbellPlates(100, 20)
  assert.equal(res.status, "exact")
  assert.equal(res.perSide.reduce((s, p) => s + p.count, 0), 2)

  // Custom non-greedy plate set [15, 10, 5]: 40 kg/side -> 2x15 + 10 (3 plates) vs 20kg
  // 20 kg/side with [15, 10]: greedy would fail (15 + remainder 5), DP finds 2x10!
  const dpRes = calculateBarbellPlates(60, 20, [15, 10])
  assert.equal(dpRes.status, "exact")
  assert.deepEqual(dpRes.perSide, [{ kg: 10, count: 2 }])
})

test("handles bar-only, below-bar, and impossible weight rounding cleanly", () => {
  const empty = calculateBarbellPlates(20, 20)
  assert.equal(empty.status, "bar_only")
  assert.deepEqual(empty.perSide, [])

  const below = calculateBarbellPlates(15, 20)
  assert.equal(below.status, "below_bar")
  assert.equal(below.achievableKg, 20)
  assert.ok(below.warning?.includes("меньше пустого грифа"))

  // 61 kg on 20 kg bar -> 20.5 kg/side -> impossible with min 1.25 kg plate
  const rounded = calculateBarbellPlates(61, 20)
  assert.equal(rounded.status, "rounded")
  assert.equal(rounded.lowerOption?.totalKg, 60)
  assert.equal(rounded.upperOption?.totalKg, 62.5)
  assert.equal(rounded.achievableKg, 60)
  assert.ok(rounded.warning?.includes("Точно собрать"))

  // Lighter 15 kg bar supports 60 kg -> 22.5 kg/side = 20 + 2.5
  const lightBar = calculateBarbellPlates(60, 15)
  assert.equal(lightBar.status, "exact")
  assert.deepEqual(lightBar.perSide, [
    { kg: 20, count: 1 },
    { kg: 2.5, count: 1 },
  ])
})
