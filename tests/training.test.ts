import gearArt from "../lib/gear-art.json"
import details from "../lib/movement-detail.json"
import atlas from "../lib/illustrations.json"
import { test } from "node:test"
import assert from "node:assert/strict"
import { add, starter, empty, type Workout, type Data } from "../lib/model"
import { gear, bodyweight, catalog, exercise, groups } from "../lib/catalog"
import {
  calibration,
  generate,
  formatChoice,
  exampleWeek,
  missedRecentPlan,
  repeatDue,
  repeatPlan,
  recoveryReason,
  streak,
  target,
} from "../lib/program"
import {
  autoPauseStaleDraft,
  correctSet,
  totals,
  createWorkout,
  fatiguePreview,
  validEntry,
  entryIssue,
  comparison,
  stepValue,
  remainingWorkoutMs,
  resizeWorkingSets,
  peak,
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
  assert.ok(first.ids.length >= 4 && first.ids.length <= 6)
  assert.equal(first.target.sets, 2)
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

test("equipment indices, image bounds and load units are stable", () => {
  assert.equal(gear[14], "Свой вес")
  assert.equal(new Set(Object.values(atlas)).size, catalog.length)
  for (const e of catalog) {
    const index = atlas[e.id as keyof typeof atlas]
    assert.ok(index >= 0 && index < 77, e.id)
    assert.ok(e.equipment.every((i) => gear[i]))
    if (e.equipment.some((i) => i >= 15)) assert.equal(bodyweight(e.id), false)
  }
})
test("rotations cover one to seven days and restrictions take precedence", () => {
  const data = fixture()
  for (let count = 1; count <= 7; count++) {
    const days = Array.from({ length: count }, (_, i) => i)
    const profiles = (["full", "split", "ppl", "groups", "auto"] as const).map((style) => ({
      ...athlete,
      style,
      days,
    }))
    const plans = profiles.map((p) => generate(p, today, data))
    for (const plan of plans) {
      assert.equal(plan.length, count * 4)
      if (count === 1) assert.equal(plan[0].title, "Всё тело")
    }
    if (count >= 4)
      assert.equal(
        new Set(plans.slice(0, 4).map((list) => JSON.stringify(list.map((d) => d.ids)))).size,
        4,
      )
  }
  const limited = { ...athlete, focus: ["chest" as const], avoid: ["chest" as const] }
  for (const plan of generate(limited, today, data))
    for (const id of plan.ids)
      assert.ok(![exercise(id).main, ...exercise(id).secondary].includes("chest"))
  assert.equal(target({ ...athlete, goal: 5 }).rir, 3)
})

test("warmups stay in volume without generating a working weight, PR or approval", () => {
  const w = logged(),
    m = w.items[0],
    data = fixture()
  data.history = [w]
  m.sets.unshift({ ...m.sets[0], kg: "60", warmup: true })
  assert.equal(peak(w, m.id), 50)
  assert.equal(total(w).volume, 2520)
  assert.equal(recommend(m, athlete).kg, 50)
  assert.equal(movement(data, m.id, m.target).sets[0].kg, "50")
  m.sets[1].warmup = true
  assert.equal(recommend(m, athlete).kg, undefined)
  m.sets.forEach((s) => (s.warmup = true))
  assert.equal(peak(w, m.id), 0)
  assert.equal(movement(data, m.id, m.target).sets[0].kg, "")
  assert.equal(stepValue("12,5", "kg", 1.25), "13,75")
  assert.equal(stepValue("999", "reps", 1), "999")
})

test("repeat comparison requires approval and invalidates corrections", () => {
  const data = fixture(),
    before = logged(add(today, -30))
  const p = { ...athlete, start: before.date, name: "Тест" }
  data.settings!.profile = p
  data.history = [before]
  assert.equal(repeatDue(data, today), true)
  const session = createWorkout(data, today, repeatPlan(p, today, data))
  session.started = before.started + 1
  assert.equal(session.planned, undefined)
  const m = session.items[0]
  assert.equal(m.sets[0].kg, "")
  for (const s of m.sets) Object.assign(s, { done: true, kg: "45", reps: "10", rir: "3" })
  m.stable = true
  data.history.unshift(session)
  assert.equal(repeatDue(data, today), false)
  assert.equal(comparison(data, session, m)?.eligible, true)
  assert.equal(movement(data, m.id, target(p)).sets[0].kg, "50")
  data.approvals.push({ exercise: m.id, kg: 45, workout: session.id, reference: before.id })
  assert.equal(movement(data, m.id, target(p)).sets[0].kg, "45")
  assert.equal(movement(data, m.id, target(p)).plan![0].source, "review")
  data.history[0] = correctSet(session, m.id, 0, "55", "10")
  assert.equal(movement(data, m.id, target(p)).sets[0].kg, "50")
  assert.equal(data.settings!.profile.start, before.date)
})
test("fatigue, a break and rest days do not enable approved increases", () => {
  const data = fixture(),
    w = logged(add(today, -10))
  data.history = [w]
  data.approvals = [{ exercise: "bench", kg: 52, workout: w.id }]
  assert.ok(recoveryReason(data, today))
  const plan = generate(athlete, today, data)[0]
  assert.equal(plan.target.rir, 3)
  const light = createWorkout(data, today, plan, true)
  assert.equal(light.items[0].sets.length, 1)
  assert.equal(light.items[0].sets[0].kg, "50")
  assert.equal(recommend(light.items[0], athlete).kg, undefined)
  assert.equal(data.settings?.profile, athlete)
  data.history = [logged()]
  data.settings!.restDays = [add(today, 2)]
  assert.equal(streak(data, add(today, 3)), 1)
})

test("scheduled recovery with a single machine is not a missed session", () => {
  const data = fixture()
  const p = { ...athlete, name: "Тест", gear: [15], days: [0, 1, 2, 3, 4, 5, 6] }
  data.settings!.profile = p
  const day = generate(p, today, data)[0]
  const w = createWorkout(data, today, day)
  Object.assign(w.items[0].sets[0], { done: true, kg: "12", reps: "10" })
  data.history = [w]
  const plan = generate(p, add(today, 2), data)
  assert.equal(plan[1].ids.length, 0)
  assert.ok(plan[2].ids.length)
  assert.equal(streak(data, add(today, 2)), 1)
  assert.equal(recoveryReason(data, add(today, 2)), "")
  assert.equal(streak(data, add(today, 3)), 0)
})
test("goals keep their numeric meaning and equipment increments cap recommendations", () => {
  const data = fixture()
  const plans = [0, 1, 2, 3, 4, 5].map(
    (goal) => generate({ ...athlete, name: "Тест", days: [2], goal, focus: ["back"] }, today, data)[0],
  )
  assert.equal(plans[1].target.high, 8)
  assert.equal(plans[4].target.high, 12)
  assert.equal(plans[5].target.sets, 2)
  assert.ok(plans.every((plan) => plan.title === "Всё тело" && plan.ids.length >= 2))
  const m = logged().items[0]
  m.kgStep = 5
  assert.equal(recommend(m, athlete).kg, undefined)
  m.kgStep = 2.5
  assert.equal(recommend(m, athlete).kg, 50)
})

test("goals are per working set and independent of recorded outcomes", () => {
  const data = fixture()
  const previous = logged(add(today, -2))
  const m = previous.items[0]
  for (const [i, kg] of ["20", "17,5", "15"].entries())
    Object.assign(m.sets[i], { kg, reps: String(9 + i), rir: "3", effort: "Умеренно" })
  m.sets.unshift({ ...m.sets[0], kg: "5", warmup: true })
  data.history = [previous]
  const current = movement(data, m.id, target(athlete))
  assert.deepEqual(
    current.plan!.map((g) => [g.kg, g.reps, g.previous?.reps, g.progression]),
    [
      [20, 10, "9", "reps"],
      [17.5, 11, "10", "reps"],
      [15, 12, "11", "reps"],
    ],
  )
  const snapshot = structuredClone(current.plan)
  const w = { ...logged(), started: previous.started + 1, items: [current] }
  assert.equal(total(w).volume, 0)
  assert.equal(peak(w, m.id), 0)
  Object.assign(current.sets[0], { done: true, reps: "8" })
  assert.equal(total(w).volume, 160)
  assert.deepEqual(current.plan, snapshot)
  const corrected = correctSet(w, m.id, 0, "22,5", "8")
  assert.deepEqual(corrected.items[0].plan, snapshot)
  assert.equal(total(corrected).volume, 180)
  data.history.unshift(corrected)
  const next = movement(data, m.id, target(athlete))
  assert.equal(next.plan![0].previous?.kg, "22,5")
  assert.equal(next.plan![0].kg, 20)
  assert.equal(next.plan![0].progression, "blocked")
  assert.equal(recommend(corrected.items[0], athlete).kg, undefined)
})
test("new, unknown-unit, calibrated and blocked movements use distinct sources", () => {
  const data = fixture(),
    t = target(athlete)
  const first = movement(data, "curl", t)
  assert.equal(first.plan!.length, t.sets)
  assert.equal(first.plan![0].kg, undefined)
  assert.equal(first.plan![0].reps, t.low)
  const w = logged()
  w.items = [first]
  w.calibration = true
  Object.assign(first.sets[0], { done: true, kg: "12,5", reps: "9" })
  data.history = [w]
  assert.equal(movement(data, "bench", t).plan![0].kg, undefined)
  const calibrated = movement(data, "curl", t)
  assert.equal(calibrated.plan![0].source, "calibration")
  assert.equal(calibrated.plan![0].kg, 12.5)
  assert.equal(calibrated.plan![0].reps, 9)
  assert.equal(calibrated.plan![0].progression, "blocked")
  data.settings!.blocked = ["curl"]
  assert.equal(movement(data, "curl", t).plan![0].kg, undefined)
  data.settings!.blocked = []
  delete first.perDumbbell
  delete first.plan
  first.sets.forEach((s) => delete s.slot)
  const legacy = movement(data, "curl", t)
  assert.equal(legacy.plan![0].source, "first")
  assert.equal(legacy.plan![0].previous, undefined)
  assert.equal(legacy.plan![0].kg, undefined)
  assert.equal(first.sets[0].kg, "12,5")
})
test("confirmed weight changes reset repetitions, an excessive step never applies", () => {
  const data = fixture(),
    t = target(athlete),
    w = logged()
  const m = w.items[0]
  data.history = [w]
  m.kgStep = 2.5
  assert.equal(movement(data, m.id, t).plan![0].kg, 50)
  data.approvals = [{ exercise: m.id, workout: w.id, kg: 52.5 }]
  const approved = movement(data, m.id, t)
  assert.ok(
    approved.plan!.every((g) => g.kg === 52.5 && g.reps === t.low && g.progression === "approved"),
  )
  m.kgStep = 5
  data.approvals[0].kg = 55
  assert.ok(movement(data, m.id, t).plan!.every((g) => g.kg === 50))
})
test("missing evidence, hard or incomplete work and lighter days block rep progression", () => {
  for (const condition of [
    "hard",
    "light",
    "rir",
    "technique",
    "unfinished",
    "miss",
    "beginner",
    "minor",
    "break",
    "limits",
  ]) {
    const data = fixture(),
      w = logged(),
      m = w.items[0]
    data.history = [w]
    const p = { ...athlete }
    data.settings!.profile = p
    m.sets.forEach((s) => Object.assign(s, { reps: "10", rir: "3" }))
    if (condition === "hard") m.sets[0].effort = "Тяжело"
    if (condition === "light") w.light = true
    if (condition === "rir") m.sets[0].rir = ""
    if (condition === "technique") m.stable = false
    if (condition === "unfinished") m.sets[2].done = false
    if (condition === "miss") m.plan![0].reps = 11
    if (condition === "beginner") p.level = 0
    if (condition === "minor") p.age = 16
    if (condition === "limits") p.limitations = "Ограничение"
    const next = movement(data, m.id, target(p, condition === "break"))
    assert.ok(
      next.plan!.every((g) => g.progression === "blocked" && g.reps <= 10 && g.kg === 50),
      condition,
    )
    if (condition === "hard") assert.equal(next.target.sets, 2)
    if (["hard", "light", "break"].includes(condition)) assert.equal(next.plan![0].reps, 8)
  }
})

test("resizing preserves completed work, warmups, original targets and unique plan slots", () => {
  const m = logged().items[0]
  const plan = structuredClone(m.plan)
  m.sets[2].done = false
  m.sets.unshift({ ...m.sets[0], warmup: true, slot: undefined })
  const facts = m.sets.filter((s) => s.done)
  m.sets = resizeWorkingSets(m, 1)
  assert.deepEqual(m.sets, facts)
  m.sets = resizeWorkingSets(m, 4)
  assert.deepEqual(
    m.sets.filter((s) => s.done),
    facts,
  )
  assert.deepEqual(
    m.sets.filter((s) => !s.warmup).map((s) => s.slot),
    [0, 1, 2, undefined],
  )
  assert.deepEqual(m.plan, plan)
  assert.equal(recommend(m, athlete).kg, undefined)
})

test("extra unplanned 30 kg after a shortened 20/20 session never authorizes 20/20/30", () => {
  const data = fixture()
  const start = "2026-12-15"
  const p = {
    ...athlete,
    name: "Тест",
    style: "full" as const,
    goal: 0,
    days: [1, 4],
    start,
    gear: [1, 2, 3, 8],
    level: 1,
  }
  data.settings!.profile = p
  const session = (date: string) => {
    const plan = generate(p, date, data).find((x) => x.date === date)!
    assert.ok(plan.ids.includes("bench"))
    const w = createWorkout(data, date, plan)
    w.started = Date.parse(date)
    return w
  }
  const finish = (w: Workout, loads: number[], hard = false) => {
    const m = w.items.find((x) => x.id === "bench")!
    m.sets.forEach((s, i) =>
      Object.assign(s, {
        kg: String(loads[i]),
        done: true,
        reps: "10",
        rir: hard ? "1" : "3",
        effort: hard ? "Тяжело" : "Умеренно",
      }),
    )
    w.items = [m]
    w.end = w.started + 1000
    data.history.unshift(w)
  }
  finish(session(start), [20, 20, 20], true)
  const second = session(add(start, 3)),
    m = second.items.find((x) => x.id === "bench")!
  assert.deepEqual(
    m.plan!.map((g) => g.kg),
    [20, 20],
  )
  m.sets = resizeWorkingSets(m, 3)
  assert.equal(m.sets[2].slot, undefined)
  finish(second, [20, 20, 30])
  const next = session(add(start, 7)).items.find((x) => x.id === "bench")!
  assert.equal(m.sets[2].kg, "30")
  assert.deepEqual(data.approvals, [])
  assert.deepEqual(
    next.plan!.map((g) => g.kg),
    [20, 20, 20],
  )
  assert.equal(next.plan![2].previous?.kg, "30")
  assert.match(next.plan![2].reason, /превышение|дополнительн/i)
})

test("an extra after warmup, corrections and skipped slots cannot promote a personal record", () => {
  const data = fixture(),
    w = logged(),
    m = w.items[0]
  data.history = [w]
  m.plan!.forEach((g, i) => {
    g.kg = [25, 22, 20][i]
    m.sets[i].kg = String(g.kg)
  })
  m.sets[1].done = false
  m.sets.unshift({ ...m.sets[0], warmup: true, kg: "7", slot: undefined })
  m.sets = resizeWorkingSets(m, 5)
  Object.assign(m.sets[4], { done: true, kg: "35" })
  m.sets = resizeWorkingSets(m, 3)
  m.sets = resizeWorkingSets(m, 5)
  assert.equal(m.sets.at(-1)?.kg, "20")
  data.history[0] = correctSet(
    w,
    m.id,
    m.sets.findIndex((s) => s.slot === 2),
    "30",
    "12",
  )
  const next = movement(data, m.id, { ...target(athlete), sets: 4 })
  assert.deepEqual(
    next.plan!.map((g) => g.kg),
    [25, 22, 20, 20],
  )
  assert.equal(next.plan![1].previous, undefined)
  assert.equal(next.plan![2].previous?.kg, "30")
  assert.equal(recommend(m, athlete).kg, undefined)
})
test("legacy extras are capped, orphaned extras cannot set a first weight", () => {
  const data = fixture(),
    w = logged(),
    m = w.items[0]
  data.history = [w]
  delete m.plan
  m.sets.forEach((s) => delete s.slot)
  m.target = { ...m.target, sets: 2 }
  m.sets[2].kg = "80"
  assert.deepEqual(
    movement(data, m.id, target(athlete)).plan!.map((g) => g.kg),
    [50, 50, 50],
  )
  m.sets[0].done = false
  m.sets[1].done = false
  assert.ok(movement(data, m.id, target(athlete)).plan!.every((g) => g.kg === undefined))
})
test("returning from a shorter light session restores comparable individual slots", () => {
  const data = fixture(),
    w = logged(),
    m = w.items[0]
  m.sets.forEach((s, i) => (s.kg = String([25, 20, 18][i])))
  data.history = [w]
  const short = movement(data, m.id, { ...target(athlete), sets: 2, rir: 3 })
  short.sets.forEach((s) => (s.done = true))
  data.history.unshift({ ...logged(), started: w.started + 1, light: true, items: [short] })
  assert.deepEqual(
    movement(data, m.id, target(athlete)).plan!.map((g) => g.kg),
    [25, 20, 18],
  )
})

test("independent gear and movement atlases cover stable indices and dedicated poses", () => {
  assert.equal(gear.length, 33)
  assert.equal(catalog.length, 69)
  gear.forEach((_, i) =>
    assert.deepEqual(
      gearArt[String(i) as keyof typeof gearArt],
      i === 2 ? ["gear-machines", 18] : i < 15 ? ["gear", i] : ["gear-machines", i - 15],
    ),
  )
  assert.deepEqual(details, {
    dbrow: 0,
    kick: 1,
    dbcalf: 2,
    resist: 3,
    fist: 4,
    dbbench: 5,
    bench: 6,
    "incline-bench-press": 7,
    barcurl: 8,
    floor: 9,
  })
  for (const id of Object.keys(details)) assert.ok(catalog.some((e) => e.id === id))
})

test("fatigue preview matches 1–4 prescribed sets, respects difficult sessions and defers increases", () => {
  const data = fixture(),
    w = logged(add(today, -3))
  data.history = [w]
  data.settings!.profile = { ...athlete, start: today }
  data.approvals = [{ exercise: "bench", workout: w.id, kg: 52 }]
  const untouched = structuredClone(data)
  for (const sets of [1, 2, 3, 4]) {
    const plan = {
      title: "Тест",
      minutes: 45,
      date: today,
      ids: ["bench"],
      target: { ...target(athlete), sets },
    }
    const light = createWorkout(data, today, plan, true).items[0]
    const normal = createWorkout(data, today, plan).items[0]
    const n = Math.max(sets - 1, 1)
    assert.equal(light.sets.length, n)
    assert.ok(fatiguePreview(data, today, plan).includes(String(n)))
    assert.ok(
      light.target.rir >= 3 &&
        light.plan!.every(
          (g, i) => g.kg === 50 && g.reps <= normal.plan![i].reps && g.progression === "blocked",
        ),
    )
  }
  assert.deepEqual(data, untouched)
  w.items[0].sets[0].effort = "Тяжело"
  const plan = { title: "Тест", minutes: 45, date: today, ids: ["bench"], target: target(athlete) }
  assert.equal(createWorkout(data, today, plan, true).items[0].sets.length, 2)
  data.settings!.blocked = ["bench"]
  assert.equal(createWorkout(data, today, plan).items.length, 0)
})

test("auto re-evaluates schedule, explicit rotations survive equipment conflicts", () => {
  const data = fixture(),
    p = { ...athlete, style: "auto" as const, name: "Тест", days: [0, 2, 4], start: today }
  assert.equal(formatChoice(p, data).style, "split")
  assert.equal(formatChoice({ ...p, days: [0] }, data).style, "full")
  const manual = { ...p, style: "ppl" as const }
  assert.equal(formatChoice(manual, data).style, "ppl")
  const limited = { ...manual, gear: [15] }
  assert.match(formatChoice(limited, data).warning, /оборудования/)
  assert.equal(formatChoice(limited, data).style, "full")
  assert.equal(limited.style, "ppl")
  assert.equal(exampleWeek("auto", p, data, today).split("  /  ").length, 3)
  assert.ok(exampleWeek("ppl", manual, data, today).includes(generate(manual, today, data)[0].title))
})

test("a legacy log with no prescribed loads cannot supersede an earlier compatible plan", () => {
  const data = fixture(),
    prior = logged(),
    legacy = logged(),
    old = legacy.items[0]
  legacy.started = prior.started + 1
  prior.items[0].sets.forEach((s, i) => (s.kg = String([20, 18, 16][i])))
  delete old.plan
  old.sets.forEach((s) => {
    delete s.slot
    s.kg = "30"
  })
  data.history = [legacy, prior]
  assert.equal(recommend(old, athlete).kg, undefined)
  assert.deepEqual(
    movement(data, old.id, target(athlete)).plan!.map((g) => g.kg),
    [20, 18, 16],
  )
  assert.ok(old.sets.every((s) => s.kg === "30"))
})
test("a break never increases a single prescribed set or strength repetitions", () => {
  const data = fixture()
  data.history = [logged(add(today, -12))]
  const t = { ...target({ ...athlete, goal: 1 }), sets: 1 }
  const plan = { ids: ["bench"], title: "Тест", date: today, target: t, minutes: 30 }
  const m = createWorkout(data, today, plan, true).items[0]
  assert.equal(m.sets.length, 1)
  assert.ok(m.plan![0].reps <= t.low && m.target.rir >= 3)
})

import {
  elapsedWorkoutMs,
  pauseWorkout,
  resumeWorkout,
  switchMovementStation,
  undoCompletedSet,
  nextWorkoutAction,
} from "../lib/training"
import { diagnoseConstraints, secondaryExcluded } from "../lib/program"
import { hasConfiguredPlan } from "../lib/model"
import { resolveExerciseMedia, exerciseMediaSchema } from "../lib/media"

test("hasConfiguredPlan rejects unconfigured starter profile and accepts valid profile", () => {
  assert.equal(hasConfiguredPlan(empty()), false)
  assert.equal(
    hasConfiguredPlan({ ...empty(), settings: { profile: starter(today), pauses: [], archive: [] } }),
    false,
  )
  const validProfile = { ...starter(today), name: "Иван", age: 28, height: 180, weight: 78 }
  assert.equal(
    hasConfiguredPlan({ ...empty(), settings: { profile: validProfile, pauses: [], archive: [] } }),
    true,
  )
})

test("station and load mode isolate baselines, PRs, approvals and mid-session swaps", () => {
  const data = fixture()
  data.settings!.stations = [
    { id: "st-a", exercise: "machine", label: "Тренажёр №1", loadMode: "machine_stack", kgStep: 2.5 },
    { id: "st-b", exercise: "machine", label: "Тренажёр №2", loadMode: "machine_stack", kgStep: 5 },
  ]
  const wA = createWorkout(data, add(today, -2))
  const mA = movement(data, "machine", target(athlete), false, { stationId: "st-a" })
  mA.stable = true
  mA.sets.forEach((s) => Object.assign(s, { done: true, kg: "50", reps: "12", rir: "2" }))
  wA.items = [mA]
  data.history = [wA]
  data.approvals.push({
    workout: wA.id,
    exercise: "machine",
    kg: 52.5,
    stationId: "st-a",
    loadMode: "machine_stack",
  })

  // Same station gets approved weight
  assert.equal(
    movement(data, "machine", target(athlete), false, { stationId: "st-a" }).sets[0].kg,
    "52.5",
  )
  // Different station or general NEVER inherits Station A weight or approval
  assert.equal(movement(data, "machine", target(athlete), false, { stationId: "st-b" }).sets[0].kg, "")
  assert.equal(movement(data, "machine", target(athlete)).sets[0].kg, "")

  // Renaming Station A preserves history and baseline
  data.settings!.stations[0].label = "Тренажёр №1 (угол)"
  assert.equal(
    movement(data, "machine", target(athlete), false, { stationId: "st-a" }).stationLabel,
    "Тренажёр №1 (угол)",
  )
  assert.equal(
    movement(data, "machine", target(athlete), false, { stationId: "st-a" }).sets[0].kg,
    "52.5",
  )

  // Different load mode on same exercise does not mix history
  const wPair = createWorkout(data, add(today, -3))
  const mPair = movement(data, "dbbench", target(athlete), false, { loadMode: "per_dumbbell" })
  mPair.sets.forEach((s) => Object.assign(s, { done: true, kg: "15", reps: "10" }))
  wPair.items = [mPair]
  data.history.push(wPair)
  assert.equal(movement(data, "dbbench", target(athlete), false, { loadMode: "total" }).sets[0].kg, "")
  assert.equal(
    movement(data, "dbbench", target(athlete), false, { loadMode: "per_dumbbell" }).sets[0].kg,
    "15",
  )

  // Switching station mid-session after logging a set preserves completed set and inserts blank new station
  const active = createWorkout(data, today)
  const current = movement(data, "machine", target(athlete), false, { stationId: "st-a" })
  Object.assign(current.sets[0], { done: true, kg: "50", reps: "12" })
  active.items = [current]
  const switched = switchMovementStation(data, active, 0, { stationId: "st-b" })
  assert.equal(switched.items.length, 2)
  assert.equal(switched.nextIndex, 1)
  assert.equal(switched.items[0].stationId, "st-a")
  assert.equal(switched.items[0].sets.length, 1)
  assert.equal(switched.items[1].stationId, "st-b")
  assert.equal(switched.items[1].sets[0].kg, "")

  // Correcting Station A by item index invalidates its approval without touching Station B
  const edited = correctSet({ ...active, items: switched.items }, 0, 0, "45", "10")
  assert.equal(edited.items[0].revised, true)
  assert.equal(edited.items[0].sets[0].kg, "45")
  assert.equal(edited.items[1].revised, undefined)
})

test("session pause excludes paused time and preserves rest countdown", () => {
  const start = 1_000_000
  const w = { ...createWorkout(fixture(), today), started: start, restEnd: start + 90_000 }
  assert.equal(elapsedWorkoutMs(w, start + 60_000), 60_000)

  const paused = pauseWorkout(w, start + 60_000)
  assert.equal(paused.pausedAt, start + 60_000)
  assert.equal(paused.restEnd, 0)
  assert.equal(paused.restPausedMs, 30_000)
  assert.equal(elapsedWorkoutMs(paused, start + 300_000), 60_000)

  const resumed = resumeWorkout(paused, start + 180_000)
  assert.equal(resumed.pausedAt, undefined)
  assert.equal(resumed.pausedMs, 120_000)
  assert.equal(resumed.restEnd, start + 210_000)
  assert.equal(elapsedWorkoutMs(resumed, start + 240_000), 120_000)
  assert.equal(total({ ...resumed, end: start + 240_000 }).ms, 120_000)
})

test("undo resets completed set and decline keeps weight without approval", () => {
  const w = logged()
  const undone = undoCompletedSet(w.items[0], 0)
  assert.equal(undone.sets[0].done, false)
  assert.equal(undone.sets[0].rir, "")
  assert.equal(undone.stable, false)

  // Without approval, next session keeps same weight (no silent increase)
  const data = fixture()
  data.history = [w]
  assert.equal(nextWorkoutAction(w, data).kind, "progress")
  assert.equal(movement(data, "bench", target(athlete)).sets[0].kg, "50")
  assert.equal(data.approvals.length, 0)
})

test("priorities apply across goals, leg exclusion/restoration and future overrides preserve history", () => {
  const avoid: import("../lib/catalog").Muscle[] = ["quads", "ham", "glutes", "calf"]
  const p = { ...athlete, goal: 0, focus: ["back" as const], avoid }
  const data = fixture()
  const withoutLegs = generate(p, today, data)
  for (const day of withoutLegs) {
    for (const id of day.ids) {
      const ex = exercise(id)
      assert.ok(![ex.main, ...ex.secondary].some((g) => p.avoid.includes(g)))
    }
  }
  assert.ok(secondaryExcluded("bench", ["triceps"]).includes("triceps"))

  const restored = generate({ ...p, avoid: [] }, today, data)
  assert.ok(
    restored.some((d) => d.ids.some((id) => ["quads", "ham", "glutes"].includes(exercise(id).main))),
  )

  // Priorities influence general hypertrophy goal (goal 0), not just goal 4
  assert.ok(withoutLegs[0].ids.some((id) => exercise(id).main === "back"))

  // Conflict diagnosis provides concrete fix when gear/exclusions block schedule
  const impossible = diagnoseConstraints({ ...p, gear: [14], style: "ppl" }, data)
  assert.ok(impossible.length > 0)
  assert.ok(impossible.some((f) => f.action === "switch_full" || f.action === "clear_avoid"))

  // Future plan override does not alter completed history
  const done = logged(today)
  data.history = [done]
  const nextDate = withoutLegs.find((d) => d.date > today)!.date
  data.settings!.planOverrides = { [nextDate]: { ids: ["pulldown", "curl"] } }
  const updated = generate(p, today, data)
  assert.deepEqual(updated.find((d) => d.date === nextDate)!.ids, ["pulldown", "curl"])
  assert.deepEqual(data.history[0].items[0].id, "bench")
})

test("media contract validates schema and safely falls back offline for all 69 exercises", () => {
  for (const ex of catalog) {
    const res = resolveExerciseMedia(ex)
    assert.equal(res.kind, "fallback")
    assert.equal(res.fallback.exerciseId, ex.id)
  }
  const unverified = {
    type: "image" as const,
    url: "https://example.com/pose.jpg",
    author: "Test Author",
    license: "CC0",
    altText: "Демонстрация",
    reviewStatus: "unverified" as const,
    fallback: { kind: "atlas" as const, exerciseId: "bench", note: "Fallback" },
  }
  assert.ok(exerciseMediaSchema.safeParse(unverified).success)
  assert.equal(resolveExerciseMedia({ id: "bench", media: unverified }).kind, "fallback")
  const approved = { ...unverified, reviewStatus: "approved" as const }
  assert.equal(resolveExerciseMedia({ id: "bench", media: approved }).kind, "media")
})

test("each motion has a local poster, video and original offline atlas", async () => {
  const { demonstration } = await import("../lib/media")
  const { statSync } = await import("node:fs")
  const ready = []
  for (const ex of catalog) {
    const res = demonstration(ex)
    if (res.kind === "fallback") continue
    assert.equal(res.media.fallback.exerciseId, ex.id)
    assert.ok(exerciseMediaSchema.safeParse(res.media).success)
    assert.equal(res.media.reviewStatus, "reviewed")
    assert.ok(statSync("public" + res.media.poster).size > 500)
    assert.ok(statSync("public" + res.media.url).size > 10000)
    ready.push(ex.id)
  }
  assert.deepEqual(
    ready.sort(),
    [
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
    ].sort(),
  )
})

test("stale unfinished workout auto-pauses instead of accumulating multi-day hours, and dual timers track remaining time", () => {
  const data = fixture()
  const plan = generate(athlete, today, data)[0]
  const w = createWorkout(data, today, plan, false, 60)
  assert.equal(w.plannedMinutes, 60)
  const tenMinLater = w.started + 10 * 60000
  assert.equal(elapsedWorkoutMs(w, tenMinLater), 10 * 60000)
  assert.equal(remainingWorkoutMs(w, tenMinLater), 50 * 60000)

  // Simulate closing the app at +12 min and returning 52 hours later
  const activeUntil = w.started + 12 * 60000
  const abandoned = { ...w, lastActiveAt: activeUntil }
  const twoDaysLater = w.started + 52 * 3600000
  const paused = autoPauseStaleDraft(abandoned, add(today, 2), twoDaysLater)
  assert.equal(paused.autoPaused, true)
  assert.equal(paused.pausedAt, activeUntil)
  assert.equal(elapsedWorkoutMs(paused, twoDaysLater), 12 * 60000)

  // Resuming continues cleanly from 12 min
  const resumed = resumeWorkout(paused, twoDaysLater)
  assert.equal(resumed.autoPaused, undefined)
  assert.equal(elapsedWorkoutMs(resumed, twoDaysLater + 3 * 60000), 15 * 60000)
  assert.equal(remainingWorkoutMs(resumed, twoDaysLater + 3 * 60000), 45 * 60000)
})

test("rescheduling a missed workout moves the slot, preserves exercises, and protects streak", () => {
  const friday = "2026-12-18"
  const saturday = "2026-12-19"
  const p = { ...athlete, start: "2026-12-14", days: [0, 2, 4] } // Mon, Wed, Fri
  const data: Data = {
    settings: { profile: p, archive: [], pauses: [] },
    history: [logged("2026-12-16"), logged("2026-12-14")],
    measurements: [],
    approvals: [],
  }
  const missed = missedRecentPlan(data, saturday)
  assert.ok(missed)
  assert.equal(missed.date, friday)

  // Move Friday's session to Saturday
  data.settings!.rescheduled = { [friday]: saturday }
  const block = generate(p, saturday, data)
  const moved = block.find((d) => d.date === saturday)
  assert.ok(moved)
  assert.equal(moved.originalDate, friday)
  assert.deepEqual(moved.ids, missed.ids)
  assert.equal(missedRecentPlan(data, saturday), undefined)
  // Moving Friday to Saturday preserves streak (no miss on Friday)
  assert.equal(streak(data, saturday), 2)
  assert.equal(recoveryReason(data, saturday), "")
  // Completing the moved session on Saturday advances streak to 3
  data.history.unshift(logged(saturday))
  assert.equal(streak(data, saturday), 3)
})

test("onboarding choices (goal, level, days, focus, gear, minutes, format) all affect the generated program", () => {
  const data = fixture()
  const base = { ...athlete, name: "Тест", days: [0, 2, 4], minutes: 60 }
  const strength = generate({ ...base, goal: 1, level: 1 }, today, data)[0]
  const hypertrophy = generate({ ...base, goal: 0, level: 1 }, today, data)[0]
  assert.notEqual(strength.target.low, hypertrophy.target.low)

  const beginner = generate({ ...base, level: 0 }, today, data)[0]
  const advanced = generate({ ...base, level: 2 }, today, data)[0]
  assert.notEqual(beginner.target.sets, advanced.target.sets)

  const chestFocus = generate({ ...base, focus: ["chest"] }, today, data)[0]
  const backFocus = generate({ ...base, focus: ["back"] }, today, data)[0]
  assert.notDeepEqual(chestFocus.ids, backFocus.ids)

  const bwOnly = generate({ ...base, gear: [14] }, today, data)[0]
  assert.ok(bwOnly.ids.every((id) => exercise(id).equipment.includes(14)))

  const shortSess = generate({ ...base, minutes: 30 }, today, data)[0]
  const longSess = generate({ ...base, minutes: 90 }, today, data)[0]
  assert.ok(shortSess.ids.length < longSess.ids.length)
})
