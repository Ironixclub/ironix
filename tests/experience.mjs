import assert from "node:assert/strict"
import { chromium } from "playwright"
const browser = await chromium.launch({ channel: "chrome" })
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
})
page.setDefaultTimeout(5500)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const screen = async (name) => {
  await page.waitForTimeout(230)
  await page.screenshot({ path: "test-results/qa-" + name + ".png" })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
}
const viewports = [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 820],
  [768, 720],
  [1280, 800],
  [1440, 900],
  [1280, 560],
]
async function resize(width, height) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => window.scrollTo(0, 0))
}
try {
  await page.goto(base)
  await click("Открыть профиль")
  await click("Вход и регистрация")
  await page.getByText(/Вход и регистрация пока недоступны/).waitFor()
  await screen("auth")
  await click("В гостевой режим")
  await click("Настроить план")
  for (const [i, v] of ["Тест", "29", "172", "73"].entries())
    await page.locator(".setup input").nth(i).fill(v)
  await click("Далее")
  await click("Далее")
  await click("Снижение веса")
  await page.getByText(/Для похудения/).waitFor()
  await click("Развитие отдельных мышц")
  await page.locator(".setup summary").click()
  await click("Сзади")
  await page.getByRole("button", { name: "Карта · Спина" }).first().press("Enter")
  await screen("map")
  await click("Далее")
  await click("Далее")
  await click("Тяни, толкай, ноги")
  await click("Далее")
  await click("Очистить")
  await page.locator(".extraGear summary").click()
  await page.getByLabel("Другое оборудование").fill("бабочка")
  await click("Добавить · Бабочка")
  await page.locator(".extraGear summary").click()
  for (const [width, height] of viewports) {
    await resize(width, height)
    const last = page.locator(".geargrid button").last()
    await last.scrollIntoViewIfNeeded()
    await last.click({ trial: true })
    const end = await last.boundingBox()
    const next = await page.locator(".wizardNext").boundingBox()
    assert.ok(end.y + end.height <= next.y)
    await screen("gear-" + width)
  }
  await resize(390, 844)
  await click("Далее")
  assert.equal(await button("Колено").count(), 0)
  await page.getByText(/Не для каждого дня/).waitFor()
  await click("Перейти к калибровке")
  await button("Начать калибровку").waitFor()
  const saved = await state()
  assert.equal(saved.data.settings.profile.regions, undefined)
  assert.deepEqual(saved.data.settings.profile.focus, ["back"])
  assert.equal(saved.data.settings.profile.style, "ppl")
  assert.deepEqual(saved.data.settings.profile.gear, [15])
  await click("Начать калибровку")
  await click("Всё хорошо")
  await click("Параметры упражнения")
  await page.getByLabel("Шаг веса, кг").selectOption("1.25")
  await click("Добавить разминку")
  assert.equal((await state()).draft.items[0].kgStep, 1.25)
  assert.equal((await state()).draft.items[0].sets[0].done, false)
  for (const [width, height] of viewports) {
    await resize(width, height)
    await page.locator(".setCard").waitFor()
    await screen("work-" + width + "-" + height)
    const dock = await button("Указать результат").boundingBox()
    assert.ok(dock.y + dock.height <= height && dock.height >= 44, "CTA " + width)
    assert.ok(
      await page.locator(".workspace").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "overflow " + width,
    )
  }
  await resize(320, 568)
  await click("Указать результат")
  await page.locator("#kg0").fill("1000,125")
  assert.ok(await page.locator("#kg0").evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.locator("#kg0").fill("12,5")
  await page.locator("#reps0").fill("10")
  await resize(390, 844)
  await page.locator("#reps0").focus()
  await page.setViewportSize({ width: 390, height: 395 })
  await screen("keyboard")
  assert.ok(
    await page
      .locator("#reps0")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          Math.min(innerHeight, document.querySelector("dialog").getBoundingClientRect().bottom),
      ),
  )
  await resize(390, 844)
  await click("Сохранить 12,5 кг × 10")
  await click("Изменить · 12,5 кг × 10")
  await page.locator(".choiceRail").first().getByRole("button", { name: "13,75", exact: true }).click()
  await page.locator(".choiceRail").last().getByRole("button", { name: "9", exact: true }).click()
  await click("Сохранить 13,75 кг × 9")
  assert.equal((await state()).draft.items[0].sets[0].kg, "13,75")
  await click("Пропустить")
  await click("Указать результат")
  assert.equal(await page.locator("#kg1").inputValue(), "")
  await page.reload()
  await click("Продолжить")
  assert.equal((await state()).draft.items[0].sets[0].warmup, true)
  await page.locator("#kg1").fill("20")
  await page.locator("#reps1").fill("10")
  await click("Сохранить 20 кг × 10")
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Как считается объём")
  await page.getByText(/Разминка входит/).waitFor()
  await click("Закрыть")
  await click("Открыть личный план")
  await page.locator(".planWeek .item").first().waitFor()
  await page.locator(".planWeek .item").nth(1).click()
  await page.getByText("Почему это упражнение?").click()
  await screen("why")
  await click("Закрыть")
  await click("Главная")
  await page.locator(".nextSession").click()
  await page.locator("dialog .item").first().waitFor()
  await click("Закрыть")
  await screen("after")
  const first = await state()
  assert.equal(first.data.history[0].items[0].sets[0].warmup, true)
  const future = new Date(first.data.history[0].date + "T12:00:00")
  future.setDate(future.getDate() + 28)
  await page.clock.setFixedTime(future)
  await page.reload()
  await click("Напомнить через неделю")
  await page.reload()
  await button("Начать тренировку").waitFor()
  assert.equal(await button("Повторная калибровка").count(), 0)
  future.setDate(future.getDate() + 7)
  await page.clock.setFixedTime(future)
  await page.reload()
  await click("Повторная калибровка")
  await click("Всё хорошо")
  await click("Указать результат")
  await page.locator("#kg0").fill("18")
  await page.locator("#reps0").fill("10")
  await click("Сохранить 18 кг × 10")
  await page.getByLabel("Запас 1", { exact: true }).selectOption("3")
  await page.getByLabel("Техника стабильна во всех подходах").check()
  await click("Завершить")
  await click("Сохранить тренировку")
  await click("Применить 18 кг")
  await page.getByText("Рабочий вес обновлён.").waitFor()
  await page.reload()
  assert.equal((await state()).data.settings.profile.start, first.data.settings.profile.start)
  await click("Начать тренировку")
  await click("Чувствую усталость")
  await click("Облегчить тренировку")
  assert.equal((await state()).draft.items[0].sets.length, 1)
  await button("Выполнил 18 кг × 8").waitFor()
  assert.equal((await state()).draft.items[0].sets[0].kg, "18")
  await click("Отменить тренировку")
  await click("Удалить")
  await click("Начать тренировку")
  await click("Плохо восстановился")
  await button("Отдохнуть сегодня").waitFor()
  await click("Назад")
  await click("Есть дискомфорт или боль")
  await click("Отдохнуть сегодня")
  await page.getByText("День отдыха", { exact: true }).first().waitFor()
  await page.reload()
  await page.getByText("День отдыха", { exact: true }).first().waitFor()
  assert.equal((await state()).draft, undefined)
  assert.equal((await state()).data.history.length, 2)
  await click("Открыть профиль")
  await page.locator(".energy summary").click()
  await page.locator(".energy select").nth(0).selectOption("female")
  await page.locator(".energy select").nth(1).selectOption("1")
  assert.equal(await page.locator(".energy [role=status] b").count(), 0)
  await page.locator(".energy input").check()
  await page.locator(".energy [role=status] b").waitFor()
  await page.locator(".energy").scrollIntoViewIfNeeded()
  await screen("energy")
  assert.equal((await state()).data.settings.profile.sex, undefined)
  assert.deepEqual(errors, [])
  console.log(
    "Guest preferences, map, equipment, warmup, recovery, recalibration and responsive controls passed",
  )
} catch (error) {
  await page.screenshot({ path: "test-results/qa-error.png" })
  throw error
} finally {
  await browser.close()
}
