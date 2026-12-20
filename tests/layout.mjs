import assert from "node:assert/strict"
import { chromium } from "playwright"

const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await page.getByRole("button", { name: "Попробовать без аккаунта", exact: true }).click()
  await page.waitForSelector(".summary")
  await page.waitForLoadState("networkidle")

  const widths = [1440, 1280, 1024, 820, 768, 430, 402, 390, 360, 320]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(60)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      `Home overflow at ${width}`,
    )
  }

  const click = (name) => page.getByRole("button", { name, exact: true }).first().click()
  for (const width of [320, 390, 402, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const label of [
      "Тренировки",
      "Главная",
      "Упражнения",
      "Питание",
      "Главная",
      "План",
      "Главная",
      "Прогресс",
      "Профиль",
      "Главная",
    ]) {
      await click(label === "Профиль" ? "Открыть профиль" : label)
      await page.waitForSelector(label === "Главная" ? ".summary" : "h1")
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${label} overflow at ${width}`,
      )
      if (label === "Профиль") await click("Закрыть")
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
        await click("Сбросить")
      }
    }
  }

  // Verify free workout on desktop with exercise queue
  await page.setViewportSize({ width: 1440, height: 900 })
  await click("Свободная тренировка")
  await click("Всё хорошо")
  await click("Начать сразу")
  await click("Добавить упражнение")
  await page.getByLabel("Поиск", { exact: true }).fill("Сгибание рук с гантелями")
  await click("Добавить Сгибание рук с гантелями")
  await click("Указать результат")
  await page.getByLabel("Вес одной гантели, кг · Подход 1", { exact: true }).fill("12,5")
  await page.getByLabel("Повторения · Подход 1", { exact: true }).fill("8")
  await click("Сохранить 12,5 кг × 8")
  await click("Пропустить отдых")
  await page.locator(".queue .item").first().waitFor()
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.getByText("100 кг", { exact: true }).first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    "Navigation (5 tabs + avatar), catalog map, desktop queue and decimal entry passed across 10 widths",
  )
} finally {
  await browser.close()
}
