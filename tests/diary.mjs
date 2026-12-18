import { chromium } from "playwright"
import sharp from "sharp"
import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
const browser = await chromium.launch({ channel: "chrome" })
const root = "test-results/diary/"
await mkdir(root, { recursive: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  locale: "ru-RU",
  hasTouch: true,
})
const page = await context.newPage()
const errors = []
page.on("pageerror", (err) => errors.push(err.message))
page.setDefaultTimeout(5500)
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const meals = async () => ((await state()).data.meals ?? []).filter((m) => !m.deleted)
const button = (name) => page.getByRole("button", { name, exact: true }).last()
const click = (name) => button(name).click()
const field = (name) => page.getByLabel(name, { exact: true }).last()
const total = () => page.locator(".intakeTotal strong").textContent()
const open = async () => {
  await click("Питание")
  await page.locator(".diary").waitFor()
}
const manual = async () => {
  await click("Добавить еду")
  await click("Ввести вручную")
}
const shot = async (name, widths = [390, 1280]) => {
  for (const width of widths) {
    await page.setViewportSize({
      width,
      height: width === 390 ? 844 : width === 320 ? 568 : width === 360 ? 740 : 800,
    })
    await page.waitForTimeout(95)
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(".diary,dialog,.sheet,.mealForm,.guideBox,.coach,nav"),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => [el.nodeName, el.className, el.scrollWidth, el.clientWidth]),
    )
    if (["empty", "filled", "large"].includes(name)) await page.evaluate(() => scrollTo(0, 0))
    await page.screenshot({ path: root + name + "-" + width + ".png" })
    assert.deepEqual(overflow, [], name + " width " + width + " " + JSON.stringify(overflow))
  }
  await page.setViewportSize({ width: 390, height: 844 })
}
const sizes = [320, 360, 390, 430, 768, 1024, 1280, 1440]
const photo = {
  status: "food",
  name: "Тестовое блюдо",
  items: [
    { name: "Рис", grams: 100 },
    { name: "Соус", grams: null },
  ],
  grams: 200,
  kcal: 320,
  protein: 12,
  fat: 8,
  carbs: 50,
  unknown: ["Масло"],
  question: "Уточните размер порции?",
}
const waitText = async (re) => page.getByText(re).last().waitFor()
const photoFile = {
  name: "sample.png",
  mimeType: "image/png",
  buffer: await sharp({ create: { width: 1400, height: 1000, channels: 3, background: "#786e65" } })
    .png()
    .toBuffer(),
}
let requests = 0
let response = "ok"
const upload = async () => {
  await click("Добавить еду")
  await click("Сфотографировать или выбрать фото")
}
const choose = async () => {
  await field("Галерея").setInputFiles(photoFile)
  await page.locator(".photoPreview").waitFor()
}
async function profile(age, goal) {
  await page.evaluate(
    ([age, goal]) => {
      const key = "ironix-v1:guest",
        s = JSON.parse(localStorage.getItem(key))
      Object.assign(s.data.settings.profile, {
        name: "Тест",
        age,
        goal,
        height: 170,
        weight: 70,
        focus: ["chest"],
        level: 1,
      })
      localStorage.setItem(key, JSON.stringify(s))
    },
    [age, goal],
  )
  await page.reload()
  await button("Питание").waitFor()
}
try {
  await page.clock.install({ time: new Date("2026-12-18T12:00:00") })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await button("Настроить план").waitFor()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await open()
  assert.equal(await total(), "—")
  assert.equal(await button("Ориентиры").count(), 0)
  await shot("empty", sizes)
  await click("Добавить еду")
  await shot("choice")
  await click("Закрыть")
  await manual()
  await field("Название блюда").fill("Гречка")
  await click("На 100 г")
  await field("Размер порции").fill("250")
  await field("Калории, ккал").fill("120")
  await field("Белки, г").fill("3,5")
  await field("Жиры, г").fill("0")
  await field("Углеводы, г").press("Tab")
  await shot("manual", sizes)
  await page.setViewportSize({ width: 360, height: 420 })
  await field("Белки, г").focus()
  await button("Сохранить еду").scrollIntoViewIfNeeded()
  const box = await button("Сохранить еду").boundingBox()
  assert.ok(box.y >= 0 && box.y + box.height <= 420)
  await page.setViewportSize({ width: 390, height: 844 })
  await button("Сохранить еду").evaluate((el) => {
    el.click()
    el.click()
  })
  await page.locator(".mealLine").waitFor()
  assert.equal(await total(), "300")
  assert.equal((await meals()).length, 1)
  await page.locator(".mealLine").click()
  await field("Размер порции").fill("150")
  await click("На всю порцию")
  assert.equal(await field("Калории, ккал").inputValue(), "180")
  await field("Калории, ккал").fill("181")
  await field("Размер порции").fill("321")
  await field("Размер порции").fill("150")
  assert.equal(await field("Калории, ккал").inputValue(), "181")
  await click("Сохранить изменения")
  assert.equal(await total(), "181")
  await click("Предыдущий день")
  assert.equal(await total(), "—")
  await manual()
  await field("Название блюда").fill("Только название")
  await click("Сохранить еду")
  assert.equal(await total(), "—")
  assert.equal((await meals()).length, 2)
  await click("Сегодня")
  assert.equal(await total(), "181")
  await page.reload()
  await open()
  assert.equal(await total(), "181")
  await page.locator(".mealLine").click()
  await click("Удалить запись")
  await click("Отмена")
  await click("Удалить запись")
  await click("Да, удалить")
  assert.equal(await total(), "—")
  assert.equal((await meals()).length, 1)
  console.log(
    "Manual diary: empty, per 100 g, correction, rounding, double tap, dates, reload and deletion passed",
  )
  await profile(17, 5)
  await open()
  await waitText(/Снижение веса/)
  assert.equal(await button("Ориентиры").count(), 0)
  await profile(25, 5)
  await open()
  await click("Ориентиры")
  await field("Калории, ккал").fill("2100")
  await field("Белки, г").fill("95")
  await shot("targets")
  await click("Сохранить ориентиры")
  await page.reload()
  await open()
  assert.equal((await state()).data.settings.nutritionGoals.protein, 95)
  await waitText(/Ваш ориентир/)
  console.log("Unknown age, teen and adult diary and optional goals passed")
  const status = await page.request.get(new URL("/api/mentor?status=1", page.url()).href)
  assert.ok(status.ok() && status.headers()["cache-control"].includes("no-store"))
  if (!(await status.json()).enabled) {
    await upload()
    await waitText(/Онлайн-анализ не подключён/)
    await choose()
    assert.ok(await button("Анализировать").isDisabled())
    await shot("disconnected")
    await click("Закрыть")
  }
  await page.route("**/api/mentor?status=1", (route) => route.fulfill({ json: { enabled: true } }))
  await page.route("**/api/food", async (route) => {
    requests++
    const req = route.request()
    assert.equal(req.headers()["content-type"], "image/jpeg")
    const info = await sharp(req.postDataBuffer()).metadata()
    assert.ok(info.width === 1024 && !info.exif)
    if (response === "slow") await new Promise((r) => setTimeout(r, 600))
    if (response === "invalid") return route.fulfill({ body: "{bad" })
    if (response === "unavailable" || response === "quota" || response === "api")
      return route.fulfill({ status: response === "quota" ? 429 : 503, json: { error: response } })
    return route.fulfill({ json: { ...photo, status: response === "not_food" ? "not_food" : "food" } })
  })
  await upload()
  await field("Галерея").setInputFiles({
    name: "wrong.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("test"),
  })
  await waitText(/Поддерживаются JPEG/)
  await choose()
  assert.equal(requests, 0)
  await shot("preview")
  response = "slow"
  await click("Анализировать")
  await click("Отменить анализ")
  await click("Закрыть")
  await page.waitForTimeout(680)
  assert.equal((await meals()).length, 1)
  await upload()
  await choose()
  for (const [mode, notice] of [
    ["api", /временно недоступен/],
    ["invalid", /проверить ответ/],
    ["quota", /Лимит/],
    ["not_food", /не видно еды/],
    ["unavailable", /не подключён/],
  ]) {
    response = mode
    await click("Анализировать")
    await waitText(notice)
  }
  await shot("unavailable")
  response = "ok"
  const before = requests
  await button("Анализировать").evaluate((el) => {
    el.click()
    el.click()
  })
  await waitText(/Это примерная оценка/)
  assert.equal(requests, before + 1)
  assert.equal((await meals()).length, 1)
  await shot("estimate", sizes)
  await click("0,5×")
  assert.equal(await field("Калории, ккал").inputValue(), "160")
  assert.equal(await field("Граммы компонента 1").inputValue(), "50")
  await field("Белки, г").fill("7,5")
  await click("1×")
  assert.equal(await field("Белки, г").inputValue(), "15")
  await click("Убрать компонент 2")
  await click("Добавить компонент")
  await field("Компонент 2").fill("Тест")
  await field("Граммы компонента 2").fill("30")
  await shot("ingredients")
  await click("Сохранить еду")
  assert.equal((await meals()).length, 2)
  assert.equal((await meals())[0].ingredients[1].grams, 30)
  assert.equal(await total(), "320")
  await manual()
  await field("Название блюда").fill("Тест".repeat(25))
  await field("Калории, ккал").fill("99999,5")
  await field("Белки, г").fill("9999,5")
  await click("Сохранить еду")
  await shot("large", sizes)
  await page.locator(".mealLine").filter({ hasText: "ТестТест" }).click()
  await click("Удалить запись")
  await click("Да, удалить")
  await shot("filled", sizes)
  console.log(
    "Synthetic photo: preview, explicit upload, cancel, malformed/failed/no key/non-food/quota, retry, ingredients, serving, confirmation and large values passed",
  )
  await context.setOffline(true)
  await page.reload()
  await open()
  assert.equal(await total(), "320")
  await manual()
  await field("Название блюда").fill("Офлайн")
  await click("Сохранить еду")
  await page.reload()
  await open()
  await waitText(/Офлайн/)
  await upload()
  await choose()
  await click("Анализировать")
  await waitText(/Нет сети/)
  await click("Закрыть")
  await click("Упражнения")
  const search = field("Поиск")
  await search.fill("жим от груди в тренажёре")
  await page.locator(".list .item").first().click()
  await click("Наставник")
  await click("Как настроить?")
  await shot("machine")
  await page.locator(".askLine input").fill("Какая траектория?")
  await click("Отправить вопрос")
  await waitText(/Нет сети/)
  await click("Закрыть")
  await click("Закрыть")
  await search.fill("тяга гантелей в наклоне")
  await page.locator(".list .item").first().click()
  await click("Наставник")
  assert.equal(await button("Как настроить?").count(), 0)
  await click("Как выполнять?")
  assert.match(await page.locator(".guideAnswer").innerText(), /оба локтя назад/)
  await context.setOffline(false)
  await click("Закрыть")
  await click("Закрыть")
  await profile(25, 0)
  await open()
  await waitText(/Цель тренировок/)
  await click("Главная")
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Указать результат")
  await page.locator("#kg0").fill("20")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 20 кг × 10")
  await button("Пропустить").waitFor()
  const snapshot = (await state()).draft
  const rest = await page.locator(".resting").innerText()
  let queries = 0
  await page.route("**/api/mentor", async (route) => {
    queries++
    const value = route.request().postDataJSON()
    assert.deepEqual(Object.keys(value).sort(), ["goal", "id", "level", "question"])
    assert.equal(value.id, "bench")
    return queries === 1
      ? route.fulfill({ status: 503, json: { error: "unavailable" } })
      : queries === 2
        ? route.fulfill({ status: 502, json: { error: "api" } })
        : route.fulfill({ json: { topics: ["errors"] } })
  })
  await click("Наставник")
  await click("Почему этот вес и повторы?")
  assert.equal(queries, 0)
  const reason = snapshot.items[0].plan[1].reason
  assert.ok((await page.locator(".guideAnswer").innerText()).includes(reason))
  assert.match(await page.locator(".guideAnswer").innerText(), /20 кг × 10/)
  await shot("mentor", sizes)
  await page.locator(".askLine input").fill("Болит рука")
  await click("Отправить вопрос")
  await waitText(/Не продолжайте через боль/)
  await shot("pain")
  assert.equal(queries, 0)
  await page.locator(".askLine input").fill("Что важно при опускании грифа?")
  await click("Отправить вопрос")
  await waitText(/не подключён/)
  await shot("mentor-off")
  await click("Отправить вопрос")
  await waitText(/временно недоступен/)
  await click("Отправить вопрос")
  await waitText(/Подбор разделов с ИИ/)
  await shot("mentor-reply")
  await page.clock.fastForward(2500)
  await click("Закрыть")
  const current = (await state()).draft
  assert.deepEqual(current.items, snapshot.items)
  assert.equal(current.restEnd, snapshot.restEnd)
  assert.notEqual(await page.locator(".resting").innerText(), rest)
  await click("Пропустить")
  await shot("active", sizes)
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
  console.log(
    "Offline diary and exercise guides, context, privacy, pain, plan immutability, rest timer and responsive screens passed",
  )
} finally {
  await browser.close()
}
