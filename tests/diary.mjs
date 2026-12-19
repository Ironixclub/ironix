import { chromium } from "playwright"
import assert from "node:assert/strict"

const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  locale: "ru-RU",
  hasTouch: true,
})
const page = await context.newPage()
const errors = []
const apiRequests = []
page.on("pageerror", (err) => errors.push(err.message))
page.on("request", (req) => {
  if (req.url().includes("/api/mentor") || req.url().includes("/api/food")) {
    apiRequests.push(req.url())
  }
})
page.setDefaultTimeout(9000)
const button = (name) => page.getByRole("button", { name, exact: true }).last()
const click = (name) => button(name).click()

try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await click("Попробовать без аккаунта")
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

  // Free-beta boundary: nutrition, photo upload and AI chat entry points are hidden
  assert.equal(await page.getByRole("button", { name: "Питание", exact: true }).count(), 0)
  assert.equal(await page.getByRole("button", { name: "Добавить еду", exact: true }).count(), 0)

  // Open exercise catalog via План and verify offline instructions without model/network
  await click("План")
  await click("Каталог")
  await page.getByLabel("Поиск", { exact: true }).fill("жим от груди в тренажёре")
  await page.locator("dialog .list .item").first().click()
  await click("Инструкция и разбор")
  await page.getByText("работает офлайн без ИИ").waitFor()
  assert.equal(await page.locator(".askLine").count(), 0)
  await click("Как настроить?")
  await page.locator(".guideAnswer").waitFor()
  await click("Закрыть")
  await click("Закрыть")
  await click("Закрыть")

  // Verify offline mode during active workout keeps instructions fully working
  await context.setOffline(true)
  await click("Сводка")
  await click("Свободная тренировка")
  await click("Всё хорошо")
  await click("Начать сразу")
  await click("Добавить упражнение")
  await page.getByLabel("Поиск", { exact: true }).fill("Жим штанги лёжа")
  await click("Добавить Жим штанги лёжа")
  await page.getByRole("button", { name: "Инструкция", exact: true }).click()
  await click("Почему этот вес и повторы?")
  await page.locator(".guideAnswer").waitFor()
  await click("Как выполнять?")
  await page.locator(".guideAnswer").waitFor()
  await click("Закрыть")

  assert.equal(apiRequests.length, 0, "Free beta must not call /api/mentor or /api/food")
  assert.ok(
    await page.evaluate(
      async () =>
        !(
          await Promise.all(
            (await caches.keys()).map(async (key) =>
              (await (await caches.open(key)).keys()).some((r) => r.url.includes("/api/")),
            ),
          )
        ).some(Boolean),
    ),
  )
  assert.deepEqual(errors, [])
  console.log("Free-beta boundaries (nutrition/photo/AI hidden) and offline exercise instructions passed")
} finally {
  await browser.close()
}
