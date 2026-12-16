import { test } from "node:test"
import assert from "node:assert/strict"
import { add, starter, empty, type Workout, type Data } from "../lib/model"
import { catalog, exercise, groups } from "../lib/catalog"
import { calibration, generate, streak, target } from "../lib/program"
import {
  correctSet,
  totals,
  createWorkout,
  validEntry,
  entryIssue,
  movement,
  recommend,
  records,
  total,
  valid,
} from "../lib/training"
const today = "2026-12-16"
const athlete = { ...starter(today), age: 25 }
function fixture(): Data {
  return { ...empty(), settings: { profile: athlete, pauses: [], archive: [] } }
}
function logged(date = today): Workout {
  const w = createWorkout(fixture(), date)
  const m = movement(fixture(), "bench", target(athlete))
  m.stable = true
  for (const s of m.sets) Object.assign(s, { done: true, kg: "50", reps: "12", rir: "2" })
  return { ...w, planned: date, items: [m] }
}
test("unique catalogue covers all muscle groups", () => {
  assert.equal(new Set(catalog.map((e) => e.id)).size, catalog.length)
  for (const g of groups) assert.ok(catalog.some((e) => e.main === g))
})
test("four weeks respect schedule, equipment, excluded muscles and time", () => {
  const p = { ...athlete, gear: [14], minutes: 30, avoid: ["shoulder" as const] }
  const plan = generate(p, today, fixture())
  assert.equal(plan.length, 12)
  assert.equal(plan[0].date, today)
  for (const item of plan) {
    assert.ok(item.ids.length <= 3 && item.ids.length > 0)
    assert.ok(item.minutes <= 30)
    for (const id of item.ids) {
      const e = exercise(id)
      assert.deepEqual(e.equipment, [14])
      assert.ok(![e.main, ...e.secondary].includes("shoulder"))
    }
  }
  assert.equal(generate(p, add(today, 28), fixture())[0].date, add(today, 28))
})
test("rest days do not break streak, a miss does, pause preserves streak", () => {
  const data = fixture()
  data.history = [logged()]
  assert.equal(streak(data, add(today, 1)), 1)
  assert.equal(streak(data, add(today, 2)), 1)
  assert.equal(streak(data, add(today, 3)), 0)
  data.settings!.pauses.push({ from: add(today, 1), to: add(today, 3) })
  assert.equal(streak(data, add(today, 4)), 1)
  data.history.unshift(logged(add(today, 4)))
  assert.equal(streak(data, add(today, 5)), 2)
})
test("first load is blank, only explicit approval changes a previous load", () => {
  const data = fixture(),
    t = target(athlete)
  assert.equal(movement(data, "bench", t).sets[0].kg, "")
  const w = logged()
  data.history = [w]
  assert.equal(movement(data, "bench", t).sets[0].kg, "50")
  data.approvals.push({ workout: w.id, exercise: "bench", kg: 51 })
  assert.equal(movement(data, "bench", t).sets[0].kg, "51")
  w.items[0].pain = true
  assert.equal(movement(data, "bench", t).sets[0].kg, "")
})
test("double progression requires every criterion", () => {
  const m = logged().items[0]
  assert.equal(recommend(m, athlete).kg, 50)
  for (const patch of [{ age: 16 }, { age: 65 }, { level: 0 }, { limitations: "Ограничение" }])
    assert.equal(recommend(m, { ...athlete, ...patch }).kg, undefined)
  for (const patch of [{ pain: true }, { stable: false }])
    assert.equal(recommend({ ...m, ...patch }, athlete).kg, undefined)
  for (const patch of [
    { done: false },
    { effort: "Тяжело" },
    { rir: "1" },
    { rir: "" },
    { reps: "11" },
    { reps: "6" },
  ]) {
    const sets = m.sets.map((s, i) => (i ? s : { ...s, ...patch }))
    assert.equal(recommend({ ...m, sets }, athlete).kg, undefined)
  }
})
test("completed volume and PR depend on actual sets and earlier results", () => {
  const w = logged(),
    prev = logged()
  prev.started = w.started - 100
  assert.equal(total(w).volume, 1800)
  assert.equal(records(w, [w, prev]).length, 0)
  w.items[0].sets[0].kg = "52,5"
  assert.equal(records(w, [w, prev]).length, 1)
  w.items[0].sets[0].done = false
  assert.equal(total(w).volume, 1200)
  assert.equal(records(w, [w, prev]).length, 0)
  for (const kg of ["", "-3", "NaN", "1e2", "9999"]) assert.ok(!valid({ ...w.items[0].sets[0], kg }))
})

