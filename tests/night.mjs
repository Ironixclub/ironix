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
page.setDefaultTimeout(9000)
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const resize = (width, height) => page.setViewportSize({ width, height })
const settle = () => page.waitForTimeout(160)

async function verifyAtlas(isGear) {
  const sel = isGear ? ".geargrid button" : ".list .item"
  const count = isGear ? 33 : 69
  assert.equal(await page.locator(sel).count(), count)
  await resize(1320, 900)
  await settle()
  const result = await page.evaluate(
    async ({ sel, isGear }) => {
      const coords = [],
        assets = new Set()
      document.querySelectorAll(sel).forEach((el) => {
        const pose = el.querySelector(isGear ? ".gear" : ".pose")
        const style = getComputedStyle(pose)
        coords.push(style.backgroundImage + " " + style.backgroundPosition)
        assets.add(style.backgroundImage.slice(5, -2))
      })
      await Promise.all(
        [...assets].map(async (url) => {
          const img = new Image()
          img.src = url
          await img.decode()
        }),
      )
      return { count: new Set(coords).size, assets: [...assets].length }
    },
    { sel, isGear },
  )
  const cells = await page.locator(sel).evaluateAll(
    (items, isGear) =>
      items.map((el) => {
        const pose = el.querySelector(isGear ? ".gear" : ".pose"),
          style = getComputedStyle(pose)
        return {
          title: isGear ? el.getAttribute("aria-label") : el.querySelector("b").textContent,
          url: style.backgroundImage,
          position: style.backgroundPosition,
          size: style.backgroundSize,
          ratio: style.aspectRatio,
        }
      }),
    isGear,
  )
  const contact = await browser.newPage({ viewport: { width: 1200, height: 500 } })
  await contact.setContent(
    '<body style="background:#101114;display:grid;grid-template-columns:repeat(6,1fr);font:16px Arial;color:#eee;text-align:center;gap:15px;padding:20px">',
  )
  await contact.evaluate(async (rows) => {
    for (const { title, url, position, size, ratio } of rows) {
      const tile = document.createElement("div"),
        image = document.createElement("div")
      Object.assign(image.style, {
        backgroundImage: url,
        backgroundSize: size,
        backgroundPosition: position,
        backgroundRepeat: "no-repeat",
        aspectRatio: ratio,
        borderRadius: "10px",
        marginBottom: "6px",
      })
      tile.append(image, title)
      document.body.appendChild(tile)
    }
    await Promise.all(
      [...new Set(rows.map((item) => item.url))].map((src) => {
        const img = new Image()
        img.src = src.slice(5, -2)
        return img.decode()
      }),
    )
  }, cells)
  await contact.screenshot({
    path: folder + (isGear ? "machines" : "movements") + ".png",
    fullPage: true,
  })
  await contact.close()
  assert.equal(result.count, count)
  assert.equal(result.assets, isGear ? 2 : 3)
  await resize(390, 844)
}

try {
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00"))
  await page.goto(base)
  await click("Попробовать без аккаунта")
  await page.waitForLoadState("networkidle")

  // Verify all 69 movement poses via Тренировки → Каталог
  await click("Тренировки")
  await click("Каталог")
  await verifyAtlas(false)

  // Setup: verify format switch & all 33 equipment thumbnails
  await click("Главная")
  await click("Настроить план")
  await page.getByLabel("Имя", { exact: true }).fill("Тест")
  await page.locator("#setup-age").fill("28")
  await click("Мужской")
  await click("Пропустить")
  await page.locator("#setup-height").fill("171")
  await page.locator("#setup-weight").fill("68")
  await click("Далее")
  await click("Средний")
  await click("Далее")
  await click("Далее")
  const toggle = page.getByRole("switch")
  assert.equal(await toggle.getAttribute("aria-checked"), "true")
  await click("Всё тело")
  assert.equal(await toggle.getAttribute("aria-checked"), "false")
  await toggle.focus()
  await toggle.press("Space")
  assert.equal(await toggle.getAttribute("aria-checked"), "true")
  await click("Далее")
  await verifyAtlas(true)
  await click("Далее")
  await click("Далее")
  await click("Определить веса во время тренировок")
  await page.getByText("Привет, Тест").waitFor()

  assert.equal((await state()).data.settings.profile.sex, "male")
  assert.equal((await state()).data.measurements[0].bodyFat, undefined)
  // Complete one workout so Progress displays measurements & charts
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
  await click("Указать результат")
  await page.locator("#kg0").fill("20")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 20 кг × 10")
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Готово")
  await page.getByText("Завершено сегодня", { exact: false }).waitFor()
  await page.screenshot({ path: folder + "done.png" })

  await click("Прогресс")
  const field = page.getByLabel("Тип замера")
  await field.selectOption("bodyFat")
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
  assert.equal((await state()).data.measurements[0].bodyFat, 19.25)

  await field.evaluate((el) => el.scrollIntoView({ block: "center" }))
  await settle()
  await page.screenshot({ path: folder + "measurements.png" })
  assert.deepEqual(errors, [])
  console.log("Verified 33 equipment images, 69 movement images, format switch, setup and measurements")
} finally {
  await browser.close()
}
