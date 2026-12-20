import assert from "node:assert/strict"
import { chromium } from "playwright"

const base = process.env.BASE_URL || "http://127.0.0.1:3031"
const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
})
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
page.setDefaultTimeout(12000)

const btn = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => btn(name).click()

const userA = { id: "11111111-1111-4111-8111-111111111111", email: "alice@example.com" }
const userB = { id: "22222222-2222-4222-8222-222222222222", email: "bob@example.com" }
const db = new Map([
  [userA.id, {}],
  [userB.id, {}],
])
let currentUser = null
let failSync = false

function makeSession(user) {
  return {
    access_token: "token-" + user.id,
    refresh_token: "refresh-" + user.id,
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated" },
  }
}

await page.route("https://example.supabase.co/**", async (route) => {
  const url = route.request().url()
  if (url.includes("/auth/v1/signup")) {
    return route.fulfill({ json: { user: { id: userA.id, email: userA.email }, session: null } })
  }
  if (url.includes("/auth/v1/token")) {
    const body = route.request().postDataJSON() || {}
    const picked = body.email === userB.email ? userB : userA
    currentUser = picked
    return route.fulfill({ json: makeSession(picked) })
  }
  if (url.includes("/auth/v1/user")) {
    if (!currentUser) return route.fulfill({ status: 401, json: { message: "No user" } })
    return route.fulfill({ json: makeSession(currentUser).user })
  }
  if (url.includes("/auth/v1/logout")) {
    currentUser = null
    return route.fulfill({ status: 204, body: "" })
  }
  return route.fulfill({ json: {} })
})

await page.route("**/api/club", route => {
  if (route.request().headers().authorization !== "Bearer token-"+userA.id)
    return route.fulfill({status:503,body:""})
  return route.fulfill({json:{visible:false,displayName:"",streak:0,invites:[],members:[],blocked:[]}})
})

await page.route("**/api/sync", async (route) => {
  if (failSync) return route.fulfill({ status: 503, body: "" })
  const auth = route.request().headers()["authorization"] || ""
  const token = auth.replace("Bearer ", "")
  const user = token === "token-" + userA.id ? userA : token === "token-" + userB.id ? userB : null
  if (!user) return route.fulfill({ status: 401, body: "" })
  const body = route.request().postDataJSON()
  if (body.owner !== user.id) return route.fulfill({ status: 403, body: "" })
  const bucket = db.get(user.id)
  for (const row of body.rows) bucket[row.key] = row.payload
  return route.fulfill({ json: bucket, headers: { "Cache-Control": "private, no-store" } })
})

try {
  // 1. Welcome screen when cloud is configured
  await page.goto(base)
  await btn("Создать аккаунт").waitFor()
  await btn("Войти").waitFor()
  await btn("Попробовать без аккаунта").waitFor()
  await page.getByText("Тренировки сохранятся только в этом браузере.").waitFor()

  // 2. Signup asks for email confirmation (never bypassed)
  await click("Создать аккаунт")
  await page.getByLabel("Электронная почта").fill(userA.email)
  await page.getByLabel("Пароль").fill("StrongPass123")
  await page.locator("form button.primary").click()
  await page.getByText("подтверждения аккаунта").waitFor()

  // 3. Login User A via /account and save a profile
  await page.goto(base + "/account")
  await page.getByLabel("Электронная почта").fill(userA.email)
  await page.getByLabel("Пароль").fill("StrongPass123")
  await page.locator("form button.primary").click()
  await btn("Настроить план").waitFor()

  await click("Настроить план")
  await page.getByLabel("Имя", { exact: true }).fill("Алиса")
  await page.locator("#setup-age").fill("27")
  await page.locator("#setup-height").fill("168")
  await page.locator("#setup-weight").fill("60")
  for (let i = 0; i < 6; i++) await click("Далее")
  await click("Определить веса во время тренировок")
  await page.getByText("Привет, Алиса").waitFor()

  await click("Изменить сводку")
  await click("Убрать · Время")
  await click("Готово")
  assert.equal(await page.locator('[data-tile="time"]').count(),0)
  if(process.env.TEST_CLUB){
    await click("Открыть профиль")
    await click("Друзья")
    await click("Пригласить друга")
    await btn("Создать код").waitFor()
    await click("Главная")
  }
  // 4. Verify sync error banner + manual retry
  failSync = true
  await click("Открыть профиль")
  await page.evaluate(() => window.dispatchEvent(new Event("online")))
  await page.locator(".syncBanner.error").waitFor()
  failSync = false
  await page.locator("dialog").getByRole("button", { name: "Повторить", exact: true }).click()
  await page.locator("dialog").getByText("Сохранено в аккаунте").waitFor()
  assert.ok(db.get(userA.id).settings, "User A settings saved to remote store")

  // 5. Logout User A and login User B -> zero leakage from User A!
  await click("Выйти из аккаунта")
  await btn("Войти").waitFor()
  await click("Войти")
  await page.getByLabel("Электронная почта").fill(userB.email)
  await page.getByLabel("Пароль").fill("StrongPass123")
  await page.locator("form button.primary").click()
  await btn("Настроить план").waitFor()
  await page.locator('[data-tile="time"]').waitFor()
  await click("Открыть профиль")
  assert.equal(await btn("Друзья").count(),0)
  await click("Закрыть")
  assert.equal(await page.getByText("Алиса").count(), 0, "User B must never see User A data")

  assert.deepEqual(errors, [])
  console.log("Mocked cloud auth, confirmation, /account return, sync retry and A/B isolation passed")
} finally {
  await browser.close()
}
