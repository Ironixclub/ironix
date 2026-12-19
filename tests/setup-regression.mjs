import assert from "node:assert/strict"
import { chromium } from "playwright"

const base = process.env.BASE_URL || "http://127.0.0.1:3030"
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

try {
  // === Test A: Setup draft loss regression (avatar overlay, reload, separate storage, edit existing plan) ===
  await page.goto(base)
  await click("Попробовать без аккаунта")
  await click("Составить план")

  await page.getByLabel("Имя", { exact: true }).fill("Артём")
  await page.locator("#setup-age").fill("29")
  await page.locator("#setup-height").fill("180")
  await page.locator("#setup-weight").fill("78,5")
  await click("Далее")
  await click("Средний")
  await click("Далее")
  await click("Развитие силы")
  await click("Грудь")
  await page.locator(".setup small").filter({ hasText: "Шаг 3 из 7" }).waitFor()

  // Avatar opens Profile OVER Setup without unmounting Setup
  await click("Открыть профиль")
  await page.locator("dialog[open]").waitFor()
  await page.getByRole("button", { name: "Вернуться к настройке", exact: true }).click()
  await page.locator(".setup small").filter({ hasText: "Шаг 3 из 7" }).waitFor()
  assert.equal(await btn("Развитие силы").getAttribute("aria-pressed"), "true")
  assert.equal(await btn("Грудь").getAttribute("aria-pressed"), "true")

  // Reload restores exact step and entered values
  await page.reload()
  await page.locator(".setup small").filter({ hasText: "Шаг 3 из 7" }).waitFor()
  assert.equal(await btn("Развитие силы").getAttribute("aria-pressed"), "true")
  assert.equal(await btn("Грудь").getAttribute("aria-pressed"), "true")

  // Back to Step 1 confirms every field survived
  await click("Назад")
  await click("Назад")
  assert.equal(await page.getByLabel("Имя", { exact: true }).inputValue(), "Артём")
  assert.equal(await page.locator("#setup-age").inputValue(), "29")
  assert.equal(await page.locator("#setup-height").inputValue(), "180")
  assert.equal(await page.locator("#setup-weight").inputValue(), "78,5")

  // Saved plan storage is NOT overwritten while editing setup draft
  assert.equal(await page.evaluate(() => localStorage.getItem("ironix-v1:guest")), null)
  assert.ok(await page.evaluate(() => !!localStorage.getItem("ironix-v1:guest:setup-draft")))

  // Advance through steps; ensure today is scheduled; Step 5 empty exclusions -> just "Далее"
  await click("Далее")
  await click("Далее")
  await click("Далее")
  const todayIdx = await page.evaluate(() => (new Date().getDay() + 6) % 7)
  const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
  const todayChip = page.getByRole("button", { name: dayNames[todayIdx], exact: true })
  if ((await todayChip.getAttribute("aria-pressed")) !== "true") await todayChip.click()
  await click("Далее")
  await click("Весь зал")
  await click("Далее")
  await page.getByText("Если ограничений нет, просто нажмите «Далее».").waitFor()
  await click("Далее")
  await page.getByRole("heading", { name: "Первая неделя", level: 1 }).waitFor()
  await click("Сохранить и открыть план")

  // Setup draft is cleared after successful save
  await page.getByText("Привет, Артём").waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem("ironix-v1:guest:setup-draft")), null)

  // Editing existing plan keeps old plan active until saved, and confirmed reset clears draft
  await click("Открыть профиль")
  await click("Изменить программу")
  await page.getByLabel("Имя", { exact: true }).fill("НовоеИмя")
  await click("Далее")
  await page.reload()
  await page.locator(".setup small").filter({ hasText: "Шаг 2 из 7" }).waitFor()
  const savedWhileEditing = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ironix-v1:guest")).data.settings.profile.name,
  )
  assert.equal(savedWhileEditing, "Артём")
  await click("Отмена")
  await page.getByText("Незавершённая настройка").waitFor()
  await click("Сбросить черновик")
  await page.getByText("Привет, Артём").waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem("ironix-v1:guest:setup-draft")), null)

  // === Test B: Short workout path (first measurement explanation, skip, edit in rest, 1-tap set 2 without duplicates) ===
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
  await page.getByText("подберите комфортный вес с запасом 2–3 повтора").waitFor()
  await btn("Пропустить замер").waitFor()

  // Record Set 1 via first measurement
  await click("Указать результат")
  await page.getByText("Первый замер: введите комфортный вес без проверки максимума.").waitFor()
  await page.locator("#kg0").fill("30")
  await page.locator("#reps0").fill("8")
  await click("Сохранить 30 кг × 8")

  // Rest -> Edit Set 1 -> verify Set 2 prefill updates to corrected weight
  await page.getByText("Отдых между подходами").waitFor()
  await click("Исправить · 30 кг × 8")
  await page.getByRole("button", { name: "Ввести вручную", exact: true }).click()
  await page.locator("#kg0").fill("35")
  await click("Сохранить 35 кг × 8")
  await click("Пропустить отдых")
  await btn("Записать · 35 кг × 8").waitFor()

  // Double-tap protection: rapid double click logs EXACTLY 1 set (total 2 sets, zero duplicates)
  await page.waitForTimeout(400)
  await page.locator(".sessionDock .primary").dblclick({ delay: 20 })
  await page.getByText("Отдых между подходами").waitFor()
  const activeDraft = await page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")).draft)
  const loggedSets = activeDraft.items[0].sets.filter((s) => s.done)
  assert.equal(loggedSets.length, 2, "Expected exactly 2 completed sets without duplicates")
  assert.equal(loggedSets[0].kg, "35")
  assert.equal(loggedSets[1].kg, "35")

  // Finish -> Save -> History shows 1 workout & 2 sets
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.getByText("Один шаг на следующий раз").waitFor()
  await click("Готово")
  await click("Прогресс")
  await page.getByRole("heading", { name: "История", exact: true }).waitFor()
  const savedState = await page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
  assert.equal(savedState.data.history.length, 1)
  assert.equal(savedState.data.history[0].items[0].sets.filter((s) => s.done).length, 2)

  assert.deepEqual(errors, [])
  console.log("Setup draft regression (overlay, reload, edit/reset isolation) and short workout path (no duplicates) passed")
} finally {
  await browser.close()
}
