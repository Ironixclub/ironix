import { test } from "node:test"
import assert from "node:assert/strict"
import { exercise } from "../lib/catalog"
import { empty, isoInTimezone, starter, type Data, type Workout } from "../lib/model"
import { calibration, calibrationPart2, streak } from "../lib/program"
import {
  attendanceStats,
  buildMonthlyPlanSnapshot,
  calibrationComparison,
  measurementDynamics,
  muscleGroupStats,
} from "../lib/stats"
import { createWorkout, movement } from "../lib/training"
import { target } from "../lib/program"

const today = "2026-12-24"

function makeData(): Data {
  const profile = {
    ...starter(today),
    name: "Тест",
    age: 28,
    height: 176,
    weight: 74,
    days: [0, 2, 3, 5],
    avoid: ["calf" as const],
    variety: "balanced" as const,
    start: "2026-12-14",
    timezone: "Europe/Chisinau",
  }
  return {
    ...empty(),
    settings: { profile, archive: [], pauses: [] },
  }
}

test("calibration Part 1 and Part 2 never include excluded muscles", () => {
  const data = makeData()
  const p = data.settings!.profile
  const c1 = calibration(p, today, data)
  const c2 = calibrationPart2(p, today, data)
  assert.equal(c1.calibrationPart, 1)
  assert.equal(c2.calibrationPart, 2)
  for (const id of [...c1.ids, ...c2.ids]) {
    const ex = exercise(id)
    assert.ok(!p.avoid.includes(ex.main), `${id} main muscle excluded`)
    assert.ok(!ex.secondary.some((m) => p.avoid.includes(m)), `${id} secondary muscle excluded`)
  }
})

test("muscle stats, calibration comparison, measurement dynamics, and deduplicated streak", () => {
  const data = makeData()
  const p = data.settings!.profile

  const w1: Workout = {
    ...createWorkout(data, "2026-12-14", calibration(p, "2026-12-14", data)),
    id: "cal-1",
    started: Date.parse("2026-12-14T10:00:00Z"),
    end: Date.parse("2026-12-14T10:35:00Z"),
    items: [
      {
        ...movement(data, "bench", target(p, true), true),
        sets: [
          { kg: "40", reps: "10", rir: "3", effort: "Нормально", done: true },
          { kg: "40", reps: "10", rir: "3", effort: "Нормально", done: true },
        ],
      },
    ],
  }
  const w2: Workout = {
    ...createWorkout(data, "2026-12-17", calibrationPart2(p, "2026-12-17", data)),
    id: "cal-2",
    calibration: true,
    calibrationPart: 2,
    repeat: true,
    started: Date.parse("2026-12-17T10:00:00Z"),
    end: Date.parse("2026-12-17T10:30:00Z"),
    items: [
      {
        ...movement(data, "bench", target(p, true), true),
        sets: [{ kg: "45", reps: "10", rir: "3", effort: "Нормально", done: true }],
      },
    ],
  }
  // Duplicate planned workout ID / same planned date must not double-count streak
  const plannedA: Workout = {
    id: "wk-1",
    title: "Верх",
    date: "2026-12-23",
    planned: "2026-12-23",
    started: Date.parse("2026-12-23T10:00:00Z"),
    end: Date.parse("2026-12-23T10:45:00Z"),
    restEnd: 0,
    items: w2.items,
  }
  const plannedDup: Workout = { ...plannedA, id: "wk-1-dup" }
  data.history = [plannedA, plannedDup, w2, w1]
  data.measurements = [
    { date: "2026-12-24", weight: 73.2 },
    { date: "2026-12-14", weight: 74.0 },
  ]
  data.settings!.archive = []
  data.settings!.profile.start = "2026-12-23"

  const groups = muscleGroupStats(data.history)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].muscle, "chest")
  assert.equal(groups[0].sets, 5)
  assert.equal(groups[0].volume, 2150)

  const cmp = calibrationComparison(data.history)
  assert.equal(cmp.common.length, 1)
  assert.equal(cmp.common[0].part1Kg, 40)
  assert.equal(cmp.common[0].part2Kg, 45)
  assert.equal(cmp.common[0].deltaKg, 5)

  const dyn = measurementDynamics(data.measurements, "weight")
  assert.ok(dyn)
  assert.equal(dyn.delta, -0.8)

  const att = attendanceStats(data.history, today)
  assert.equal(att.days30d, 3)

  assert.equal(streak(data, today), 1)
  assert.match(isoInTimezone(new Date("2026-12-24T23:30:00Z"), "Europe/Chisinau"), /^2026-12-25$/)
})

test("monthly plan snapshot produces deterministic fingerprint and 4 weeks", () => {
  const data = makeData()
  const snap1 = buildMonthlyPlanSnapshot(data, today, "onboarding")
  const snap2 = buildMonthlyPlanSnapshot(data, today, "onboarding")
  assert.ok(snap1 && snap2)
  assert.equal(snap1.weeks.length, 4)
  assert.equal(snap1.fingerprint, snap2.fingerprint)
  assert.ok(snap1.days.length > 0)
  assert.ok(snap1.days.every((d) => d.exercises.length > 0))
})
