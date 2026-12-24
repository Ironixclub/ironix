import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { chromium } from "playwright"

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3033"
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "test-results"
const TEST_PASS = process.env.E2E_TEST_PASS
assert.ok(TEST_PASS, "Set E2E_TEST_PASS environment variable to run live Coach E2E tests")

function parseEnv(raw) {
  const out = {}
  for (const line of raw.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq > 0) out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim()
  }
  return out
}

const envLocal = parseEnv(await readFile(".env.local", "utf-8"))
const SUPABASE_URL = envLocal.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = envLocal.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
assert.ok(SUPABASE_URL && SUPABASE_KEY, "Missing Supabase env in .env.local")

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
    },
    body: JSON.stringify({ email, password }),
  })
  assert.equal(res.status, 200, `Auth failed for ${email}: ${res.status}`)
  return res.json()
}

async function main() {
  const authA = await signIn("test-athlete-a@ironix.club", TEST_PASS)
  const authB = await signIn("test-athlete-b@ironix.club", TEST_PASS)
  const tokenA = authA.access_token
  const tokenB = authB.access_token
  const userA = authA.user.id

  // 1. Check GET /api/coach status (never exposes key)
  const statusRes = await fetch(`${BASE_URL}/api/coach`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  })
  assert.equal(statusRes.status, 200)
  const statusJson = await statusRes.json()
  assert.equal("apiKey" in statusJson, false, "API key must never be exposed")
  console.log("COACH STATUS:", JSON.stringify(statusJson))

  // 2. Sync clean baseline profile + 2-part calibrations (Upper + Lower/Core) for Account A
  const today = "2026-12-24"
  const cal1 = {
    id: "coach-e2e-cal-1",
    title: "Калибровка · Часть 1 (Верх тела)",
    date: "2026-12-01",
    calibration: true,
    calibrationPart: 1,
    started: Date.parse("2026-12-01T10:00:00Z"),
    end: Date.parse("2026-12-01T10:34:00Z"),
    restEnd: 0,
    items: [
      {
        id: "bench",
        loadMode: "total",
        pain: false,
        stable: true,
        target: { sets: 2, low: 8, high: 12, rest: 90, rir: 3, recovery: true },
        sets: [
          { kg: "60", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 0 },
          { kg: "60", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 1 },
        ],
      },
      {
        id: "pulldown",
        loadMode: "machine_stack",
        pain: false,
        stable: true,
        target: { sets: 2, low: 8, high: 12, rest: 90, rir: 3, recovery: true },
        sets: [
          { kg: "50", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 0 },
          { kg: "50", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 1 },
        ],
      },
    ],
  }
  const cal2 = {
    id: "coach-e2e-cal-2",
    title: "Калибровка · Часть 2 (Низ и корпус)",
    date: "2026-12-03",
    calibration: true,
    calibrationPart: 2,
    started: Date.parse("2026-12-03T10:00:00Z"),
    end: Date.parse("2026-12-03T10:28:00Z"),
    restEnd: 0,
    items: [
      {
        id: "legs",
        loadMode: "machine_stack",
        pain: false,
        stable: true,
        target: { sets: 2, low: 8, high: 12, rest: 90, rir: 3, recovery: true },
        sets: [
          { kg: "100", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 0 },
          { kg: "100", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 1 },
        ],
      },
    ],
  }

  const syncRes = await fetch(`${BASE_URL}/api/sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      version: 2,
      owner: userA,
      today,
      timezone: "Europe/Chisinau",
      settings: {
        profile: {
          name: "Тест Атлет А",
          sex: "male",
          age: 28,
          height: 180,
          weight: 78.5,
          goal: 0,
          level: 1,
          days: [0, 2, 4],
          minutes: 60,
          style: "split",
          variety: "balanced",
          focus: ["chest", "back"],
          avoid: ["calf"],
          gear: Array.from({ length: 33 }, (_, i) => i),
          limitations: "",
          start: "2026-12-01",
          timezone: "Europe/Chisinau",
          aiConsent: true,
          aiConsentAt: new Date().toISOString(),
          barbellKg: 20,
        },
        needsCalibration: false,
        calibrationMode: "dedicated",
        archive: [],
        pauses: [],
      },
      workouts: [cal1, cal2],
      measurements: [
        { date: "2026-12-01", weight: 78.0 },
        { date: "2026-12-24", weight: 78.5 },
      ],
    }),
  })
  assert.equal(syncRes.status, 200, "Initial sync failed")

  // 3. Server-side Cycle 1 generation via POST /api/coach
  const idem1 = `e2e-cycle1-${Date.now()}`
  const gen1Res = await fetch(`${BASE_URL}/api/coach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      action: "generate_initial_plan",
      startDate: "2026-12-01",
      today,
      consentGranted: true,
      idempotencyKey: idem1,
    }),
  })
  assert.equal(gen1Res.status, 200, "Cycle 1 generation failed")
  const gen1 = await gen1Res.json()
  assert.equal(gen1.ok, true)
  assert.ok(gen1.cycle?.id, "Cycle 1 must be persisted in Supabase")
  assert.ok(gen1.cycle.planPayload.days.length >= 8, "Cycle 1 must span 4 weeks")
  console.log("CYCLE 1 RESULT:", JSON.stringify({
    source: gen1.source,
    modelUsed: gen1.modelUsed,
    fallbackReason: gen1.fallbackReason,
    days: gen1.cycle.planPayload.days.length,
    planVersion: gen1.cycle.planVersion,
    usage: gen1.usage,
    latencyMs: gen1.latencyMs,
  }))

  // 4. Idempotent replay must return cached: true at $0
  const replayRes = await fetch(`${BASE_URL}/api/coach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      action: "generate_initial_plan",
      startDate: "2026-12-01",
      today,
      consentGranted: true,
      idempotencyKey: idem1,
    }),
  })
  const replay = await replayRes.json()
  assert.equal(replay.cached, true, "Idempotent replay must return cached: true")

  // 5. Log real month workouts with manual weight/rep adjustments + repeat calibration (NO DeepSeek calls)
  const wMid = {
    id: "coach-e2e-wk-1",
    title: "Верх тела",
    date: "2026-12-14",
    planned: "2026-12-14",
    started: Date.parse("2026-12-14T10:00:00Z"),
    end: Date.parse("2026-12-14T10:50:00Z"),
    restEnd: 0,
    items: [
      {
        id: "bench",
        loadMode: "total",
        pain: false,
        stable: true,
        target: { sets: 3, low: 8, high: 12, rest: 90, rir: 2 },
        plan: [
          { kg: 60, reps: 10, source: "calibration", progression: "hold", reason: "План" },
          { kg: 60, reps: 10, source: "calibration", progression: "hold", reason: "План" },
        ],
        sets: [
          { kg: "62,5", reps: "10", rir: "2", effort: "Нормально", done: true, slot: 0 },
          { kg: "62,5", reps: "11", rir: "2", effort: "Нормально", done: true, slot: 1 },
        ],
      },
    ],
  }
  const wRepeat = {
    id: "coach-e2e-repeat-1",
    title: "Повторная калибровка",
    date: "2026-12-23",
    calibration: true,
    calibrationPart: 2,
    repeat: true,
    started: Date.parse("2026-12-23T10:00:00Z"),
    end: Date.parse("2026-12-23T10:25:00Z"),
    restEnd: 0,
    items: [
      {
        id: "bench",
        loadMode: "total",
        pain: false,
        stable: true,
        target: { sets: 2, low: 8, high: 12, rest: 90, rir: 3, recovery: true },
        sets: [
          { kg: "65", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 0 },
          { kg: "65", reps: "10", rir: "3", effort: "Нормально", done: true, slot: 1 },
        ],
      },
    ],
  }
  const syncMid = await fetch(`${BASE_URL}/api/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      version: 2,
      owner: userA,
      today,
      workouts: [wMid, wRepeat],
    }),
  })
  assert.equal(syncMid.status, 200)

  // 6. Simulate end of month -> combined analysis + Next Cycle generation
  const idem2 = `e2e-cycle2-${Date.now()}`
  const gen2Res = await fetch(`${BASE_URL}/api/coach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      action: "analyze_and_next_cycle",
      startDate: "2026-12-29",
      today: "2026-12-28",
      consentGranted: true,
      idempotencyKey: idem2,
    }),
  })
  assert.equal(gen2Res.status, 200, "End-of-month analysis + next cycle failed")
  const gen2 = await gen2Res.json()
  assert.equal(gen2.ok, true)
  assert.ok(gen2.report?.id, "Cycle report must be persisted in Supabase")
  assert.ok(gen2.cycle?.id, "Next cycle must be persisted in Supabase")
  assert.ok(gen2.report.factualMetrics.comparableExercises.some((c) => c.exerciseId === "bench" && c.deltaKg === 5))
  console.log("CYCLE 2 + REPORT RESULT:", JSON.stringify({
    source: gen2.source,
    modelUsed: gen2.modelUsed,
    fallbackReason: gen2.fallbackReason,
    cycleNumber: gen2.cycle.cycleNumber,
    reportComparableBench: gen2.report.factualMetrics.comparableExercises.find((c) => c.exerciseId === "bench"),
    usage: gen2.usage,
    latencyMs: gen2.latencyMs,
  }))

  // 7. Verify live RLS isolation on all 3 new tables via PostgREST as User B
  for (const tbl of ["training_cycles", "cycle_reports", "ai_usage_ledger"]) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=*`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${tokenB}` },
    })
    assert.equal(r.status, 200)
    const rows = await r.json()
    assert.equal(rows.length, 0, `RLS leak on ${tbl} for User B!`)
  }
  console.log("LIVE RLS CHECK PASSED: 0 rows leaked to User B across training_cycles, cycle_reports, ai_usage_ledger.")

  // 8. Real Mobile UI preview (390x844): Progress cycle report + Active barbell plate calculator
  const browser = await chromium.launch({ channel: "chrome", headless: true })
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()

    // Sign in via real UI
    await page.goto(BASE_URL, { waitUntil: "networkidle" })
    const loginTab = page.getByRole("button", { name: "Вход", exact: true })
    if (await loginTab.isVisible().catch(() => false)) {
      await loginTab.click()
    }
    await page.locator('input[name="email"]').fill("test-athlete-a@ironix.club")
    await page.locator('input[name="password"]').fill(TEST_PASS)
    await page.locator('form button.primary').click()
    await page.waitForSelector('nav [data-route="progress"]', { timeout: 20000 })

    // Open Progress tab -> verify monthly cycle & cycle report visible
    await page.locator('nav [data-route="progress"]').click()
    await page.waitForSelector('section[aria-label="Месячный цикл и цели"]', { timeout: 10000 })
    await page.screenshot({ path: `${SCREENSHOT_DIR}/coach-mobile-progress.png`, fullPage: false })

    // Open Workouts tab & start free workout with Barbell Bench Press to verify mathematical plate calculator
    await page.locator('nav [data-route="workouts"]').click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/coach-mobile-workouts.png`, fullPage: false })

    await page.getByRole("button", { name: "Начать свободную тренировку" }).click()
    await page.getByRole("button", { name: "Добавить", exact: true }).click()
    await page.getByPlaceholder("Поиск упражнений").fill("жим штанги лежа")
    await page.getByRole("button", { name: /Добавить Жим штанги лёжа/ }).click()
    await page.getByRole("button", { name: "Начать тренировку" }).click()
    await page.getByRole("button", { name: "Начать сейчас" }).click().catch(() => {})
    await page.waitForSelector('input[aria-label*="Вес"]', { timeout: 10000 })
    const kgInput = page.locator('input[aria-label*="Вес"]').first()
    await kgInput.fill("87,5")
    await page.waitForSelector('[aria-label="Расчёт блинов на штангу"]', { timeout: 5000 })
    const plateText = await page.locator('[aria-label="Расчёт блинов на штангу"]').textContent()
    assert.ok(plateText?.includes("25 + 5 + 2,5 + 1,25 кг"), `Unexpected plate text: ${plateText}`)
    await page.screenshot({ path: `${SCREENSHOT_DIR}/coach-mobile-plates.png`, fullPage: false })
    console.log("MOBILE UI VERIFIED: Progress cycles/report + Barbell plate calculator (87.5 kg = 25 + 5 + 2.5 + 1.25 kg per side).")
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