test("editing history recalculates volume and prevents a stale approval from raising weight", () => {
  const w = logged()
  const data = fixture()
  data.approvals.push({ exercise: "bench", workout: w.id, kg: 51 })
  data.history = [w]
  assert.equal(movement(data, "bench", target(athlete, true)).sets[0].kg, "50")
  const corrected = correctSet(w, "bench", 0, "40,5", "8")
  assert.equal(corrected.id, w.id)
  assert.equal(corrected.planned, w.planned)
  assert.equal(corrected.items[0].stable, false)
  assert.equal(corrected.items[0].sets[0].rir, "")
  assert.equal(total(w).volume, 1800)
  assert.equal(totals([corrected]).volume, 1524)
  assert.throws(() => correctSet(w, "bench", 1, "-1", "12"))
  data.history = [corrected]
  assert.equal(movement(data, "bench", target(athlete)).sets[0].kg, "40,5")
  assert.equal(recommend({ ...w.items[0], target: target(athlete, true) }, athlete).kg, undefined)
})

test("calibration respects equipment, focus, preferred style, and blocked muscles", () => {
  const data = fixture()
  const p = {
    ...athlete,
    level: 0,
    style: "split" as const,
    focus: ["chest" as const],
    otherGear: "Other",
  }
  const first = calibration(p, today, data)
  assert.equal(first.ids[0], "dbbench")
  assert.equal(first.ids.length, 3)
  assert.equal(first.target.rir, 3)
  const w = createWorkout(data, today, first)
  assert.equal(w.planned, undefined)
  assert.equal(w.calibration, true)
  const m = w.items[0]
  assert.equal(m.perDumbbell, true)
  const s = m.sets[0]
  assert.ok(!validEntry(m, s))
  Object.assign(s, { done: true, kg: "15", reps: "8" })
  assert.equal(total(w).volume, 120)
  assert.ok(!validEntry(m, { ...s, kg: "0" }))
  data.history = [w]
  const planned = movement(data, m.id, target(p))
  assert.equal(planned.sets[0].kg, "15")
  assert.equal(planned.sets[0].reps, "8")
  assert.equal(planned.sets[0].done, false)
  assert.equal(recommend(m, p).kg, undefined)
  delete m.perDumbbell
  assert.equal(movement(data, m.id, target(p)).sets[0].kg, "")
  assert.equal(total(w).volume, 120)
  data.settings!.blocked = ["dbbench"]
  const limited = calibration({ ...p, gear: [14], avoid: ["back"] }, today, data)
  for (const id of limited.ids) {
    const e = exercise(id)
    assert.deepEqual(e.equipment, [14])
    assert.ok(![e.main, ...e.secondary].includes("back"))
  }
  const push = movement(data, "push", target(p))
  assert.equal(push.sets[0].kg, "0")
  assert.ok(validEntry(push, { ...push.sets[0], reps: "8" }))
})
test("full-body preference and split produce different schedules; a new block can start tomorrow", () => {
  const data = fixture()
  const start = add(today, 1)
  const full = generate({ ...athlete, style: "full", start }, today, data)
  const split = generate({ ...athlete, style: "split", start }, today, data)
  assert.equal(full.length, 12)
  assert.equal(full[0].title, "Всё тело")
  assert.equal(split[0].title, "Верх тела")
  assert.equal(split[1].title, "Низ тела")
  assert.ok(full[0].date > today)
})

test("set feedback matches entry bounds and tolerates zero additional weight", () => {
  const m = movement(fixture(), "curl", target(athlete))
  const s = { ...m.sets[0], reps: "8", kg: "12,5" }
  for (const kg of ["", "0", "1500.01", "12,1234", "-5", "abc"]) {
    assert.match(entryIssue(m, { ...s, kg }), /Вес/)
    assert.equal(validEntry(m, { ...s, kg }), false)
  }
  for (const reps of ["", "0", "-1", "1.5", "1000"])
    assert.match(entryIssue(m, { ...s, reps }), /Повторения/)
  assert.equal(entryIssue(m, { ...s, kg: "1500", reps: "999" }), "")
  assert.equal(entryIssue({ ...m, id: "push" }, { ...s, kg: "0" }), "")
})
