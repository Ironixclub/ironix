import { chromium } from "playwright"
import assert from "node:assert/strict"

const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  reducedMotion: "reduce",
})
page.setDefaultTimeout(9000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const item = async () => (await state()).draft.items[0]
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
async function restart() {
  await page.reload()
  await page.locator("[data-route=workouts]").click()
  await click("Продолжить тренировку")
  await page.locator(".coach").waitFor()
}
async function begin() {
  await click("Начать тренировку")
  await click("Обычное")
  await page.locator("dialog").getByRole("button", { name: "Начать тренировку" }).click()
  await click("Начать сразу")
  await page.locator(".coach").waitFor()
}
try {
  await page.clock.install({ time: new Date("2026-12-18T12:00:00") })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await page.getByText(/Локальный режим · данные профиля/).waitFor()
  await page.evaluate(() => {
    const snapshot = {
      data: {
        settings: {
          profile: {
            name: "Тест",
            age: 25,
            height: 170,
            weight: 70,
            goal: 0,
            level: 1,
            days: [0, 2, 4],
            minutes: 60,
            focus: ["chest"],
            gear: Array.from({ length: 33 }, (_, i) => i),
            avoid: [],
            limitations: "",
            start: "2026-12-18",
          },
          archive: [],
          pauses: [],
        },
        history: [],
        measurements: [],
        approvals: [],
      },
      pending: [],
    }
    localStorage.setItem("ironix-v1:guest", JSON.stringify(snapshot))
  })
  await page.reload()
  await begin()
  assert.equal((await item()).id, "bench")
  assert.equal((await item()).plan[0].kg, undefined)

  // Partial decimal persisted across reload
  await click("Указать результат")
  await page.locator("#kg0").fill("20,")
  await page.locator("#reps0").fill("10")
  await restart()
  assert.equal(await page.locator("#kg0").inputValue(), "20,")
  assert.ok(await page.locator(".saveResult").isDisabled())
  await page.locator("#kg0").fill("20")
  await click("Сохранить 20 кг × 10")
  const restEnd = (await state()).draft.restEnd
  await click("Инструкция")
  await page.locator("dialog .miniRest").waitFor()

  await click("Оборудование")
  await click("Посмотреть в 3D")
  await page.getByText(/Вращайте пальцем/).waitFor()
  await click("Закрыть")
  assert.equal((await state()).draft.restEnd, restEnd)
  await page.context().setOffline(true)
  await restart()
  assert.equal((await state()).draft.restEnd, restEnd)
  await click("Пропустить отдых")
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem("ironix-v1:guest")).data.history.length === 1,
  )
  assert.deepEqual(errors, [])
  console.log("workout ok")
} finally {
  await browser.close()
}
