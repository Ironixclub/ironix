import assert from "node:assert/strict"
import { chromium } from "playwright"
import { mkdir } from "node:fs/promises"
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const folder = "test-results/night/"
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  hasTouch: true,
})
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
page.setDefaultTimeout(6000)
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const resize = (width, height) => page.setViewportSize({ width, height })
const settle = () => page.waitForTimeout(260)
async function shot(name) {
  await settle()
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("dialog[open]")].every((d) => d.scrollWidth <= d.clientWidth + 1),
    ),
    name + " overflow",
  )
  await page.screenshot({ path: folder + name + ".png" })
}
async function both(name, center) {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    await resize(width, height)
    await settle()
    if (center)
      await center.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }))
    else await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
    await shot(name + "-" + width)
  }
}
async function sheet(gear) {
  const sel = gear ? ".geargrid button" : ".list .item"
  const count = gear ? 33 : 69
  assert.equal(await page.locator(sel).count(), count)
  await resize(1320, 900)
  await settle()
  const result = await page.evaluate(
    async ({ sel, gear }) => {
      const grid = document.createElement("div")
      grid.id = "proof"
      grid.style.cssText =
        "position:absolute;top:0;left:0;z-index:99999;width:1320px;display:grid;grid-template-columns:repeat(6,1fr);gap:1px;background:#303031;color:#eee"
      const coords = [],
        assets = new Set()
      document.querySelectorAll(sel).forEach((el, i) => {
        const label = gear ? el.getAttribute("aria-label") : el.querySelector("b").textContent
        const pose = el.querySelector(gear ? ".gear" : ".pose")
        const style = getComputedStyle(pose)
        coords.push(style.backgroundImage + " " + style.backgroundPosition)
        assets.add(style.backgroundImage.slice(5, -2))
        const copy = pose.cloneNode(true)
        copy.style.cssText =
          pose.style.cssText + ";width:" + (gear ? "153px" : "184px") + ";display:block;flex:none;"
        const tile = document.createElement("div")
        tile.style.cssText =
          "display:flex;flex-direction:column;align-items:center;background:#0e0e0f;padding:10px 6px;gap:8px;line-height:1.3;text-align:center;font-size:14px"
        tile.append(copy, document.createTextNode((gear ? i + " · " : "") + label))
        grid.append(tile)
      })
      await Promise.all(
        [...assets].map(async (url) => {
          const img = new Image()
          img.src = url
          await img.decode()
        }),
      )
      document.body.append(grid)
      return { count: new Set(coords).size, assets: [...assets].length }
    },
    { sel, gear },
  )
  assert.equal(result.count, count)
  assert.equal(result.assets, gear ? 2 : 3)
  await page.locator("#proof").screenshot({ path: folder + (gear ? "gear-all" : "poses-all") + ".png" })
  await page.locator("#proof").evaluate((n) => n.remove())
  await resize(390, 844)
  await page.evaluate(() => window.scrollTo(0, 0))
}
try {
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00"))
  await page.goto(base)
  await button("Настроить план").waitFor()
  await page.waitForLoadState("networkidle")
  await both("home")
  await click("Упражнения")
  await sheet(false)
  await page.getByLabel("Поиск", { exact: true }).fill("наклоне")
  assert.equal(await page.locator(".list .item .detailPose").count(), 2)
  await both("search")
  await page.locator(".list .item").first().click()
  await page.locator("dialog .detailPose").first().waitFor()
  await shot("movement")
  await click("Закрыть")
  await click("Под мой профиль")
  await click("Главная")
  await click("Настроить план")
  for (const [i, x] of ["Тест", "28", "171", "68"].entries())
    await page.locator(".setup input").nth(i).fill(x)
  await click("Далее")
  await click("Средний")
  await click("Далее")
  await click("Далее")
  await click("Далее")
  const toggle = page.getByRole("switch")
  assert.equal(await toggle.getAttribute("aria-checked"), "true")
  assert.equal(await page.locator(".formatChoice.on").count(), 1)
  await both("auto")
  await click("Всё тело")
  assert.equal(await toggle.getAttribute("aria-checked"), "false")
  assert.equal(await page.locator(".formatChoice.on").count(), 1)
  await both("manual")
  await toggle.focus()
  assert.ok(
    await toggle.evaluate((el) => el.matches(":focus-visible") || document.activeElement === el),
  )
  await toggle.press("Space")
  assert.equal(await toggle.getAttribute("aria-checked"), "true")
  await click("Далее")
  await both("gear-start")
  await both("gear-transition", page.locator(".geargrid button").nth(15))
  await both("gear-end", page.locator(".geargrid button").last())
  await sheet(true)
  await click("Далее")
  assert.equal(await button("Локоть").count(), 0)
  await both("limits")
  await click("Сзади")
  await button("Карта · Спина").press("Enter")
  await shot("back")
  await button("Карта · Спина").press("Enter")
  await click("Перейти к калибровке")
  await button("Начать калибровку").waitFor()
  await both("calibration")
  await click("Начать калибровку")
  await both("ready")
  await click("Есть дискомфорт или боль")
  await click("Локоть")
  await click("Поясница")
  await page
    .getByRole("status")
    .filter({ hasText: /локоть, поясница/ })
    .waitFor()
  await both("pain")
  assert.equal(await button("Всё хорошо").count(), 0)
  await click("Назад")
  await click("Чувствую усталость")
  await both("tired")
  await click("Назад")
  await click("Всё хорошо")
  assert.equal((await state()).draft.calibration, true)
  assert.equal((await state()).data.settings.profile.elbow, undefined)
  await click("Указать результат")
  await page.locator("#kg0").fill("20")
  await page.locator("#reps0").fill("10")
  assert.equal(await page.locator("#kg0").inputValue(), "20")
  assert.equal(await page.locator("#reps0").inputValue(), "10")
  assert.equal(await page.locator("#reps0").evaluate((el) => document.activeElement === el), true)
  await click("Сохранить 20 кг × 10")
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Открыть личный план")
  await page.locator(".planWeek .item").first().waitFor()
  await both("schedule")
  await click("Главная")
  await both("after")
  await click("Результаты")
  await page.locator(".suggestion .pose").first().waitFor()
  await both("history", page.locator(".suggestion").first())
  await click("Назад")
  await click("Прогресс")
  const field = page.getByLabel("Тип замера")
  await field.selectOption("bodyFat")
  await page
    .getByText(/График появится/)
    .last()
    .waitFor()
  await click("Записать")
  const fat = page.getByLabel("Процент жира, %", { exact: true })
  await fat.fill("100")
  await click("Сохранить замеры")
  await page
    .getByRole("alert")
    .filter({ hasText: /меньше 100/ })
    .waitFor()
  await fat.fill("19,25")
  await page.getByLabel("Талия, см", { exact: true }).fill("77")
  await click("Сохранить замеры")
  await click("Записать")
  await fat.fill("19.5")
  await both("measure")
  await resize(360, 395)
  await fat.focus()
  await fat.scrollIntoViewIfNeeded()
  await shot("short-form")
  await click("Сохранить замеры")
  assert.deepEqual((await state()).data.measurements[0], {
    weight: 68,
    waist: 77,
    bodyFat: 19.5,
    date: "2026-12-18",
  })
  await resize(390, 844)
  await page.evaluate(() => {
    const key = "ironix-v1:guest",
      s = JSON.parse(localStorage.getItem(key))
    s.data.measurements.push(
      { date: "2026-12-17", weight: 68 },
      { date: "2026-12-12", bodyFat: 19.7 },
      { date: "2026-12-05", bodyFat: 19.4 },
    )
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await click("Прогресс")
  await field.selectOption("bodyFat")
  const measure = page.locator("section").filter({ has: field }).last()
  assert.equal(await measure.locator("svg g[role=button]").count(), 3)
  await page.getByText("История замеров").click()
  await both("chart", measure)
  await page.locator(".measureList button").last().click()
  await fat.fill("19,3")
  await click("Сохранить замеры")
  assert.equal((await state()).data.measurements.at(-1).bodyFat, 19.3)
  await click("Открыть профиль")
  await click("Изменить профиль и план")
  await page.locator(".setup input").nth(3).fill("69")
  for (let i = 0; i < 6; i++) await click("Далее")
  await click("Сохранить план")
  await button("Открыть профиль").waitFor()
  const savedMeasure = (await state()).data.measurements[0]
  assert.equal(savedMeasure.weight, 69)
  assert.equal(savedMeasure.bodyFat, 19.5)
  assert.equal(savedMeasure.waist, 77)
  await click("Тренировки")
  await click("Свободная тренировка")
  await click("Есть дискомфорт или боль")
  await click("Колено")
  await click("Отдохнуть сегодня")
  const saved = await state()
  assert.deepEqual(saved.data.settings.restDays, ["2026-12-18"])
  assert.equal(saved.data.settings.profile.regions, undefined)
  assert.equal(saved.draft, undefined)
  assert.deepEqual(errors, [])
  console.log(
    "Verified 33 equipment images, 69 movement images, format switch, calibration, temporary pain and fatigue, free session rest, history and body fat on mobile/desktop",
  )
} catch (error) {
  await page.screenshot({ path: folder + "failure.png" })
  throw error
} finally {
  await browser.close()
}
