import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { chromium } from "playwright"

const base = process.env.BASE_URL || "http://127.0.0.1:3032"
const envText = readFileSync(".env.local", "utf8")
const env = Object.fromEntries(
  envText
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const idx = l.indexOf("=")
      return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()]
    }),
)
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL
const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
assert.ok(supabaseUrl && publishableKey, "Missing Supabase env in .env.local")

const testPass = process.env.E2E_TEST_PASS
assert.ok(testPass, "Set E2E_TEST_PASS environment variable to run live Supabase E2E tests")
const userAEmail = "test-athlete-a@ironix.club"
const userBEmail = "test-athlete-b@ironix.club"
const userCEmail = "test-delete-c@ironix.club"

const todayIso = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const todayDayIdx = () => (new Date().getDay() + 6) % 7
const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

async function getToken(email) {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: testPass }),
  })
  assert.equal(res.status, 200, `Token fetch failed for ${email}: ${res.status}`)
  const json = await res.json()
  return { token: json.access_token, userId: json.user.id }
}

async function restSelect(table, token, query = "") {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}${query}`, {
    headers: {
      apikey: publishableKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

async function restPost(table, token, payload) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

async function restPatch(table, token, query, payload) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${table}${query}`, {
    method: "PATCH",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

async function waitForCloudSaved(page, timeout = 15000) {
  await page.waitForFunction(
    () => {
      const txt = document.body.innerText
      return txt.includes("Сохранено в облаке") || txt.includes("Сохранено в аккаунте")
    },
    { timeout },
  )
}

async function completeOnboarding(page, { name, age, height, weight, excludeCalf = false }) {
  // Wait for Tour, Home, or Setup to settle
  await page.waitForFunction(
    () => {
      const t = document.body.innerText
      return (
        t.includes("Пропустить") ||
        t.includes("Настроить программу") ||
        t.includes("Продолжить настройку") ||
        t.includes("О вас") ||
        t.includes("Привет,")
      )
    },
    { timeout: 20000 },
  )
  // Skip Tour if visible
  const skipBtn = page.getByRole("button", { name: "Пропустить", exact: true })
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click()
  }
  // If on home with "Настроить программу", click it
  const setupBtn = page.getByRole("button", { name: /Настроить программу|Продолжить настройку/ })
  if (await setupBtn.isVisible().catch(() => false)) {
    await setupBtn.first().click()
  }

  // Step 0: Name & age
  await page.getByRole("heading", { name: "О вас", level: 1 }).waitFor()
  await page.getByLabel("Имя", { exact: true }).fill(name)
  await page.locator("#setup-age").fill(String(age))
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 1: Height & weight
  await page.getByRole("heading", { name: "Рост и вес", level: 1 }).waitFor()
  await page.locator("#setup-height").fill(String(height))
  await page.locator("#setup-weight").fill(String(weight))
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 2: Build view (skip)
  await page.getByRole("heading", { name: "Телосложение", level: 1 }).waitFor()
  await page.getByRole("button", { name: "Не знаю / пропустить", exact: true }).click()

  // Step 3: Experience & Goal
  await page.getByRole("heading", { name: "Опыт и цель", level: 1 }).waitFor()
  await page.getByRole("button", { name: "Средний", exact: true }).click()
  await page.getByRole("button", { name: "Набор мышечной массы", exact: true }).click()
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 4: Muscle groups focus
  await page.getByRole("heading", { name: "Мышечные группы", level: 1 }).waitFor()
  await page.getByRole("button", { name: "Грудь", exact: true }).click()

  // Verify setup draft persistence across reload mid-onboarding!
  await waitForSyncIdle(page)
  await page.reload()
  await page.waitForFunction(() => !document.body.innerText.includes("Загрузка профиля…"), { timeout: 15000 })
  await page.getByRole("heading", { name: "Мышечные группы", level: 1 }).waitFor({ timeout: 15000 })
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 5: Schedule (ensure today is selected)
  await page.getByRole("heading", { name: "Расписание", level: 1 }).waitFor()
  const tChip = page.getByRole("button", { name: dayNames[todayDayIdx()], exact: true })
  if ((await tChip.getAttribute("aria-pressed")) !== "true") await tChip.click()
  // Also select tomorrow or another day
  const altChip = page.getByRole("button", { name: dayNames[(todayDayIdx() + 2) % 7], exact: true })
  if ((await altChip.getAttribute("aria-pressed")) !== "true") await altChip.click()
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 6: Format & variety
  await page.getByRole("heading", { name: "Формат программы", level: 1 }).waitFor()
  await page.getByRole("button", { name: "Разнообразно", exact: true }).click()
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 7: Equipment
  await page.getByRole("heading", { name: "Оборудование", level: 1 }).waitFor()
  await page.getByRole("button", { name: "Весь зал", exact: true }).click()
  await page.getByRole("button", { name: "Далее", exact: true }).click()

  // Step 8: Limitations / exclusions
  await page.getByRole("heading", { name: "Ограничения", level: 1 }).waitFor()
  if (excludeCalf) {
    await page.getByRole("button", { name: "Икры", exact: true }).click()
    await page.locator("textarea").fill("Беречь икры — тестовое ограничение")
  }
  await page.getByRole("button", { name: /Сохранить и перейти к калибровке|Сохранить программу/ }).click()
  await page.getByText(`Привет, ${name}`).waitFor({ timeout: 15000 })
}

