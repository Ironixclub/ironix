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
const choose = (i, name) =>
  page.locator(".choiceRail").nth(i).getByRole("button", { name, exact: true }).click()
const planned = "Выполнил 20 кг × 10"

async function shot(name) {
  await page.waitForTimeout(140)
  await page.screenshot({ path: "test-results/sets-" + name + ".png" })
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    name + " overflow",
  )
}
async function restart() {
  await page.reload()
  await click("Продолжить тренировку")
  await page.locator(".coach").waitFor()
}
async function begin() {
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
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
  await shot("01-first")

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
  await click("Как выполнять?")
  await page.locator("dialog").evaluate((el) => (el.scrollTop = el.scrollHeight))
  await shot("rest-guide")
  await click("Закрыть")
  assert.equal((await state()).draft.restEnd, restEnd)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.locator(".sessionDock .miniRest").waitFor()
  await shot("rest-dock")
  await click("Пропустить отдых")
  await button(planned).waitFor()

  // Seed prior compatible workout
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
    s.data.history = [
      {
        ...draft,
        planned: undefined,
        date: "2026-12-16",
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
    [390, 844],
    [402, 874],
    [430, 820],
    [768, 720],
    [1280, 800],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await shot("02-plan-" + width)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Log 3 sets, verify rest expiration via clock & reload
  for (let i = 0; i < 3; i++) {
    await click(planned)
    assert.equal((await item()).sets.filter((s) => s.done).length, i + 1)
    if (i === 0) {
      await shot("05-rest")
      const end = (await state()).draft.restEnd
      await restart()
      assert.equal((await state()).draft.restEnd, end)
      assert.deepEqual((await item()).plan, original)
      await page.clock.fastForward(91000)
      await button(planned).waitFor()
    } else {
      await click("Пропустить отдых")
    }
  }

  // Test ResultSheet, plan immutability, feedback, edit without resetting rest
  await reset()
  await click("Другой результат")
  await shot("v2-alternate")
  await choose(1, "8")
  await click("Сохранить 20 кг × 8")
  assert.equal((await item()).sets[0].reps, "8")
  assert.deepEqual((await item()).plan, original)
  await click("Нормально")
  const restBefore = (await state()).draft.restEnd
  await click("Исправить · 20 кг × 8")
  await choose(1, "9")
  await click("Сохранить 20 кг × 9")
  assert.equal((await state()).draft.restEnd, restBefore)
  assert.equal((await item()).sets[0].reps, "9")
  await click("Пропустить отдых")

  // Double-tap protection
  await click("Параметры упражнения")
  await page.getByRole("button", { name: /Отдых между подходами/ }).click()
  await click("Отключить автозапуск")
  await page.waitForTimeout(400)
  await page.locator(".sessionDock .primary").dblclick({ delay: 20 })
  assert.equal((await item()).sets.filter((s) => s.done).length, 2)

  // Undo last completed set
  await click("Отменить прошлый")
  assert.equal((await item()).sets.filter((s) => s.done).length, 1)

  assert.deepEqual(errors, [])
  console.log("Set coach: gradual first weight, 1-tap log, steppers, undo, rest, double-tap and 320/390/402/1440 passed")
} finally {
  await browser.close()
}
