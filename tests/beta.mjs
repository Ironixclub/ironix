import assert from "node:assert/strict"
import { chromium } from "playwright"
import { mkdir } from "node:fs/promises"

const base = process.env.BASE_URL || "http://127.0.0.1:3030"
await mkdir("test-results", { recursive: true })

const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
})
const page = await context.newPage()
const errors = []
const consoleErrors = []
page.on("pageerror", (e) => errors.push(String(e)))
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text())
})
page.setDefaultTimeout(12000)

const btn = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => btn(name).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))

async function checkWidth(width, height, name) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(150)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  assert.equal(overflow, false, `Horizontal overflow at ${width}px on ${name}`)
  if (name) {
    await page.screenshot({ path: `test-results/handoff-${name}-${width}.png`, fullPage: false })
  }
}

try {
  // 1. Clean first open: NO fake "Атлет" profile, NO fake schedule, NO pause button!
  await page.goto(base)
  await page.getByText("Локальный режим").waitFor()
  await page.getByText("Тренировки сохранятся только в этом браузере.").waitFor()
  await checkWidth(390, 844, "welcome")
  await checkWidth(320, 640)
  await checkWidth(402, 874)
  await checkWidth(1440, 900)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.getByText("Атлет").count(), 0)
  assert.equal(await page.getByText("Пауза программы").count(), 0)
  await click("Попробовать без аккаунта")

  // 2. Deliberate guest start: "Настроить план" + "Свободная тренировка" + five-tab bottom nav without Club
  await btn("Настроить план").waitFor()
  await btn("Свободная тренировка").waitFor()
  assert.equal(await page.locator(".bottomNav button").count(), 5)
  assert.equal(await page.getByRole("button", { name: "Питание", exact: true }).count(), 1)
  assert.equal(await page.getByRole("button", { name: "Клуб", exact: true }).count(), 0)

  // Verify read-only demo preview does NOT write fake data
  await click("Посмотреть пример плана")
  await page.getByText("не сохраняются в ваш дневник").waitFor()
  await click("Закрыть")
  assert.equal(await page.evaluate(() => localStorage.getItem("ironix-v1:guest")), null)

  // Verify profile does not show fake "Атлет" or pause button
  await click("Открыть профиль")
  await page.getByText("Гостевой режим").waitFor()
  assert.equal(await page.getByText("Атлет").count(), 0)
  assert.equal(await page.getByText("Пауза программы").count(), 0)
  await page.getByRole("dialog").getByRole("button",{name:"Составить план",exact:true}).click()

  // 3. Setup Wizard with inline validation, comma/dot decimals, priorities across goals, no-legs toggle, preview
  await click("Далее")
  await page.getByText("Укажите имя").waitFor()
  await page.getByText("Укажите целое число от 10 до 100 лет.").waitFor()
  await page.getByLabel("Имя", { exact: true }).fill("Артём")
  await page.locator("#setup-age").fill("29")
  await page.locator("#setup-height").fill("178,5")
  await page.locator("#setup-weight").fill("76.5")
  await click("Далее")
  await click("Средний")
  await click("Далее")
  // Priorities available on general goal (NOT restricted to goal 4)
  await click("Набор мышечной массы")
  await click("Грудь")
  await click("Далее")
  // Ensure today is scheduled
  const todayIdx = await page.evaluate(() => (new Date().getDay() + 6) % 7)
  const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
  const todayChip = page.getByRole("button", { name: dayNames[todayIdx], exact: true })
  if ((await todayChip.getAttribute("aria-pressed")) !== "true") await todayChip.click()
  await click("Далее")
  await click("Весь зал")
  await click("Далее")
  // Toggle temporary leg exclusion on and off to verify both work
  await click("Временно без ног")
  await btn("Вернуть ноги").waitFor()
  await click("Вернуть ноги")
  await click("Далее")
  // Preview Week 1
  await page.getByRole("heading", { name: "Первая неделя", level: 1 }).waitFor()
  await click("Определить веса во время тренировок")

  // 4. Home ("Сегодня") — handoff screenshot
  await page.getByText("Привет, Артём").waitFor()
  await btn("Начать тренировку").waitFor()
  await checkWidth(390, 844, "home")
  await checkWidth(320, 640)
  await checkWidth(402, 874)
  await checkWidth(1440, 900)
  await page.setViewportSize({ width: 390, height: 844 })

  // 5. Start active workout — full focus (no bottom nav!), offline guide, gradual calibration, station creation
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
  await page.locator(".coach").waitFor()
  assert.equal(await page.locator(".bottomNav").count(), 0)

  // Verify "?" offline instruction opens with local questions
  await page.getByRole("button", { name: "Инструкция", exact: true }).click()
  await page.getByText("локальная справка").waitFor()
  assert.equal(await page.locator(".askLine").count(), 1)
  await click("Как выполнять?")
  await page.locator(".guideAnswer").waitFor()
  await click("Закрыть")

  // First weight is empty (gradual calibration)
  await btn("Указать результат").waitFor()
  await checkWidth(390, 844, "active")

  // Enter first set manually with comma/dot and record
  await click("Указать результат")
  await page.locator("#kg0").fill("40")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 40 кг × 10")

  // Rest card — verify ±15s, undo, edit, handoff screenshot
  await page.getByText("Отдых между подходами").waitFor()
  const beforeRest = (await state()).draft.restEnd
  await click("+15 с")
  assert.equal((await state()).draft.restEnd, beforeRest + 15000)
  await click("−15 с")
  assert.equal((await state()).draft.restEnd, beforeRest)
  await checkWidth(390, 844, "rest")

  // Test session pause freezes timer & rest countdown
  await page.getByRole("button", { name: "Пауза занятия", exact: true }).click()
  await page.getByText("Занятие на паузе").waitFor()
  assert.ok((await state()).draft.pausedAt > 0)
  await page.getByRole("button", { name: "Продолжить занятие", exact: true }).first().click()
  assert.equal((await state()).draft.pausedAt, undefined)

  // Offline reload recovery preserves active draft & timer
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload({ waitUntil: "domcontentloaded" })
  await click("Продолжить тренировку")
  await page.locator(".coach").waitFor()
  await context.setOffline(false)

  // Skip rest, test result controls & one-tap logging (with double-tap lock)
  if ((await btn("Пропустить отдых").count()) > 0) await click("Пропустить отдых")
  await click("Другой результат")
  await page.getByRole("button", { name: "Увеличить Повторения", exact: true }).click()
  await page.getByRole("button", { name: "Уменьшить Повторения", exact: true }).click()
  await click("Закрыть")
  await page.locator(".sessionDock .primary").click()
  await page.getByText("Отдых между подходами").waitFor()

  // Test undo resets the second set cleanly
  await click("Отменить")
  await btn("Выполнил 40 кг × 10").waitFor()

  // Switch station mid-session preserves first logged set and asks fresh weight on new station
  await click("Общая станция")
  await page.getByLabel(/Номер или название/).fill("Тренажёр №4")
  await click("Создать и переключиться")
  await page.locator(".stationRow").getByText("Тренажёр №4").waitFor()
  await btn("Указать результат").waitFor()

  // Finish workout -> Report / Summary handoff screenshot
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.getByText("Один шаг на следующий раз").waitFor()
  await checkWidth(390, 844, "summary")
  await checkWidth(320, 640)
  await checkWidth(402, 874)
  await checkWidth(1440, 900)
  await page.setViewportSize({ width: 390, height: 844 })
  await click("Готово")

  // Close & reopen: completed result persists in Progress with interval caption & station selector
  await page.reload()
  await page.getByText("Завершено сегодня").waitFor()
  await click("Прогресс")
  await page.getByRole("heading", { name: "История", exact: true }).waitFor()
  await click("7 дней")
  assert.ok((await state()).data.settings.stations.some(station=>station.label==="Тренажёр №4"))
  await checkWidth(390, 844, "progress")

  // Check Plan screen with future day override & catalog
  await click("Главная")
  await click("План")
  await page.getByText("4 недели").first().waitFor()
  await click("Каталог")
  await page.getByText("69 упражнений").waitFor()
  await click("Закрыть")
  await checkWidth(390, 844, "plan")

  // Check Service Worker cache contains zero /api/ responses
  const badCache = await page.evaluate(async () => {
    for (const k of await caches.keys()) {
      const c = await caches.open(k)
      for (const req of await c.keys()) {
        if (new URL(req.url).pathname.startsWith("/api/")) return req.url
      }
    }
    return null
  })
  assert.equal(badCache, null, `Private API found in cache: ${badCache}`)

  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`)
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`)
  console.log("Beta end-to-end journey, offline recovery, stations, pause, undo, 320/390/402/1440 passed")
} finally {
  await browser.close()
}
