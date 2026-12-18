import assert from "node:assert/strict"
import { chromium } from "playwright"
const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text())
  })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await page.waitForSelector("h1")
  await page.waitForLoadState("networkidle")
  for (const width of [1440, 1280, 1024, 820, 768, 430, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 990 })
    await page.screenshot({ path: "test-results/ironix-" + width + ".png" })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    console.log("Home layout passed", width)
  }
  const click = (name) => page.getByRole("button", { name, exact: true }).first().click()
  for (const width of [320, 360, 390, 430, 768, 820, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const label of ["Тренировки", "Упражнения", "Питание", "Прогресс", "Профиль", "Главная"]) {
      await click(label === "Профиль" && width <= 1100 ? "Открыть профиль" : label)
      await page.waitForSelector("h1")
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        label + " at " + width,
      )
      if (label === "Упражнения") {
        await page.getByLabel("Поиск", { exact: true }).fill("жим лежа")
        assert.ok((await page.locator(".list .item").count()) > 0)
        await page.getByLabel("Инвентарь").selectOption("1")
        assert.equal(await page.locator(".list .item").count(), 1)
        await click("Сбросить")
        const map = page.locator(".mapFilter")
        if (!(await map.evaluate((el) => el.open))) await map.locator("summary").click()
        await map.getByRole("button", { name: "Карта · Грудь" }).press("Enter")
        assert.equal(await page.getByLabel("Мышцы", { exact: true }).inputValue(), "chest")
      }
    }
  }
  await click("Демо · Верх тела")
  await click("Всё хорошо")
  await click("Указать результат")
  await page.getByLabel("Вес одной гантели, кг · Подход 1", { exact: true }).fill("12,5")
  await page.getByLabel("Повторения · Подход 1", { exact: true }).fill("8")
  await click("Сохранить 12,5 кг × 8")
  await click("Пропустить")
  await page.locator(".queue .item").nth(1).click()
  await page.reload()
  await click("Продолжить")
  await page.getByText("Упражнение 2 из 6").waitFor()
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.getByText("100 кг", { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log("Navigation, anatomy, equipment, desktop workout and decimal entry passed")
} finally {
  await browser.close()
}
