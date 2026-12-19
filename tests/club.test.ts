import { test } from "node:test"
import assert from "node:assert/strict"
import { sharedFlame } from "../lib/club"

test("sharedFlame counts consecutive days where both athletes kept their own schedules", () => {
  const today = "2026-12-19"
  const mine = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]
  const theirs = ["2026-12-17", "2026-12-18", "2026-12-19"]
  assert.equal(sharedFlame(mine, theirs, today), 3)

  // If today is not yet completed by one athlete, yesterday still preserves the streak
  assert.equal(sharedFlame(mine, ["2026-12-17", "2026-12-18"], today), 2)

  // Gap breaks the shared flame
  assert.equal(sharedFlame(mine, ["2026-12-16", "2026-12-19"], today), 1)
})
