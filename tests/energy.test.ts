import { test } from "node:test"
import assert from "node:assert/strict"
import { energyEstimate } from "../lib/energy"
const p = { age: 30, height: 170, weight: 70 }
test("adult EER needs explicit inputs and confirmation, never estimates for minors", () => {
  for (const age of [0, 16, 18, NaN])
    assert.equal(energyEstimate({ ...p, age }, "female", "0", true), undefined)
  assert.equal(energyEstimate(p, "male", "", true), undefined)
  assert.equal(energyEstimate(p, "", "0", true), undefined)
  assert.equal(energyEstimate(p, "male", "2", false), undefined)
  assert.equal(energyEstimate({ ...p, height: 0 }, "male", "2", true), undefined)
})
test("adult equations use separate activity coefficients rounded to 50 kcal", () => {
  assert.deepEqual(
    ["0", "1", "2", "3"].map((v) => energyEstimate(p, "female", v, true)),
    [2150, 2350, 2500, 2700],
  )
  assert.deepEqual(
    ["0", "1", "2", "3"].map((v) => energyEstimate(p, "male", v, true)),
    [2500, 2700, 2900, 3150],
  )
})
