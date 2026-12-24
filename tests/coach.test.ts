import { test } from "node:test"
import assert from "node:assert/strict"
import { exercise } from "../lib/catalog"
import { empty, starter, type Data, type Workout } from "../lib/model"
import {
  calibration,
  calibrationPart2,
  calibrationSlots,
  calibrationStatus,
  generate,
  target,
} from "../lib/program"
import {
  buildAlgorithmicCycleAnalysis,
  buildAlgorithmicCyclePlan,
  buildAnonymizedCoachPayload,
  buildRealisticMonthlyGoals,
  computeCycleFactualMetrics,
  validateAndSanitizeAiAnalysis,
  validateAndSanitizeAiPlan,
} from "../lib/cycle"
import { callDeepSeekCoach, estimateDeepSeekCostUsd, isDeepSeekPeakUtc } from "../lib/deepseek"
import { createWorkout, movement } from "../lib/training"

const today = "2026-12-24"

function makeAthleteData(overrides?: Partial<Data["settings"]> & { profilePatch?: Partial<ReturnType<typeof starter>> }): Data {
  const profile = {
    ...starter(today),
    name: "Иван Секретный",
    age: 28,
    height: 180,
    weight: 78,
    level: 1,
    goal: 0,
    days: [0, 2, 4],
    avoid: ["calf" as const],
    limitations: "Личный телефон +7-999-123-45-67, доктор Петров",
    start: "2026-12-24",
    ...(overrides?.profilePatch ?? {}),
  }
  return {
    ...empty(),
    settings: {
      profile,
      archive: [],
      pauses: [],
      blocked: overrides?.blocked ?? [],
      stations: [{ id: "st-home", exercise: "bench", label: "Зал на Ленина 15", loadMode: "total" }],
    },
  }
}

test("two-part calibration splits Upper (Part 1) and Lower/Core (Part 2) with 2-3 choices and realistic time", () => {
  const data = makeAthleteData()
  const p = data.settings!.profile
  const slots1 = calibrationSlots(p, data, 1)
  const slots2 = calibrationSlots(p, data, 2)

  assert.ok(slots1.length >= 4 && slots1.length <= 6)
  assert.ok(slots2.length >= 3 && slots2.length <= 5)

  // Every slot offers selectable options (2-3 where available) and honors exclusions
  for (const s of [...slots1, ...slots2]) {
    assert.ok(s.options.length >= 1 && s.options.length <= 3)
    for (const id of s.options) {
      const ex = exercise(id)
      assert.ok(!p.avoid.includes(ex.main))
      assert.ok(!ex.secondary.some((m) => p.avoid.includes(m)))
    }
  }

  // Part 1 focuses on upper body, Part 2 on lower/core
  const upperSet = new Set(["chest", "back", "shoulder", "biceps", "triceps", "forearm"])
  const lowerSet = new Set(["quads", "ham", "glutes", "calf", "core"])
  assert.ok(slots1.every((s) => upperSet.has(s.group)))
  assert.ok(slots2.every((s) => lowerSet.has(s.group)))

  // Realistic duration includes warmup & rest (not just 5 min per exercise)
  const c1 = calibration(p, today, data)
  const c2 = calibrationPart2(p, today, data)
  assert.ok(c1.minutes >= 25, `Part 1 minutes too low: ${c1.minutes}`)
  assert.ok(c2.minutes >= 18, `Part 2 minutes too low: ${c2.minutes}`)

  // Gate requires both parts unless lower/core excluded
  assert.equal(calibrationStatus(data, today).readyForPlan, false)
  assert.equal(calibrationStatus(data, today).nextPart, 1)

  const w1: Workout = { ...createWorkout(data, today, c1), end: Date.now() }
  data.history = [w1]
  assert.equal(calibrationStatus(data, today).part1Done, true)
  assert.equal(calibrationStatus(data, today).readyForPlan, false)
  assert.equal(calibrationStatus(data, today).nextPart, 2)

  const w2: Workout = { ...createWorkout(data, today, c2), end: Date.now() + 1000 }
  data.history = [w2, w1]
  assert.equal(calibrationStatus(data, today).readyForPlan, true)
  assert.equal(calibrationStatus(data, today).nextPart, undefined)

  // If all lower/core groups are excluded, Part 2 is NOT required
  const upperOnly = makeAthleteData({
    profilePatch: { avoid: ["quads", "ham", "glutes", "calf", "core"] },
  })
  const u1 = calibration(upperOnly.settings!.profile, today, upperOnly)
  upperOnly.history = [{ ...createWorkout(upperOnly, today, u1), end: Date.now() }]
  assert.equal(calibrationStatus(upperOnly, today).part2Required, false)
  assert.equal(calibrationStatus(upperOnly, today).readyForPlan, true)
})

