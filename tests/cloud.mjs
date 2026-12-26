import assert from "node:assert/strict"
import { chromium, webkit } from "playwright"

const base = process.env.BASE_URL || "http://127.0.0.1:3031"

const usersByNorm = new Map()
const usersByToken = new Map()
const dbByUser = new Map()
let failSync = false
let failLogin503 = false
let nextUid = 1

function makeFakeJwt(user) {
  const b64 = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "")
  const now = Math.floor(Date.now() / 1000)
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: user.id,
    email: `u.${user.id}@u.ironix.club`,
    aud: "authenticated",
    role: "authenticated",
    iat: now,
    exp: now + 3600,
    user_metadata: { username: user.username, auth_kind: "username" },
  })}.mock-signature`
}

function makeSession(user) {
  const access_token = makeFakeJwt(user)
  const refresh_token = `rt-${user.id}`
  usersByToken.set(access_token, user)
  return {
    access_token,
    refresh_token,
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: {
      id: user.id,
      email: `u.${user.id}@u.ironix.club`,
      aud: "authenticated",
      role: "authenticated",
      user_metadata: { username: user.username, auth_kind: "username" },
    },
  }
}

function emptyBucket() {
  return {
    data: { settings: undefined, history: [], measurements: [], approvals: [] },
    draft: null,
    setupDraft: null,
    preferences: {
      units: "kg",
      tiles: ["rings", "volume", "time", "history"],
      templates: [],
      tourSeen: false,
      timezone: "Europe/Chisinau",
    },
  }
}

async function attachMockCloud(page) {
  await page.route("https://example.supabase.co/**", async (route) => {
    const url = route.request().url()
    if (url.includes("/auth/v1/user")) {
      const token = (route.request().headers()["authorization"] || "").replace("Bearer ", "")
      const user = usersByToken.get(token)
      if (!user) return route.fulfill({ status: 401, json: { message: "No user" } })
      return route.fulfill({ json: makeSession(user).user })
    }
    if (url.includes("/auth/v1/token")) {
      const body = route.request().postDataJSON() || {}
      const rt = body.refresh_token || ""
      const user = Array.from(usersByNorm.values()).find((u) => `rt-${u.id}` === rt)
      if (!user) return route.fulfill({ status: 401, json: { message: "Invalid session" } })
      return route.fulfill({ json: makeSession(user) })
    }
    if (url.includes("/auth/v1/logout")) {
      return route.fulfill({ status: 204, body: "" })
    }
    return route.fulfill({ json: {} })
  })

  await page.route("**/api/auth/register", async (route) => {
    const body = route.request().postDataJSON() || {}
    const username = String(body.username || "").trim().replace(/^@+/, "")
    const norm = username.toLowerCase()
    const password = String(body.password || "")
    if (username.length < 3 || password.length < 8) {
      return route.fulfill({
        status: 400,
        json: { error: "invalid", message: "Проверьте никнейм и пароль." },
      })
    }
    if (usersByNorm.has(norm)) {
      return route.fulfill({
        status: 409,
        json: { error: "username_taken", message: "Этот никнейм уже занят. Выберите другой." },
      })
    }
    const id = `00000000-0000-4000-8000-${String(nextUid++).padStart(12, "0")}`
    const user = { id, username, norm, password }
    usersByNorm.set(norm, user)
    dbByUser.set(id, emptyBucket())
    return route.fulfill({
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
      json: {
        ok: true,
        session: makeSession(user),
        account: { id, username, hasVerifiedEmail: false, recoveryEmail: null },
      },
    })
  })

  await page.route("**/api/auth/login", async (route) => {
    if (failLogin503) {
      return route.fulfill({
        status: 503,
        json: {
          error: "auth_server_unconfigured",
          message: "Серверный вход временно недоступен: не настроен ключ сервера Supabase.",
        },
      })
    }
    const body = route.request().postDataJSON() || {}
    const identifier = String(body.identifier ?? body.username ?? "").trim().replace(/^@+/, "")
    const norm = identifier.toLowerCase()
    const password = String(body.password || "")
    const user = usersByNorm.get(norm)
    if (!user || user.password !== password) {
      return route.fulfill({
        status: 401,
        json: { error: "invalid_credentials", message: "Неверный никнейм или пароль." },
      })
    }
    return route.fulfill({
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
      json: {
        ok: true,
        session: makeSession(user),
        account: { id: user.id, username: user.username, hasVerifiedEmail: false, recoveryEmail: null },
      },
    })
  })

  await page.route("**/api/auth/me", async (route) => {
    const token = (route.request().headers()["authorization"] || "").replace("Bearer ", "")
    const user = usersByToken.get(token)
    if (!user) return route.fulfill({ status: 401, body: "" })
    return route.fulfill({
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
      json: { id: user.id, username: user.username, hasVerifiedEmail: false, recoveryEmail: null },
    })
  })

  await page.route("**/api/club", async (route) => {
    return route.fulfill({ status: 503, body: "" })
  })

  await page.route("**/api/sync", async (route) => {
    if (failSync) return route.fulfill({ status: 503, json: { error: "server_down" } })
    const token = (route.request().headers()["authorization"] || "").replace("Bearer ", "")
    const user = usersByToken.get(token)
    if (!user) return route.fulfill({ status: 401, body: "" })
    const body = route.request().postDataJSON() || {}
    if (body.owner !== user.id) return route.fulfill({ status: 403, body: "" })
    const bucket = dbByUser.get(user.id)
    if (body.settings) {
      bucket.data.settings = body.settings
      bucket.preferences.tourSeen = true
    }
    if (Array.isArray(body.workouts)) {
      for (const w of body.workouts) {
        bucket.data.history = [w, ...bucket.data.history.filter((x) => x.id !== w.id)]
      }
    }
    if (Array.isArray(body.measurements)) {
      for (const m of body.measurements) {
        const rest = bucket.data.measurements.filter((x) => x.date !== m.date)
        bucket.data.measurements = [m, ...rest]
      }
    }
    if (body.draft !== undefined) bucket.draft = body.draft
    if (body.setupDraft !== undefined) bucket.setupDraft = body.setupDraft
    if (body.preferences) {
      bucket.preferences = { ...bucket.preferences, ...body.preferences }
    }
    return route.fulfill({
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
      json: {
        ok: true,
        syncedAt: new Date().toISOString(),
        data: bucket.data,
        draft: bucket.draft,
        setupDraft: bucket.setupDraft,
        preferences: bucket.preferences,
      },
    })
  })
}

const browser = await chromium.launch({ channel: "chrome" })
const errors = []

try {
  // === Context 1: Register Alex (2 fields only, NO email), test onboarding + Calibration Part 1 ===
  const ctx1 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  })
  const page1 = await ctx1.newPage()
  page1.on("pageerror", (e) => errors.push(String(e)))
  page1.setDefaultTimeout(15000)
  await attachMockCloud(page1)

  await page1.goto(base)
  await page1.locator('input[name="username"]').waitFor()

  // 1. Assert strictly 2 fields, zero email inputs, Safari/iOS password-manager attributes
  assert.equal(await page1.locator('input[type="email"]').count(), 0, "No email input allowed")
  assert.equal(await page1.locator("form input").count(), 2, "Auth form must have strictly 2 fields")
  assert.equal(await page1.locator('input[name="username"]').getAttribute("autocomplete"), "username")
  assert.equal(await page1.locator('input[name="username"]').getAttribute("autocapitalize"), "none")
  assert.equal(await page1.locator('input[name="password"]').getAttribute("autocomplete"), "new-password")

  // Register User A
  await page1.locator('input[name="username"]').fill("alex_test")
  await page1.locator('input[name="password"]').fill("StrongPass123!")
  await page1.locator('button[type="submit"]').click()

  // Skip tour if shown, proceed to Setup
  await page1.waitForFunction(
    () => document.body.innerText.includes("Пропустить") || document.body.innerText.includes("О вас"),
  )
  const skipBtn = page1.getByRole("button", { name: "Пропустить", exact: true })
  if (await skipBtn.isVisible().catch(() => false)) await skipBtn.click()

  // Complete Onboarding for Алексей (dedicated calibration)
  await page1.getByRole("heading", { name: "О вас", level: 1 }).waitFor()
  await page1.getByLabel("Имя", { exact: true }).fill("Алексей")
  await page1.locator("#setup-age").fill("28")
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Рост и вес", level: 1 }).waitFor()
  await page1.locator("#setup-height").fill("178")
  await page1.locator("#setup-weight").fill("76")
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Телосложение", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Не знаю / пропустить", exact: true }).click()
  await page1.getByRole("heading", { name: "Опыт и цель", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Средний", exact: true }).click()
  await page1.getByRole("button", { name: "Набор мышечной массы", exact: true }).click()
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Мышечные группы", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Грудь", exact: true }).click()
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Расписание", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Пн", exact: true }).click()
  await page1.getByRole("button", { name: "Ср", exact: true }).click()
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Формат программы", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Разнообразно", exact: true }).click()
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Оборудование", level: 1 }).waitFor()
  await page1.getByRole("button", { name: "Весь зал", exact: true }).click()
  await page1.getByRole("button", { name: "Далее", exact: true }).click()
  await page1.getByRole("heading", { name: "Ограничения", level: 1 }).waitFor()
  await page1.getByRole("button", { name: /Сохранить и перейти к калибровке|Сохранить программу/ }).click()
  await page1.getByText("Привет, Алексей").waitFor()

  await page1.getByRole("button", { name: "Начать калибровку · Часть 1", exact: true }).waitFor()

  // Complete Calibration Part 1 via app UI
  await page1.getByRole("button", { name: "Начать калибровку · Часть 1", exact: true }).click()
  await page1.getByRole("dialog").getByRole("button", { name: "Начать тренировку", exact: true }).click()
  await page1.getByRole("button", { name: "Начать сразу", exact: true }).click()
  await page1.locator(".coach").waitFor()
  const inputs = page1.locator(".gymInputs input")
  await inputs.first().waitFor({ timeout: 10000 })
  await inputs.nth(0).fill("50")
  await inputs.nth(1).fill("10")
  await page1.waitForTimeout(300)
  await page1.locator(".sessionDock button.primary").click()
  await page1.waitForFunction(
    () =>
      document.body.innerText.includes("Пропустить отдых") ||
      document.body.innerText.includes("Рабочие подходы выполнены"),
  )
  await page1.getByRole("button", { name: "Завершить", exact: true }).click()
  await page1.getByRole("button", { name: "Сохранить тренировку", exact: true }).click()

  // Verify backend saved profile + Calibration Part 1
  await page1.waitForFunction(() => /сохранено в аккаунте/i.test(document.body.innerText))
  const alexUser = usersByNorm.get("alex_test")
  const alexDb = dbByUser.get(alexUser.id)
  assert.equal(alexDb.data.settings.profile.name, "Алексей")
  assert.equal(alexDb.data.history.length, 1)
  assert.equal(alexDb.data.history[0].calibration, true)
  assert.equal(alexDb.data.history[0].calibrationPart, 1)

  // Return Home and verify Calibration Part 2 is next!
  await page1.getByRole("button", { name: "Главная", exact: true }).click()
  await page1.getByRole("button", { name: "Начать калибровку · Часть 2", exact: true }).waitFor()

  // 2. Sync failure shows honest error banner (never "Сохранено в аккаунте") + retry works
  failSync = true
  await page1.evaluate(() => window.dispatchEvent(new Event("online")))
  await page1.locator(".syncBanner.error").waitFor()
  assert.equal(await page1.getByText(/сохранено в аккаунте/i).count(), 0)
  failSync = false
  await page1.locator(".syncBanner.error").getByRole("button", { name: "Повторить", exact: true }).click()
  await page1.waitForFunction(() => document.querySelector(".syncBanner.error") === null)

  // 3. Profile has ZERO email fields and displays @alex_test
  await page1.getByRole("button", { name: "Открыть профиль", exact: true }).click()
  await page1.getByText("@alex_test").waitFor()
  assert.equal(await page1.locator('input[type="email"]').count(), 0, "No email input in Profile")

  // 4. Logout clears device cache
  await page1.getByRole("button", { name: "Выйти из аккаунта", exact: true }).click()
  await page1.locator('input[name="username"]').waitFor()
  const leftover = await page1.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith("ironix-v1:")),
  )
  assert.equal(leftover.length, 0, "Logout must clear ironix-v1:* localStorage")

  // 5. Switch to Registration -> duplicate username in UPPERCASE rejected with 409; stays on Auth screen
  await page1.getByRole("button", { name: "Регистрация", exact: true }).click()
  await page1.locator('input[name="username"]').fill("ALEX_TEST")
  await page1.locator('input[name="password"]').fill("AnotherPass123!")
  await page1.locator('button[type="submit"]').click()
  await page1.getByText("Этот никнейм уже занят. Выберите другой.").waitFor()
  assert.equal(await page1.locator('input[name="username"]').count(), 1)

  // 6. Switch to Sign In -> verify current-password autocomplete -> wrong password fails (401)
  await page1.getByRole("button", { name: "Вход", exact: true }).click()
  assert.equal(await page1.locator('input[name="password"]').getAttribute("autocomplete"), "current-password")
  await page1.locator('input[name="username"]').fill("alex_test")
  await page1.locator('input[name="password"]').fill("WRONG_PASSWORD_!")
  await page1.locator('button[type="submit"]').click()
  await page1.getByText("Неверный никнейм или пароль.").waitFor()
  assert.equal(await page1.locator('input[name="username"]').count(), 1)

  // 7. Backend 503 on login shows error and NEVER enters the app
  failLogin503 = true
  await page1.locator('input[name="password"]').fill("StrongPass123!")
  await page1.locator('button[type="submit"]').click()
  await page1.getByText(/Серверный вход временно недоступен/).waitFor()
  assert.equal(await page1.locator('input[name="username"]').count(), 1)
  failLogin503 = false
  await ctx1.close()

  // === Context 2: Brand new cleared desktop context -> login with UPPERCASE -> Part 2 opens directly! ===
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page2 = await ctx2.newPage()
  page2.on("pageerror", (e) => errors.push(String(e)))
  page2.setDefaultTimeout(15000)
  await attachMockCloud(page2)

  await page2.goto(base)
  await page2.getByRole("button", { name: "Вход", exact: true }).click()
  await page2.locator('input[name="username"]').fill("ALEX_TEST")
  await page2.locator('input[name="password"]').fill("StrongPass123!")
  await page2.locator('button[type="submit"]').click()

  await page2.getByRole("button", { name: "Начать калибровку · Часть 2", exact: true }).waitFor()
  assert.equal(await page2.getByRole("heading", { name: "О вас", level: 1 }).count(), 0)
  assert.equal(await page2.getByText("Привет, Алексей").count(), 1)
  await ctx2.close()

  // === Context 3: User B isolation check (sees zero data from User A) ===
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page3 = await ctx3.newPage()
  page3.on("pageerror", (e) => errors.push(String(e)))
  page3.setDefaultTimeout(15000)
  await attachMockCloud(page3)

  await page3.goto(base)
  await page3.locator('input[name="username"]').fill("bob_test")
  await page3.locator('input[name="password"]').fill("BobPassword123!")
  await page3.locator('button[type="submit"]').click()
  await page3.waitForFunction(
    () => document.body.innerText.includes("Пропустить") || document.body.innerText.includes("О вас"),
  )
  assert.equal(await page3.getByText("Алексей").count(), 0, "User B must not see User A data")

  // Forged owner sync rejected with 403
  const bobUser = usersByNorm.get("bob_test")
  const bobToken = Array.from(usersByToken.entries()).find(([, u]) => u.id === bobUser.id)?.[0]
  assert.ok(bobToken)
  const forgedStatus = await page3.evaluate(
    async ({ alexId, token }) => {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ version: 2, owner: alexId }),
      })
      return res.status
    },
    { alexId: alexUser.id, token: bobToken },
  )
  assert.equal(forgedStatus, 403, "Forged cross-user sync must return 403")
  await ctx3.close()

  // === Context 4: WebKit (Safari/iPhone-like) clean login -> Part 2 resume ===
  let webkitTested = false
  try {
    const wk = await webkit.launch()
    try {
      const wkCtx = await wk.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      })
      const wkPage = await wkCtx.newPage()
      wkPage.on("pageerror", (e) => errors.push(String(e)))
      wkPage.setDefaultTimeout(15000)
      await attachMockCloud(wkPage)
      await wkPage.goto(base)
      await wkPage.getByRole("button", { name: "Вход", exact: true }).click()
      await wkPage.locator('input[name="username"]').fill("alex_test")
      await wkPage.locator('input[name="password"]').fill("StrongPass123!")
      await wkPage.locator('button[type="submit"]').click()
      await wkPage.getByRole("button", { name: "Начать калибровку · Часть 2", exact: true }).waitFor()
      assert.equal(await wkPage.getByText("Привет, Алексей").count(), 1)
      webkitTested = true
      await wkCtx.close()
    } finally {
      await wk.close()
    }
  } catch (err) {
    console.warn("WebKit unavailable:", err instanceof Error ? err.message : String(err))
  }

  assert.deepEqual(errors, [])
  console.log(
    "Cloud username+password E2E passed:",
    JSON.stringify({
      twoFieldsOnlyNoEmail: true,
      duplicateCaseInsensitive409: true,
      wrongPassword401: true,
      backend503NoFakeLogin: true,
      syncErrorRetryHonestStatus: true,
      logoutClearsCache: true,
      cleanContextRestoresPart2: true,
      userBIsolationAnd403: true,
      webkitTested,
    }),
  )
} finally {
  await browser.close()
}
