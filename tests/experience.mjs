import assert from "node:assert/strict"
import { chromium } from "playwright"
const browser = await chromium.launch({ channel: "chrome" })
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
})
page.setDefaultTimeout(9000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const screen = async (name) => {
  await page.waitForTimeout(160)
  await page.screenshot({ path: "test-results/qa-" + name + ".png" })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name)
}
const viewports = [
  [320, 568],
  [360, 640],
  [390, 844],
  [402, 874],
  [430, 820],
  [768, 720],
  [1280, 800],
  [1440, 900],
]
async function resize(width, height) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => window.scrollTo(0, 0))
}

try {
  await page.goto(base)
  await page.getByText("Локальный режим").waitFor()
  await screen("welcome")
  await click("Попробовать без аккаунта")
  await click("Настроить план")

  await page.getByLabel("Имя", { exact: true }).fill("Тест")
  await page.locator("#setup-age").fill("29")
  await page.locator("#setup-height").fill("172")
  await page.locator("#setup-weight").fill("73")
  await click("Далее")
  await click("Далее")
  await click("Снижение веса")
  await page.getByText(/Для снижения веса/).waitFor()
  // Priorities available on ANY goal (including Снижение веса!)
  await click("Сзади")
  await page.getByRole("button", { name: "Карта · Спина" }).first().press("Enter")
  await screen("map")
  await click("Далее")
  await click("Тяни, толкай, ноги")
  await click("Далее")
  await click("Очистить")
  await page.locator(".extraGear summary").click()
  await page.getByLabel("Другое оборудование").fill("бабочка")
  await click("Добавить · Бабочка")
  await page.locator(".extraGear summary").click()
  for (const [width, height] of viewports) {
    await resize(width, height)
    const last = page.locator(".geargrid button").last()
    await last.scrollIntoViewIfNeeded()
    await screen("gear-" + width)
  }
  await resize(390, 844)
  await click("Далее")
  // Conflict diagnosis shown clearly with actionable fixes
  await page.getByText(/Обнаружено ограничение расписания/).waitFor()
  await click("Далее")
  await page.getByRole("heading", { name: "Первая неделя", level: 1 }).waitFor()
  await page.getByRole("button", { name: /Пройти калибровочную тренировку/ }).click()
  await click("Всё хорошо")
  await click("Начать сразу")

  const saved = await state()
  assert.equal(saved.data.settings.profile.regions, undefined)
  assert.deepEqual(saved.data.settings.profile.focus, ["back"])
  assert.equal(saved.data.settings.profile.style, "ppl")
  assert.deepEqual(saved.data.settings.profile.gear, [15])

  await click("Параметры упражнения")
  await page.getByLabel("Шаг веса, кг").selectOption("1.25")
  await click("Добавить разминку")
  assert.equal((await state()).draft.items[0].kgStep, 1.25)
  assert.equal((await state()).draft.items[0].sets[0].done, false)

  for (const [width, height] of viewports) {
    await resize(width, height)
    await page.locator(".setCard").waitFor()
    await screen("work-" + width + "-" + height)
    const dock = await button("Указать результат").boundingBox()
    assert.ok(dock.y + dock.height <= height + 2 && dock.height >= 44, "CTA " + width)
  }

  await resize(390, 844)
  await click("Указать результат")
  await page.locator("#kg0").fill("12,5")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 12,5 кг × 10")
  await click("Пропустить отдых")
  await click("Указать результат")
  await page.locator("#kg1").fill("20")
  await page.locator("#reps1").fill("10")
  await click("Сохранить 20 кг × 10")
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Открыть личный план")
  await page.locator(".planWeek .item").first().waitFor()
  await screen("plan")

  // 28-day repeat reminder & postpone
  const first = await state()
  const future = new Date(first.data.history[0].date + "T12:00:00")
  future.setDate(future.getDate() + 28)
  await page.clock.setFixedTime(future)
  await page.reload()
  await click("Отложить на неделю")
  await page.reload()
  assert.equal(await button("Повторные замеры").count(), 0)
  future.setDate(future.getDate() + 7)
  await page.clock.setFixedTime(future)
  await page.reload()
  await click("Повторные замеры")
  await click("Всё хорошо")
  await click("Начать сразу")
  await click("Указать результат")
  await page.locator("#kg0").fill("18")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 18 кг × 10")
  await page.getByLabel("Запас 1", { exact: true }).selectOption("3")
  await page.getByLabel("Техника стабильна во всех подходах").check()
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Применить 18 кг")
  await page.getByText("Рабочий вес обновлён.").waitFor()

  // Profile EER calculator (19+)
  await click("Открыть профиль")
  await page.locator(".energy summary").click()
  await page.locator(".energy select").nth(0).selectOption("female")
  await page.locator(".energy select").nth(1).selectOption("1")
  assert.equal(await page.locator(".energy [role=status] b").count(), 0)
  await page.locator(".energy input").check()
  await page.locator(".energy [role=status] b").waitFor()
  assert.equal((await state()).data.settings.profile.sex, undefined)

  assert.deepEqual(errors, [])
  console.log("Guest preferences, priorities, conflict diagnosis, warmup, recalibration and EER passed")
} finally {
  await browser.close()
}
