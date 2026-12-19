import { chromium, webkit } from "playwright"
import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const browser = process.env.WEBKIT
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch({ channel: "chrome" })
const out = "test-results/fitness/" + (process.env.WEBKIT ? "webkit-" : "")
await mkdir("test-results/fitness", { recursive: true })
const context = await browser.newContext({
  viewport: { width: 402, height: 874 },
  hasTouch: true,
  isMobile: true,
  reducedMotion: "reduce",
})
const page = await context.newPage()
page.setDefaultTimeout(7000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const btn = (name) => page.getByRole("button", { name, exact: true }).last()
const tap = (name) => btn(name).click()
const shot = async (name) => {
  await page.waitForTimeout(120)
  await page.screenshot({ path: out + name + ".png" })
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    name + " overflow",
  )
}
const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const order = () => page.locator("[data-tile]").evaluateAll((nodes) => nodes.map((n) => n.dataset.tile))
const drag = async (a, b) => {
  const x = await page.locator(a).boundingBox(),
    y = await page.locator(b).boundingBox()
  await page.mouse.move(x.x + x.width / 2, x.y + x.height / 2)
  await page.mouse.down()
  await page.mouse.move(y.x + y.width / 2, y.y + y.height / 2, { steps: 16 })
  await page.mouse.up()
}
try {
  await page.goto(base)
  await tap("Попробовать без аккаунта")
  await page.waitForLoadState("networkidle")
  const nav = page.locator(".bottomNav")
  assert.equal(await nav.locator("button").count(), 2)
  for (const [width, height] of [
    [320, 568],
    [375, 812],
    [440, 956],
    [1440, 900],
    [402, 874],
  ]) {
    await page.setViewportSize({ width, height })
    await shot("summary-" + width)
    const rect = await nav.boundingBox()
    assert.ok(rect.height >= 62 && rect.height <= 66)
    assert.ok(Math.abs(rect.width - Math.min(width * 0.78, 390)) < 2)
  }
  const avatar = await btn("Открыть профиль").boundingBox()
  await page.evaluate(() => scrollTo(0, 250))
  await page.waitForTimeout(100)
  const scroll = await page.evaluate(() => scrollY)
  assert.equal((await btn("Открыть профиль").boundingBox()).x, avatar.x)
  await drag("[data-route=home]", "[data-route=workouts]")
  await btn("Создать тренировку").waitFor()
  await btn("Тренировка").press("ArrowLeft")
  await btn("Изменить сводку").waitFor()
  assert.equal(await page.evaluate(() => scrollY), scroll)
  await tap("Изменить сводку")
  assert.equal(await nav.isVisible(), false)
  await drag("[data-tile=volume] .tileBody", "[data-tile=time] .tileBody")
  assert.deepEqual(await order(), ["rings", "time", "volume", "history"])
  await tap("Убрать · Занятия")
  await tap("Добавить блок")
  await page.locator("dialog").getByRole("button", { name: "Серия" }).click()
  await tap("Готово")
  await page.reload()
  await btn("Изменить сводку").waitFor()
  assert.deepEqual(await order(), ["rings", "time", "volume", "streak"])
  await tap("Изменить сводку")
  await tap("Стандартный набор")
  await tap("Отмена")
  assert.deepEqual(await order(), ["rings", "time", "volume", "streak"])
  await tap("Тренировка")
  await tap("Создать тренировку")
  await page.getByLabel("Название", { exact: true }).fill("Мой сплит")
  for (const exercise of ["Тяга верхнего блока", "Жим штанги лёжа"]) {
    await tap("Упражнение")
    await page.getByLabel("Поиск", { exact: true }).fill(exercise)
    await tap("Добавить " + exercise)
  }
  await tap("Раньше · Жим штанги лёжа")
  await tap("Параметры · Жим штанги лёжа")
  await page.getByLabel("Повторения", { exact: true }).fill("9")
  await page.locator("dialog[open] dialog input").nth(2).fill("42,5")
  await page.getByLabel("Отдых, с").fill("75")
  await tap("Применить")
  await shot("builder")
  await tap("Сохранить")
  await tap("Изменить")
  await page.getByLabel("Название", { exact: true }).fill("Жим и тяга")
  await tap("Сохранить")
  await tap("Только сегодня")
  await tap("Начать · Жим и тяга")
  await tap("Всё хорошо")
  await tap("Отменить запуск")
  assert.equal((await read())?.draft, undefined)
  await tap("Начать · Жим и тяга")
  await tap("Всё хорошо")
  await page.locator(".coach").waitFor()
  const draft = (await read()).draft
  assert.deepEqual(
    draft.items.map((x) => x.id),
    ["bench", "pulldown"],
  )
  assert.equal(draft.planned, undefined)
  assert.equal(draft.items[0].sets[0].kg, "42.5")
  assert.equal(draft.items[0].target.rest, 75)
  await page.locator(".stepperBox input").first().fill("42.5")
  for (let i = 0; i < 3; i++) {
    await tap("Записать · 42,5 кг × 9")
    if (!i) await shot("custom-rest")
    if (i < 2) await tap("Пропустить отдых")
  }
  await tap("Исправить подход 2")
  await tap("Ввести вручную")
  await page.locator("#reps1").fill("8")
  await tap("Сохранить 42,5 кг × 8")
  await tap("Пауза занятия")
  const frozen = (await read()).draft
  await tap("Свернуть")
  await tap("Тренировка")
  await tap("Изменить")
  await page.getByLabel("Название", { exact: true }).fill("Завтра")
  await tap("Сохранить")
  await tap("Изменить шаблон")
  assert.deepEqual((await read()).draft, frozen)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload({ waitUntil: "domcontentloaded" })
  await tap("Вернуться к занятию")
  assert.equal((await read()).draft.id, draft.id)
  await tap("Продолжить занятие")
  assert.ok((await read()).draft.pausedMs > 0)
  await tap("Завершить")
  await tap("Сохранить тренировку")
  await tap("Готово")
  const saved = await read()
  assert.equal(saved.data.history.length, 1)
  assert.equal(saved.data.history[0].id, draft.id)
  assert.equal(saved.data.history[0].title, "Жим и тяга")
  assert.deepEqual(
    saved.data.history[0].items[0].sets.filter((x) => x.done).map((x) => x.reps),
    ["9", "8", "9"],
  )
  assert.equal(saved.draft, undefined)
  await context.setOffline(false)
  await tap("Время")
  assert.equal(await page.getByLabel("Показатель", { exact: true }).inputValue(), "time")
  await tap("30 дней")
  await tap("Сводка")
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "20px"
    scrollTo(0, 0)
  })
  await shot("large-text")
  await tap("Тренировка")
  await shot("large-workouts")
  assert.deepEqual(errors, [])
  console.log("Fitness tabs, drag, template snapshot, pause and offline recovery passed")
} catch (e) {
  await page.screenshot({ path: out + "failure.png" })
  throw e
} finally {
  await browser.close()
}