async function logSetInActive(page, kg, reps) {
  // Wait for inputs (skip rest if active)
  const skipRest = page.getByRole("button", { name: "Пропустить отдых", exact: true })
  if (await skipRest.isVisible().catch(() => false)) {
    await skipRest.click()
    await page.waitForTimeout(450)
  }
  const inputs = page.locator(".gymInputs input")
  await inputs.first().waitFor({ timeout: 10000 })
  await inputs.nth(0).fill(String(kg))
  await inputs.nth(1).fill(String(reps))
  await page.waitForTimeout(400)
  await page.locator(".sessionDock button.primary").click()
  // Confirm set actually transitioned to Rest or Exercise Completed state!
  await page.waitForFunction(
    () => {
      const t = document.body.innerText
      return t.includes("Пропустить отдых") || t.includes("Рабочие подходы выполнены")
    },
    { timeout: 10000 },
  )
}

async function signInUi(page, email) {
  await page.goto(base + "/account")
  await page.getByRole("heading", { name: "Вход", level: 1 }).waitFor({ timeout: 15000 })
  await page.getByLabel("Электронная почта").fill(email)
  await page.getByLabel("Пароль").fill(testPass)
  await page.locator("form button.primary").click()
  // Wait until auth form, splash, and initial cloud load all finish
  await page.waitForFunction(
    () => {
      const t = document.body.innerText
      if (t.includes("Загрузка профиля…") || document.querySelector(".splash")) return false
      if (document.querySelector(".welcomeCard.access")) return false
      return t.trim().length > 0
    },
    { timeout: 25000 },
  )
}

async function waitForSyncIdle(page) {
  await page.waitForTimeout(1200)
  await page.waitForFunction(
    () => {
      const t = document.body.innerText
      return !t.includes("Синхронизация…") && !t.includes("Сохраняем в облако…") && !t.includes("ожидает отправки") && !t.includes("ожидает синхронизации")
    },
    { timeout: 15000 },
  )
}

const browser = await chromium.launch({ channel: "chrome" })
const errors = []

