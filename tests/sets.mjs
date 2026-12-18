import { chromium } from "playwright"
import assert from "node:assert/strict"
const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  reducedMotion: "reduce",
})
page.setDefaultTimeout(5000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const item = async () => (await state()).draft.items[0]
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
const choose = (i, name) =>
  page.locator(".choiceRail").nth(i).getByRole("button", { name, exact: true }).click()
const planned = "Выполнил 20 кг × 10"
async function shot(name, measure = false) {
  await page.waitForTimeout(220)
  await page.screenshot({ path: "test-results/sets-" + name + ".png" })
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll(".workspace,.coach,dialog")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
    name + " overflow",
  )
  if (measure) {
    const dock = await page.locator(".sessionDock .primary").boundingBox()
    const title = await page.locator(".coachHeader b").boundingBox()
    const main = await page.locator(".loadDigits").boundingBox()
    assert.ok(
      title.y > 0 &&
        main.y > title.y &&
        main.y + main.height <= dock.y &&
        dock.y + dock.height <= page.viewportSize().height,
      name + " viewport",
    )
  }
}
async function restart() {
  await page.reload()
  await click("Продолжить")
  await page.locator(".coach").waitFor()
}
async function begin() {
  await click("Начать тренировку")
  await click("Всё хорошо")
  await page.locator(".coach").waitFor()
}
async function reset() {
  await page.evaluate(() => {
    const key = "ironix-v1:guest",
      s = JSON.parse(localStorage.getItem(key))
    delete s.draft
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await begin()
}
try {
  await page.clock.install({ time: new Date("2026-12-18T12:00:00") })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await button("Настроить план").waitFor()
  await page.waitForFunction(() => !!localStorage.getItem("ironix-v1:guest"))
  await page.evaluate(() => {
    const key = "ironix-v1:guest",
      s = JSON.parse(localStorage.getItem(key))
    Object.assign(s.data.settings.profile, {
      name: "Тест",
      age: 25,
      height: 170,
      weight: 70,
      focus: ["chest"],
      level: 1,
    })
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await begin()
  assert.equal((await item()).id, "bench")
  assert.equal((await item()).plan[0].kg, undefined)
  await shot("01-first", true)
  await click("Указать результат")
  await page.locator("#kg0").fill("20,")
  await page.locator("#reps0").fill("10")
  await restart()
  assert.equal(await page.locator("#kg0").inputValue(), "20,")
  assert.ok(await page.locator(".saveResult").isDisabled())
  await page.locator("#kg0").fill("20")
  await click("Сохранить 20 кг × 10")
  await click("Пропустить")
  await button(planned).waitFor()
  assert.equal((await item()).sets[1].kg, "20")
  assert.equal((await item()).sets[1].reps, "10")
  await page.evaluate(() => {
    const key = "ironix-v1:guest",
      s = JSON.parse(localStorage.getItem(key)),
      draft = s.draft,
      m = draft.items[0]
    m.stable = true
    m.kgStep = 2.5
    m.sets.forEach((x) =>
      Object.assign(x, { kg: "20", reps: "9", done: true, effort: "Умеренно", rir: "3" }),
    )
    const day = new Date(draft.date + "T12:00:00Z")
    day.setUTCDate(day.getUTCDate() - 2)
    s.data.history = [
      {
        ...draft,
        planned: undefined,
        date: day.toISOString().slice(0, 10),
        started: Date.now() - 172800000,
        end: Date.now() - 171000000,
        items: [m],
      },
    ]
    localStorage.setItem(key, JSON.stringify(s))
  })
  await reset()
  const original = (await item()).plan
  assert.deepEqual(
    original.map((g) => [g.kg, g.reps]),
    [
      [20, 10],
      [20, 10],
      [20, 10],
    ],
  )
  await page.getByText("Прошлый раз — 20 кг × 9").waitFor()
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [430, 820],
    [768, 720],
    [1440, 900],
    [1280, 800],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await shot("02-plan-" + width, true)
  }
  for (let i = 0; i < 3; i++) {
    await click(planned)
    assert.equal((await item()).sets.filter((s) => s.done).length, i + 1)
    if (i === 0) {
      await shot("05-rest", true)
      await page.setViewportSize({ width: 1280, height: 800 })
      await shot("05-rest-1280", true)
      await page.setViewportSize({ width: 390, height: 844 })
      const end = (await state()).draft.restEnd
      await restart()
      assert.equal((await state()).draft.restEnd, end)
      assert.deepEqual((await item()).plan, original)
    }
    if (i === 0) {
      await page.clock.fastForward(91000)
      await button(planned).waitFor()
      assert.equal((await item()).sets.filter((s) => s.done).length, 1)
    } else await click("Пропустить")
    await shot(["03-recorded", "06-third", "07-summary"][i], true)
  }
  assert.deepEqual(
    (await item()).sets.map((s) => [s.kg, s.reps, s.effort, s.rir]),
    Array(3).fill(["20", "10", "", ""]),
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await shot("07-summary-1280", true)
  await page.setViewportSize({ width: 390, height: 844 })
  await reset()
  await click("Другой результат")
  await shot("04-edit")
  await page.setViewportSize({ width: 1280, height: 800 })
  await shot("04-edit-1280")
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [i, name] of [
    [0, "20"],
    [0, "22,5"],
    [1, "10"],
    [1, "8"],
  ]) {
    const rail = page.locator(".choiceRail").nth(i)
    const box = await rail.boundingBox()
    const option = await rail.getByRole("button", { name, exact: true }).boundingBox()
    assert.ok(
      option.x >= box.x && option.x + option.width <= box.x + box.width,
      "Value visible without scrolling: " + name,
    )
  }
  await choose(1, "8")
  await click("Сохранить 20 кг × 8")
  assert.equal((await item()).sets[0].reps, "8")
  assert.deepEqual((await item()).plan, original)
  await click("Нормально")
  assert.deepEqual(
    [(await item()).sets[0].effort, (await item()).sets[0].rir, (await item()).stable],
    ["Умеренно", "", false],
  )
  const end = (await state()).draft.restEnd
  await click("Изменить · 20 кг × 8")
  await choose(1, "9")
  await click("Сохранить 20 кг × 9")
  assert.equal((await state()).draft.restEnd, end)
  assert.equal((await item()).sets[0].reps, "9")
  await click("Пропустить")
  await click("Другой результат")
  await choose(0, "22,5")
  await click("Закрыть")
  assert.equal((await item()).sets[1].done, false)
  await click("Другой результат")
  await choose(0, "22,5")
  await click("Сохранить 22,5 кг × 10")
  await click("Пропустить")
  assert.deepEqual((await item()).plan, original)
  await click("Параметры упражнения")
  assert.ok(await button("1").isDisabled())
  await click("2")
  await click("Закрыть")
  assert.deepEqual(
    (await item()).sets.map((s) => s.kg),
    ["20", "22,5"],
  )
  await click("Завершить")
  await click("Сохранить тренировку")
  await page.getByText("405 кг", { exact: true }).first().waitFor()
  await page.getByText("План и результат").first().click()
  assert.deepEqual((await state()).data.history[0].items[0].plan, original)
  await click("Готово")
  await click("Тренировки")
  await click("Свободная тренировка")
  await click("Всё хорошо")
  await click("Добавить упражнение")
  await click("Добавить Жим штанги лёжа")
  assert.equal((await item()).plan[1].kg, 20)
  await click("Параметры упражнения")
  await page.getByRole("button", { name: /Отдых между подходами/ }).click()
  await click("Отключить автозапуск")
  await click("Параметры упражнения")
  await click("Добавить разминку")
  await click("Указать результат")
  await page.locator("#kg0").fill("5")
  await click("Сохранить 5 кг × 8")
  await button("Исправить разминку 1").waitFor()
  await page.locator(".setCard").getByText("Подход 1 из 3").waitFor()
  assert.equal((await item()).sets[1].kg, "20")
  await page.waitForTimeout(400)
  await page.locator(".sessionDock .primary").dblclick({ delay: 20 })
  assert.equal((await item()).sets.filter((s) => s.done).length, 2)
  await button("Исправить подход 1").waitFor()
  assert.equal(await button("Исправить подход 2").count(), 0)
  await page.waitForTimeout(400)
  await page.locator(".sessionDock .primary").click()
  await page.waitForTimeout(400)
  await page.locator(".sessionDock .primary").click()
  assert.equal((await item()).sets.filter((s) => s.done && !s.warmup).length, 3)
  assert.deepEqual(errors, [])
  console.log(
    "Set coach: 3 taps, plan vs actual, edit, reload, rest, warmup, double tap and 360/390/1280 passed",
  )
} catch (e) {
  await page.screenshot({ path: "test-results/sets-error.png" })
  throw e
} finally {
  await browser.close()
}