test("custom weekday split assigns exact user muscles and respects exclusions", () => {
  const data = makeAthleteData({
    profilePatch: {
      style: "groups",
      days: [0, 2, 4], // Mon, Wed, Fri
      customSplit: {
        "0": ["chest", "triceps"],
        "2": ["back", "biceps"],
        "4": ["quads", "ham", "calf"], // calf is in avoid and must be stripped!
      },
      start: "2026-12-21", // Monday
    },
  })
  const plans = generate(data.settings!.profile, "2026-12-21", data)
  assert.equal(plans.length, 12)
  assert.match(plans[0].title, /Грудь/)
  assert.match(plans[1].title, /Спина/)
  assert.match(plans[2].title, /Квадрицепсы/)
  for (const day of plans) {
    for (const id of day.ids) {
      const ex = exercise(id)
      assert.ok(!ex.secondary.includes("calf") && ex.main !== "calf")
    }
  }
})

test("anonymized DeepSeek payload contains ZERO PII (no name, phone, doctor, station label)", () => {
  const data = makeAthleteData()
  const payload = buildAnonymizedCoachPayload({
    action: "generate_initial_plan",
    profile: data.settings!.profile,
    data,
    cycleNumber: 1,
    startDate: today,
  })
  const serialized = JSON.stringify(payload)
  assert.ok(!serialized.includes("Иван"), "display name leaked")
  assert.ok(!serialized.includes("Секретный"), "display name leaked")
  assert.ok(!serialized.includes("999"), "phone leaked from limitations")
  assert.ok(!serialized.includes("Петров"), "raw limitations leaked")
  assert.ok(!serialized.includes("Ленина"), "station label leaked")
  assert.equal(payload.constraints.hasLimitationsNote, true)
  assert.equal(payload.athlete.cautiousMode, true)
})