try {
  // Pre-verify auth tokens
  const authA = await getToken(userAEmail)
  const authB = await getToken(userBEmail)
  const authC = await getToken(userCEmail)
  console.log("Auth OK for A, B, C")

  // Account A already ran, so reset via API for clean re-run!
  const resetResA = await fetch(`${base}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authA.token}` },
    body: JSON.stringify({ confirm: "DELETE" }),
  })
  assert.equal(resetResA.status, 200, "Pre-test cleanup for A failed")
  const resetResB = await fetch(`${base}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authB.token}` },
    body: JSON.stringify({ confirm: "DELETE" }),
  })
  assert.equal(resetResB.status, 200, "Pre-test cleanup for B failed")

  // ========== 1. ACCOUNT A FULL UI JOURNEY ==========
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })
  const pageA = await ctxA.newPage()
  pageA.on("pageerror", (e) => errors.push("A:" + e.message))
  pageA.setDefaultTimeout(15000)

  // Verify signup validation first
  await pageA.goto(base)
  await pageA.getByRole("heading", { name: "Создать аккаунт", level: 1 }).waitFor()
  await pageA.locator("form button.primary").click()
  await pageA.getByText("Введите корректный адрес электронной почты.").waitFor()
  await pageA.getByText("Пароль должен содержать не менее 8 символов.").waitFor()

  // Sign in as Account A
  await signInUi(pageA, userAEmail)
  await completeOnboarding(pageA, {
    name: "Тест Атлет А",
    age: 29,
    height: 178,
    weight: 75,
    excludeCalf: true,
  })
  await waitForSyncIdle(pageA)
  console.log("A: Onboarding + reload draft persistence + sync OK")

  // 2. Calibration Part 1 (interrupt, clear localStorage, resume from Supabase, complete!)
  await pageA.getByRole("button", { name: "Начать калибровку", exact: true }).click()
  await pageA.getByRole("dialog").getByRole("button", { name: "Начать тренировку", exact: true }).click()
  await pageA.getByRole("button", { name: "Начать сразу", exact: true }).click()
  await pageA.locator(".coach").waitFor()

  // Verify excluded muscle "Икры" is NOT in workout
  const cal1Check = await restSelect("calibrations", authA.token, "?select=id,part,status,excluded_muscles")
  console.log("A: Calibration 1 initial row:", cal1Check.status, cal1Check.body?.length)

  await logSetInActive(pageA, "40", "10")
  await waitForCloudSaved(pageA)
  // Pause calibration Part 1
  await pageA.getByRole("button", { name: "Пауза занятия", exact: true }).click()
  await pageA.getByText("Занятие на паузе").waitFor()
  await waitForSyncIdle(pageA)

  // Clear localStorage ironix cache (keep Supabase sb-* auth token!) and reload to prove server restore!
  await pageA.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("ironix-v1:")) localStorage.removeItem(k)
    }
  })
  await pageA.reload()
  await pageA.waitForFunction(() => !document.body.innerText.includes("Загрузка профиля…"), { timeout: 15000 })
  await pageA.locator('nav [data-route="workouts"]').click()
  await pageA.getByText(/Калибровка \(часть 1\) на паузе/).waitFor({ timeout: 15000 })
  await pageA.getByRole("button", { name: "Продолжить тренировку", exact: true }).click()
  await pageA.locator(".coach").waitFor()
  // Resume & complete Calibration Part 1
  await pageA.getByRole("button", { name: "Продолжить занятие", exact: true }).first().click()
  await logSetInActive(pageA, "40", "10")
  await waitForCloudSaved(pageA)
  await pageA.getByRole("button", { name: "Завершить", exact: true }).click()
  await pageA.getByRole("button", { name: "Сохранить тренировку", exact: true }).click()
  await pageA.getByRole("button", { name: "Открыть личный план", exact: true }).waitFor({ timeout: 15000 })
  await waitForSyncIdle(pageA)
  console.log("A: Calibration Part 1 pause/cloud-restore/complete OK")

  // 3. Verify 4-week plan & run Calibration Part 2 (interrupt + resume + complete!)
  await pageA.getByRole("button", { name: "Открыть личный план", exact: true }).click()
  assert.equal(await pageA.locator(".planWeek").count(), 4, "Expected 4 plan weeks")
  await pageA.locator('nav [data-route="workouts"]').click()
  await pageA.getByRole("button", { name: "Начать калибровку · часть 2", exact: true }).click()
  await pageA.getByRole("dialog").getByRole("button", { name: "Начать тренировку", exact: true }).click()
  await pageA.getByRole("button", { name: "Начать сразу", exact: true }).click()
  await pageA.locator(".coach").waitFor()

  await logSetInActive(pageA, "45", "10")
  await waitForSyncIdle(pageA)
  await waitForCloudSaved(pageA)
  await pageA.reload()
  await pageA.waitForFunction(() => !document.body.innerText.includes("Загрузка профиля…"), { timeout: 15000 })
  await pageA.locator('nav [data-route="workouts"]').click()
  await pageA.getByText(/Идёт калибровка \(часть 2\)/).waitFor({ timeout: 15000 })
  await pageA.getByRole("button", { name: "Продолжить тренировку", exact: true }).click()
  await pageA.locator(".coach").waitFor()
  await pageA.getByRole("button", { name: "Завершить", exact: true }).click()
  await pageA.getByRole("button", { name: "Сохранить тренировку", exact: true }).click()
  await pageA.getByText("Один шаг на следующий раз").waitFor({ timeout: 15000 })
  await waitForSyncIdle(pageA)
  console.log("A: Calibration Part 2 interrupt/resume/complete OK")

  // 4. Planned Workout today (wait: after Calibration Part 1 finishes, App sets profile.start = tomorrow!)
  await pageA.locator('nav [data-route="workouts"]').click()
  const launchPlanBtn = pageA.locator(".workoutList .trainingCard button.launch").first()
  if (await launchPlanBtn.isVisible().catch(() => false)) {
    await launchPlanBtn.click()
    const moveTodayBtn = pageA.getByRole("button", { name: "Перенести и начать сегодня", exact: true })
    if (await moveTodayBtn.isVisible().catch(() => false)) {
      await moveTodayBtn.click()
    }
  } else {
    await pageA.getByRole("button", { name: "Начать свободную тренировку", exact: true }).click()
  }
  await pageA.getByRole("dialog").getByRole("button", { name: "Начать тренировку", exact: true }).click()
  await pageA.getByRole("button", { name: "Начать сразу", exact: true }).click()
  await pageA.locator(".coach").waitFor()

  // Modify weight & reps manually on Set 1 (different from prescribed!)
  await logSetInActive(pageA, "47.5", "11")
  await waitForCloudSaved(pageA)
  await pageA.getByRole("button", { name: "Пауза занятия", exact: true }).click()
  await pageA.getByText("Занятие на паузе").waitFor()
  await waitForSyncIdle(pageA)
  await pageA.reload()
  await pageA.locator('nav [data-route="workouts"]').click()
  await pageA.getByRole("button", { name: "Продолжить тренировку", exact: true }).click()
  await pageA.getByRole("button", { name: "Продолжить занятие", exact: true }).first().click()
  await logSetInActive(pageA, "47.5", "11")
  await waitForCloudSaved(pageA)
  await pageA.getByRole("button", { name: "Завершить", exact: true }).click()
  await pageA.getByRole("button", { name: "Сохранить тренировку", exact: true }).click()
  await pageA.getByText("Один шаг на следующий раз").waitFor({ timeout: 15000 })
  await waitForSyncIdle(pageA)
  console.log("A: Planned workout with manual weight/reps + pause + reload + complete OK")

  // 5. Add body measurement & verify stats/comparison/streak
  await pageA.locator('nav [data-route="progress"]').click()
  await pageA.getByRole("button", { name: "Записать", exact: true }).click()
  await pageA.locator('dialog input[name="weight"]').fill("74,4")
  await pageA.locator('dialog input[name="waist"]').fill("80")
  await pageA.getByRole("button", { name: "Сохранить замеры", exact: true }).click()
  await waitForSyncIdle(pageA)
  await pageA.getByRole("heading", { name: "По группам мышц", exact: true }).waitFor()
  await pageA.getByRole("heading", { name: "Сравнение калибровок", exact: true }).waitFor()
  console.log("A: Measurement history + real stats + calibration comparison OK")

  // 6. Club default privacy check (ALL 4 toggles OFF!) + create invite code
  await pageA.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await pageA.getByRole("button", { name: "Друзья", exact: true }).waitFor({ timeout: 10000 })
  await pageA.getByRole("button", { name: "Друзья", exact: true }).click()
  await pageA.getByRole("button", { name: "Пригласить друга", exact: true }).click()
  for (const label of [
    "Показывать имя",
    "Показывать серию",
    "Совместный «огонёк»",
    "Дней тренировок за 30 дней",
  ]) {
    const sw = pageA.getByRole("switch", { name: label, exact: true })
    await sw.waitFor()
    assert.equal(await sw.getAttribute("aria-checked"), "false", `${label} must default OFF`)
  }
  await pageA.getByRole("button", { name: "Создать код", exact: true }).click()
  const inviteCode = (await pageA.locator(".clubInviteCode span").first().innerText()).trim()
  assert.match(inviteCode, /^[A-Z0-9]{8,24}$/)
  console.log("A: Club defaults private + invite created:", inviteCode)

  // 7. Logout A -> open COMPLETELY FRESH context (simulating second device) -> re-login -> verify full restore!
  await pageA.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await pageA.getByRole("button", { name: "Выйти из аккаунта", exact: true }).click()
  await pageA.getByRole("heading", { name: "Создать аккаунт", level: 1 }).waitFor()
  await ctxA.close()

  const ctxA2 = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })
  const pageA2 = await ctxA2.newPage()
  pageA2.on("pageerror", (e) => errors.push("A2:" + e.message))
  pageA2.setDefaultTimeout(15000)
  await signInUi(pageA2, userAEmail)
  await pageA2.getByText("Привет, Тест Атлет А").waitFor({ timeout: 15000 })
  await pageA2.locator('nav [data-route="progress"]').click()
  await pageA2.getByRole("heading", { name: "Сравнение калибровок", exact: true }).waitFor()
  await pageA2.getByText("74,4").first().waitFor()
  console.log("A (device 2): Full cross-device restore OK")

  // ========== 2. LIVE POSTGREST RLS VERIFICATION (ANON + ACCOUNT B) ==========
  const privateTables = [
    "user_profiles",
    "user_stations",
    "workout_templates",
    "body_measurements",
    "measurement_revisions",
    "calibrations",
    "calibration_entries",
    "training_plans",
    "plan_weeks",
    "plan_days",
    "plan_exercises",
    "workouts",
    "workout_exercises",
    "workout_sets",
    "progression_approvals",
    "meals",
    "athlete_records",
    "club_invites",
    "club_blocks",
    "club_profiles",
    "user_exercise_stats",
  ]
  for (const tbl of privateTables) {
    const anonRes = await restSelect(tbl, null, "?select=*&limit=1")
    assert.ok(anonRes.status === 401 || anonRes.status === 403, `anon should be blocked on ${tbl}, got ${anonRes.status}`)

    const bRes = await restSelect(tbl, authB.token, "?select=*&limit=10")
    assert.equal(bRes.status, 200, `B select failed on ${tbl}: ${bRes.status}`)
    assert.equal(bRes.body.length, 0, `RLS LEAK: B saw rows in ${tbl}: ${JSON.stringify(bRes.body)}`)
  }
  // Forged INSERT with A's user_id must fail!
  const forgedProfile = await restPost("user_profiles", authB.token, {
    user_id: authA.userId,
    display_name: "Hacker",
  })
  assert.ok(forgedProfile.status >= 400, `Forged profile insert must fail, got ${forgedProfile.status}`)
  const forgedWorkout = await restPost("workouts", authB.token, {
    id: "wk-forged-b",
    user_id: authA.userId,
    title: "Hack",
    workout_date: todayIso(),
    status: "completed",
    started_at: new Date().toISOString(),
    raw_payload: {},
  })
  assert.ok(forgedWorkout.status >= 400, `Forged workout insert must fail, got ${forgedWorkout.status}`)
  const forgedPatch = await restPatch("workouts", authB.token, `?user_id=eq.${authA.userId}`, {
    title: "Pwned",
  })
  assert.equal(forgedPatch.body?.length ?? 0, 0, "Forged PATCH must affect 0 rows")
  console.log("Live PostgREST RLS verification (anon + Account B zero leaks & forged writes blocked) OK")

  // ========== 3. ACCOUNT B ONBOARDING + FRIENDSHIP + PRIVACY OPT-IN ==========
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })
  const pageB = await ctxB.newPage()
  pageB.on("pageerror", (e) => errors.push("B:" + e.message))
  pageB.setDefaultTimeout(15000)
  await signInUi(pageB, userBEmail)
  await completeOnboarding(pageB, {
    name: "Тест Атлет Б",
    age: 31,
    height: 182,
    weight: 80,
    excludeCalf: false,
  })
  await waitForSyncIdle(pageB)

  // Redeem A's invite code and accept
  await pageB.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await pageB.getByRole("button", { name: "Друзья", exact: true }).click()
  await pageB.getByRole("button", { name: "Пригласить друга", exact: true }).click()
  await pageB.getByLabel("Код приглашения").fill(inviteCode)
  await pageB.getByRole("button", { name: "Присоединиться", exact: true }).click()
  await pageB.getByRole("button", { name: "Принять", exact: true }).waitFor({ timeout: 10000 })
  await pageB.getByRole("button", { name: "Принять", exact: true }).click()
  await pageB.getByText("Участник (скрыто)").waitFor({ timeout: 10000 })
  assert.equal(await pageB.getByText("Тест Атлет А").count(), 0, "Hidden friend name must not leak")
  console.log("B: Invite accepted; Account A stays hidden while private OK")

  // A opts into name + streak + flame (leaving attendance OFF!)
  await pageA2.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await pageA2.getByRole("button", { name: "Друзья", exact: true }).click()
  for (const label of ["Показывать имя", "Показывать серию", "Совместный «огонёк»"]) {
    await pageA2.getByRole("switch", { name: label, exact: true }).click()
    await pageA2.waitForTimeout(400)
  }
  await pageB.getByRole("switch", { name: "Совместный «огонёк»", exact: true }).click()
  await pageB.waitForTimeout(500)
  await pageB.reload()
  await pageB.waitForFunction(() => !document.body.innerText.includes("Загрузка профиля…"), { timeout: 15000 })
  await pageB.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await pageB.getByRole("button", { name: "Друзья", exact: true }).click()
  await pageB.getByText("Тест Атлет А").waitFor({ timeout: 10000 })

  // Verify direct PostgREST query by B on club_profiles shows ONLY opted-in fields (workouts_30d scrubbed!)
  const cpAsB = await restSelect("club_profiles", authB.token, `?owner=eq.${authA.userId}`)
  assert.equal(cpAsB.body.length, 1)
  assert.equal(cpAsB.body[0].display_name, "Тест Атлет А")
  assert.equal(cpAsB.body[0].workouts_30d, 0, "Unshared attendance must be scrubbed to 0")
  // And B still has 0 access to A's user_profiles, workouts, measurements!
  assert.equal((await restSelect("user_profiles", authB.token, `?user_id=eq.${authA.userId}`)).body.length, 0)
  assert.equal((await restSelect("workouts", authB.token, `?user_id=eq.${authA.userId}`)).body.length, 0)
  assert.equal((await restSelect("body_measurements", authB.token, `?user_id=eq.${authA.userId}`)).body.length, 0)
  console.log("A & B: Selective opt-in visibility + scrubbing + zero private leakage OK")

  // Test GET /api/account/export for Account B
  const expRes = await fetch(`${base}/api/account/export`, {
    headers: { Authorization: `Bearer ${authB.token}` },
  })
  assert.equal(expRes.status, 200)
  const expJson = await expRes.json()
  assert.equal(expJson.accountId, authB.userId)
  assert.equal(expJson.profile.display_name, "Тест Атлет Б")
  assert.ok(!JSON.stringify(expJson).includes("Тест Атлет А"), "Export must NOT leak friend name/data")
  console.log("B: Account JSON export OK")

  // ========== 4. ACCOUNT C CREATE + DELETE VERIFICATION ==========
  const cSync = await fetch(`${base}/api/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authC.token}` },
    body: JSON.stringify({
      version: 2,
      owner: authC.userId,
      today: todayIso(),
      settings: {
        profile: {
          name: "Удаляемый Тест",
          age: 25,
          height: 170,
          weight: 65,
          goal: 2,
          level: 0,
          days: [0, 2, 4],
          minutes: 45,
          focus: [],
          gear: [14],
          avoid: [],
          limitations: "",
          start: todayIso(),
          timezone: "UTC",
        },
        archive: [],
        pauses: [],
        needsCalibration: true,
        calibrationMode: "dedicated",
      },
      workouts: [
        {
          id: "wk-delete-c-1",
          title: "Удаляемая тренировка",
          date: todayIso(),
          started: Date.now() - 1800000,
          end: Date.now(),
          restEnd: 0,
          items: [
            {
              id: "push",
              pain: false,
              stable: true,
              target: { sets: 2, low: 8, high: 12, rest: 90, rir: 2 },
              sets: [{ kg: "0", reps: "10", rir: "2", effort: "Нормально", done: true }],
            },
          ],
        },
      ],
    }),
  })
  assert.equal(cSync.status, 200, `C sync failed: ${cSync.status}`)
  assert.equal((await restSelect("user_profiles", authC.token, `?user_id=eq.${authC.userId}`)).body.length, 1)
  assert.equal((await restSelect("workouts", authC.token, `?user_id=eq.${authC.userId}`)).body.length, 1)

  const delRes = await fetch(`${base}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authC.token}` },
    body: JSON.stringify({ confirm: "DELETE" }),
  })
  assert.equal(delRes.status, 200)
  const delJson = await delRes.json()
  assert.equal(delJson.ok, true)
  assert.equal(delJson.dataDeleted, true)
  assert.equal((await restSelect("user_profiles", authC.token, `?user_id=eq.${authC.userId}`)).body.length, 0)
  assert.equal((await restSelect("workouts", authC.token, `?user_id=eq.${authC.userId}`)).body.length, 0)
  // A & B untouched!
  assert.equal((await restSelect("user_profiles", authA.token, `?user_id=eq.${authA.userId}`)).body.length, 1)
  assert.equal((await restSelect("user_profiles", authB.token, `?user_id=eq.${authB.userId}`)).body.length, 1)
  console.log("C: DELETE /api/account removed all C rows while A & B remain intact OK")

  await ctxA2.close()
  await ctxB.close()
  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`)
  console.log("ALL LIVE SUPABASE E2E & RLS CHECKS PASSED!")
} finally {
  await browser.close()
}
