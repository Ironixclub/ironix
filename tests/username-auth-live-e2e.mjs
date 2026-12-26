import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { chromium } from "playwright"

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3034"
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "test-results"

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
assert.ok(SUPABASE_URL && SUPABASE_KEY, "Missing Supabase public env in .env.local")

const suffix = String(Date.now()).slice(-6)
const user1Name = `IronixU1_${suffix}`
const user2Name = `IronixU2_${suffix}`
const pass1 = `IronixPass1!${suffix}`
const pass2 = `IronixPass2!${suffix}`

const createdTokens = []

async function cleanupCreatedAccounts() {
  for (const token of createdTokens) {
    try {
      await fetch(`${BASE_URL}/api/account`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirm: "DELETE" }),
      })
    } catch {
      // best effort cleanup
    }
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true })
  try {
    // 1. Mobile UI: Register User 1 -> capture screenshot -> auto sign-in -> Tour -> Onboarding
    const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page1 = await ctx1.newPage()
    await page1.goto(BASE_URL, { waitUntil: "networkidle" })
    await page1.waitForSelector('input[name="username"]', { timeout: 15000 })
    await page1.screenshot({ path: `${SCREENSHOT_DIR}/auth-username-register-mobile.png` })

    // Register User 1 (strictly 2 fields: username + password)
    await page1.locator('input[name="username"]').fill(user1Name)
    await page1.locator('input[name="password"]').fill(pass1)
    await page1.locator('button[type="submit"]').click()

    // Should immediately sign in (either Tour or Setup appears)
    await page1.waitForSelector('button:has-text("Пропустить"), h1:has-text("О вас")', {
      timeout: 20000,
    })
    const skipBtn = page1.getByRole("button", { name: "Пропустить" })
    if (await skipBtn.isVisible().catch(() => false)) {
      await skipBtn.click()
    }

    // Grab User 1 JWT from browser localStorage for API/RLS verification and cleanup
    const token1 = await page1.evaluate(() => {
      for (const k of Object.keys(localStorage)) {
        if (k.includes("-auth-token")) {
          const parsed = JSON.parse(localStorage.getItem(k) || "{}")
          if (parsed?.access_token) return parsed.access_token
        }
      }
      return ""
    })
    assert.ok(token1, "Real Supabase access_token must exist in session after registration")
    createdTokens.push(token1)

    // Verify /api/auth/me returns username and hasVerifiedEmail: false
    const me1Res = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token1}` },
    })
    assert.equal(me1Res.status, 200)
    const me1 = await me1Res.json()
    assert.equal(me1.username, user1Name)
    assert.equal(me1.hasVerifiedEmail, false)
    const user1Id = me1.id
    assert.ok(user1Id)

    // 2. Duplicate username (different case) + parallel race rejected with 409
    const dupRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: user1Name.toLowerCase(),
        password: pass2,
      }),
    })
    assert.equal(dupRes.status, 409, "Case-insensitive duplicate username must return 409")

    const raceName = `IronixRace_${suffix}`
    const [r1, r2] = await Promise.all([
      fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: raceName, password: pass2 }),
      }),
      fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: raceName.toUpperCase(), password: pass2 }),
      }),
    ])
    const raceStatuses = [r1.status, r2.status].sort((a, b) => a - b)
    assert.deepEqual(raceStatuses, [201, 409], "Concurrent registration must allow only 1 account")
    const winner = r1.status === 201 ? await r1.json() : await r2.json()
    if (winner?.session?.access_token) createdTokens.push(winner.session.access_token)

    // 3. Wrong password rejected with 401
    const badLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: user1Name, password: "WrongPassword!999" }),
    })
    assert.equal(badLoginRes.status, 401, "Wrong password must return 401")

    // 4. Fill profile & save a workout bound to auth.uid() via real /api/sync
    const today = new Date().toISOString().slice(0, 10)
    const sync1 = await fetch(`${BASE_URL}/api/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token1}`,
      },
      body: JSON.stringify({
        version: 2,
        owner: user1Id,
        today,
        timezone: "Europe/Chisinau",
        settings: {
          profile: {
            name: "Максим Тест",
            sex: "male",
            age: 26,
            height: 181,
            weight: 79,
            goal: 0,
            level: 1,
            days: [0, 2, 4],
            minutes: 60,
            style: "split",
            variety: "balanced",
            focus: ["chest"],
            avoid: [],
            gear: [0, 1, 2, 3, 14],
            limitations: "",
            start: today,
            timezone: "Europe/Chisinau",
          },
          needsCalibration: false,
          calibrationMode: "gradual",
          archive: [],
          pauses: [],
        },
        workouts: [
          {
            id: `u1-wk-${suffix}`,
            title: "Верх тела",
            date: today,
            planned: today,
            started: Date.now() - 1800_000,
            end: Date.now() - 60_000,
            restEnd: 0,
            items: [
              {
                id: "bench",
                loadMode: "total",
                pain: false,
                stable: true,
                target: { sets: 2, low: 8, high: 12, rest: 90, rir: 2 },
                sets: [
                  { kg: "65", reps: "10", rir: "2", effort: "Нормально", done: true, slot: 0 },
                ],
              },
            ],
          },
        ],
      }),
    })
    assert.equal(sync1.status, 200)

    // Reload browser -> verify session persists and profile + workout restore
    await page1.reload({ waitUntil: "networkidle" })
    await page1.waitForSelector('button[aria-label="Открыть профиль"]', { timeout: 20000 })
    await page1.locator('button[aria-label="Открыть профиль"]').click()
    await page1.waitForSelector(`text=@${user1Name}`, { timeout: 10000 })
    await page1.screenshot({ path: `${SCREENSHOT_DIR}/auth-username-profile-mobile.png` })

    // Logout -> verify previous account data disappears immediately
    await page1.getByRole("button", { name: "Выйти из аккаунта" }).click()
    await page1.waitForSelector('input[name="username"]', { timeout: 15000 })
    const leftoverKeys = await page1.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("ironix-v1:")),
    )
    assert.equal(leftoverKeys.length, 0, "Logout must clear previous account device cache")
    await ctx1.close()

    // 5. Fresh clean browser context (second device): Login with UPPERCASE username -> full restore!
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page2 = await ctx2.newPage()
    await page2.goto(BASE_URL, { waitUntil: "networkidle" })
    await page2.getByRole("button", { name: "Вход", exact: true }).click()
    await page2.screenshot({ path: `${SCREENSHOT_DIR}/auth-username-login-desktop.png` })
    await page2.locator('input[name="username"]').fill(user1Name.toUpperCase())
    await page2.locator('input[name="password"]').fill(pass1)
    await page2.locator('button[type="submit"]').click()

    await page2.waitForSelector('button[aria-label="Открыть профиль"]', { timeout: 20000 })
    await page2.locator('button[aria-label="Открыть профиль"]').click()
    await page2.waitForSelector('text=Максим Тест', { timeout: 15000 })
    await page2.waitForSelector(`text=@${user1Name}`, { timeout: 10000 })
    await page2.waitForSelector('text=1', { timeout: 5000 })
    await ctx2.close()

    // 6. Register Account 2 -> verify strict RLS isolation across tables (0 rows leaked from Account 1)
    const reg2Res = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: user2Name,
        password: pass2,
        confirmPassword: pass2,
      }),
    })
    assert.equal(reg2Res.status, 201)
    const reg2 = await reg2Res.json()
    const token2 = reg2.session.access_token
    createdTokens.push(token2)

    for (const tbl of ["user_identities", "user_profiles", "workouts", "training_plans", "training_cycles"]) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=*`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token2}` },
      })
      assert.equal(r.status, 200)
      const rows = await r.json()
      const leaked = rows.filter((row) => row.user_id === user1Id || row.owner === user1Id)
      assert.equal(leaked.length, 0, `RLS leak on ${tbl}: User 2 saw User 1's rows!`)
    }

    // Also verify User 2 cannot read auth_rate_limits (401/403 permission denied)
    const rlRes = await fetch(`${SUPABASE_URL}/rest/v1/auth_rate_limits?select=*`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token2}` },
    })
    assert.notEqual(rlRes.status, 200, "auth_rate_limits must not be readable by authenticated users")

    console.log("USERNAME AUTH LIVE E2E PASSED:", JSON.stringify({
      user1: user1Name,
      user2: user2Name,
      caseInsensitiveLogin: true,
      duplicateRejected409: true,
      wrongPassword401: true,
      logoutCacheCleared: true,
      crossDeviceRestore: true,
      rlsIsolation: true,
    }))
  } finally {
    await cleanupCreatedAccounts()
    await browser.close()
  }
}

main().catch(async (err) => {
  await cleanupCreatedAccounts()
  console.error(err)
  process.exit(1)
})