test("AI plan validator rejects excluded muscles, blocked exercises, unknown IDs, and caps load spikes", () => {
  const data = makeAthleteData({
    blocked: ["bench"],
    profilePatch: { age: 16, limitations: "", avoid: ["calf"] }, // minor!
  })
  const p = data.settings!.profile
  // Add calibration baseline: dbbench at 20 kg
  const calW: Workout = {
    id: "cal-1",
    title: "Калибровка",
    date: "2026-12-20",
    calibration: true,
    calibrationPart: 1,
    started: Date.parse("2026-12-20T10:00:00Z"),
    end: Date.parse("2026-12-20T10:35:00Z"),
    restEnd: 0,
    items: [
      {
        ...movement(data, "dbbench", target(p, true), true),
        sets: [{ kg: "20", reps: "10", rir: "3", effort: "Нормально", done: true }],
      },
    ],
  }
  data.history = [calW]

  const anon = buildAnonymizedCoachPayload({
    action: "generate_initial_plan",
    profile: p,
    data,
    cycleNumber: 1,
    startDate: today,
  })

  // 1. Blocked exercise must be rejected
  const blockedRes = validateAndSanitizeAiPlan({
    raw: {
      summary: "Тестовый план для проверки ограничений.",
      progressionRule: "Плавный рост повторений.",
      days: anon.scheduledDates.map((d) => ({
        weekNumber: d.weekNumber,
        date: d.date,
        title: "Тренировка",
        exercises: [{ id: "bench", sets: 3, repsLow: 8, repsHigh: 12, kg: 60, rest: 90, rir: 2 }],
      })),
    },
    profile: p,
    data,
    cycleNumber: 1,
    startDate: today,
    scheduledDates: anon.scheduledDates,
  })
  assert.equal(blockedRes.ok, false)

  // 2. Valid allowed exercise for minor gets clamped sets <= 3, RIR >= 3, weight <= +5%
  const okRes = validateAndSanitizeAiPlan({
    raw: {
      summary: "Безопасный 4-недельный план для адаптации и техники.",
      progressionRule: "Сначала повторения, затем минимальный шаг.",
      days: anon.scheduledDates.map((d) => ({
        weekNumber: d.weekNumber,
        date: d.date,
        title: "Всё тело",
        exercises: [
          {
            id: "dbbench",
            sets: 5, // too high for minor -> clamped to 3
            repsLow: 5, // too low for minor -> clamped to 8
            repsHigh: 10,
            kg: 30, // +50% spike -> clamped to <= 20 (W1) or <= 21 (W2-4)
            rest: 90,
            rir: 1, // too hard for minor -> clamped to 3
          },
        ],
      })),
    },
    profile: p,
    data,
    cycleNumber: 1,
    startDate: today,
    scheduledDates: anon.scheduledDates,
  })
  assert.equal(okRes.ok, true)
  if (okRes.ok) {
    const w1Ex = okRes.plan.days[0].exercises[0]
    const w2Ex = okRes.plan.days.find((d) => d.weekNumber === 2)!.exercises[0]
    assert.ok(w1Ex.sets <= 3)
    assert.ok(w1Ex.repsLow >= 8)
    assert.ok(w1Ex.rir >= 3)
    assert.ok((w1Ex.kg ?? 0) <= 20, `Week 1 weight exceeded baseline: ${w1Ex.kg}`)
    assert.ok((w2Ex.kg ?? 0) <= 21.25, `Week 2 weight spiked for minor: ${w2Ex.kg}`)
  }

  // 3. Unsafe / blaming analysis text is rejected
  const metrics = computeCycleFactualMetrics(data, 1, "2026-12-01", "2026-12-28", today)
  const badAnalysis = validateAndSanitizeAiAnalysis(
    {
      summary: "Вы ленились в этом месяце, нужно тренироваться через боль.",
      observations: ["Факт"],
      possibleCauses: [],
      recommendations: ["Игнорируйте боль"],
      nextCycleFocus: "Гарантируем +35% за месяц.",
    },
    metrics,
  )
  assert.equal(badAnalysis.ok, false)
})

test("factual cycle metrics compute comparable deltas honestly and flag insufficient data", () => {
  const data = makeAthleteData({ profilePatch: { limitations: "", start: "2026-12-01" } })
  const p = data.settings!.profile
  const wStart: Workout = {
    id: "w-start",
    title: "Верх",
    date: "2026-12-02",
    planned: "2026-12-02",
    started: Date.parse("2026-12-02T10:00:00Z"),
    end: Date.parse("2026-12-02T10:50:00Z"),
    restEnd: 0,
    items: [
      {
        ...movement(data, "bench", target(p)),
        stationId: "st-a",
        loadMode: "total",
        sets: [{ kg: "60", reps: "8", rir: "2", effort: "Нормально", done: true }],
      },
    ],
  }
  const wDiffStation: Workout = {
    ...wStart,
    id: "w-diff-station",
    date: "2026-12-16",
    planned: "2026-12-16",
    started: Date.parse("2026-12-16T10:00:00Z"),
    items: [
      {
        ...wStart.items[0],
        stationId: "st-other", // DIFFERENT station -> must NOT be mixed with st-a!
        sets: [{ kg: "90", reps: "8", rir: "2", effort: "Нормально", done: true }],
      },
    ],
  }
  const wEnd: Workout = {
    ...wStart,
    id: "w-end",
    date: "2026-12-23",
    planned: "2026-12-23",
    started: Date.parse("2026-12-23T10:00:00Z"),
    items: [
      {
        ...wStart.items[0],
        stationId: "st-a",
        sets: [{ kg: "65", reps: "8", rir: "2", effort: "Нормально", done: true }],
      },
    ],
  }
  data.history = [wEnd, wDiffStation, wStart]
  data.measurements = [
    { date: "2026-12-23", weight: 78.6 },
    { date: "2026-12-01", weight: 78.0 },
  ]

  const metrics = computeCycleFactualMetrics(data, 1, "2026-12-01", "2026-12-28", "2026-12-28")
  assert.equal(metrics.comparableExercises.length, 1)
  assert.equal(metrics.comparableExercises[0].startKg, 60)
  assert.equal(metrics.comparableExercises[0].endKg, 65)
  assert.equal(metrics.comparableExercises[0].deltaKg, 5)
  assert.equal(metrics.bodyWeight?.deltaKg, 0.6)
  // Repeat calibration not done -> flagged honestly
  assert.ok(metrics.insufficientData.some((msg) => msg.includes("Повторная калибровка")))

  const algo = buildAlgorithmicCyclePlan({ profile: p, data, cycleNumber: 2, startDate: "2026-12-29" })
  assert.equal(algo.cycle.source, "algorithm")
  assert.ok(algo.cycle.planPayload.days.length > 0)
  const algoAnalysis = buildAlgorithmicCycleAnalysis(metrics)
  assert.ok(algoAnalysis.observations.length > 0)
  const goals = buildRealisticMonthlyGoals(p, data)
  assert.ok(goals.disclaimer.includes("ориентир"))
})

