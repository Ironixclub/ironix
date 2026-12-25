import assert from "node:assert/strict"
import { chromium } from "playwright"
import sharp from "sharp"
import { mkdir } from "node:fs/promises"
const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true })
const errors = [],
  requests = []
page.on("pageerror", (e) => errors.push(e.message))
page.on("request", (r) => {
  if (r.url().includes("/equipment-review/")) requests.push(r.url())
})
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text().slice(0, 150))
})
const click = (name) => page.getByRole("button", { name, exact: true }).last().click()
page.setDefaultTimeout(15000)
try {
  await mkdir("test-results/equipment", { recursive: true })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await page.getByText(/Локальный режим · данные профиля/).waitFor()
  await page.locator('[name="username"]').fill("review_local")
  const password = crypto.randomUUID()
  await page.locator('[name="password"]').fill(password)
  await page.locator('[name="confirmPassword"]').fill(password)
  await click("Создать аккаунт")
  await click("Пропустить")
  await click("Отмена")
  await page.getByRole("button", { name: /Гайды упражнений/ }).click()
  assert.equal(requests.length, 0)
  await click("Оборудование в 3D")
  const choice = page.getByLabel("Выбор модели")
  const ids = await choice.locator("option").evaluateAll((nodes) => nodes.map((n) => n.value))
  assert.equal(ids.length, 22)
  const ready = page.getByText(/Вращайте пальцем/)
  for (const id of ids) {
    const start = Date.now()
    await choice.selectOption(id)
    await ready.waitFor()
    const canvas = page.locator(".modelReview canvas")
    const pixels = await canvas.screenshot({ path: "test-results/equipment/" + id + ".png" })
    const stats = await sharp(pixels).stats()
    assert.ok(stats.channels[0].max - stats.channels[0].min > 90, id + " blank")
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    console.log(id, Date.now() - start)
    if (id === "D") {
      await canvas.press("ArrowRight")
      assert.notDeepEqual(await canvas.screenshot(), pixels)
    }
  }
  assert.equal(new Set(requests).size, 22)
  await click("Скрыть 3D")
  await page.getByLabel("Поиск", { exact: true }).fill("Жим штанги лёжа")
  await page.locator(".list .item").first().click()
  await click("Оборудование")
  await click("Посмотреть в 3D")
  await ready.waitFor()
  assert.equal(await choice.inputValue(), "B")
  await page.route("**/equipment-review/F-*.bin", (r) => r.abort())
  await choice.selectOption("F")
  await page.getByText(/3D недоступно/).waitFor()
  assert.ok(await page.locator(".demoGear figure").count())
  await click("Движение")
  await click("Закрыть")
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
