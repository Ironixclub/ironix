import test from "node:test"
import assert from "node:assert/strict"
import { starter, type Data, type Workout } from "../lib/model"
import { weekStats } from "../lib/week"
import { generate } from "../lib/program"
import { createWorkout } from "../lib/training"
const date = "2026-12-19",
  today = "2026-12-20"
function sample() {
  const p = { ...starter(date), days: [5], age: 25, weight: 70, height: 170, name: "Тест" }
  const data: Data = {
    settings: { profile: p, archive: [], pauses: [] },
    history: [],
    measurements: [],
    approvals: [],
  }
  const w = createWorkout(data, date, generate(p, date, data)[0])
  w.end = w.started + 60000
  Object.assign(w.items[0].sets[0], { kg: "20", reps: "9", done: true })
  return { data, w }
}
test("December 17 calibration and extra workouts do not close the missed December 19 slot", () => {
  const { w, data } = sample()
  const run = (history: Workout[]) => weekStats({ ...data, history }, today, today)
  const cal = { ...w, date: "2026-12-17", calibration: true, planned: undefined }
  const free = { ...w, planned: undefined }
  for (const rows of [[cal], [free], [free, cal], [{ ...cal, planned: date }]]) {
    const s = run(rows)
    assert.equal(s.completed, 0)
    assert.equal(s.planned, 1)
    assert.equal(s.sets, 0)
    assert.equal(s.work, rows.length)
  }
  const s = run([w, free, cal])
  assert.deepEqual([s.completed, s.work, s.free, s.calibrations, s.sessions.length], [1, 3, 1, 1, 3])
  assert.equal(run([w, w]).completed, 1)
  w.items[0].sets[0].warmup = true
  assert.equal(run([w]).work, 0)
  assert.equal(run([w]).completed, 0)
})
test("week boundaries, no plan, rest, reduced prescriptions and archived days", () => {
  const { data, w } = sample()
  assert.equal(weekStats({ ...data, settings: undefined }, date, today).planned, 0)
  data.settings!.pauses = [{ from: date }]
  assert.equal(weekStats(data, date, today).planned, 0)
  data.settings!.pauses = []
  data.settings!.profile.start = "2026-12-21"
  data.settings!.archive = [date]
  assert.equal(weekStats(data, date, today).planned, 1)
  w.light = true
  w.items = [{ ...w.items[0], target: { ...w.items[0].target, sets: 1 } }]
  data.history = [w]
  assert.equal(weekStats(data, date, today).target, 1)
  assert.equal(weekStats(data, "2026-12-21", today).sessions.length, 0)
})