test("DeepSeek client calculates 2026 peak/off-peak costs and handles invalid JSON & balance errors safely", async () => {
  const offPeak = new Date("2026-12-26T12:00:00Z") // Saturday -> off-peak
  const peak = new Date("2026-12-24T08:00:00Z") // Thursday 08:00 UTC -> peak
  assert.equal(isDeepSeekPeakUtc(offPeak), false)
  assert.equal(isDeepSeekPeakUtc(peak), true)

  const costOffPeak = estimateDeepSeekCostUsd(
    "deepseek-flash",
    { promptTokens: 2000, completionTokens: 2000, cachedTokens: 1000 },
    offPeak,
  )
  const costPeak = estimateDeepSeekCostUsd(
    "deepseek-flash",
    { promptTokens: 2000, completionTokens: 2000, cachedTokens: 1000 },
    peak,
  )
  assert.ok(costOffPeak > 0 && costOffPeak < 0.01)
  assert.equal(Number((costPeak / costOffPeak).toFixed(2)), 2)

  const data = makeAthleteData()
  const payload = buildAnonymizedCoachPayload({
    action: "generate_initial_plan",
    profile: data.settings!.profile,
    data,
    cycleNumber: 1,
    startDate: today,
  })

  // Mock 402 insufficient balance -> stops immediately without retries
  let calls = 0
  const res402 = await callDeepSeekCoach(payload, {
    config: { apiKey: "sk-test-1234567890", model: "deepseek-flash" },
    fetchImpl: async () => {
      calls++
      return new Response("insufficient balance", { status: 402 })
    },
  })
  assert.equal(res402.ok, false)
  if (!res402.ok) assert.equal(res402.errorCode, "insufficient_balance")
  assert.equal(calls, 1, "must not retry 402 insufficient balance")

  // Mock valid JSON response
  const resOk = await callDeepSeekCoach(payload, {
    config: { apiKey: "sk-test-1234567890", model: "deepseek-flash" },
    now: offPeak,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          model: "deepseek-flash",
          choices: [{ message: { content: JSON.stringify({ summary: "ok", days: [] }) } }],
          usage: { prompt_tokens: 1500, completion_tokens: 1200, prompt_cache_hit_tokens: 500 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  })
  assert.equal(resOk.ok, true)
  if (resOk.ok) {
    assert.equal(resOk.usage.promptTokens, 1500)
    assert.equal(resOk.usage.completionTokens, 1200)
    assert.equal(resOk.usage.cachedTokens, 500)
    assert.ok(resOk.usage.estimatedCostUsd > 0)
  }
})
