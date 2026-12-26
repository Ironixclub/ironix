import { chromium, webkit } from "playwright"
import assert from "node:assert/strict"

const browser = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,

  reducedMotion: "reduce",
})
page.setDefaultTimeout(9000)
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const click = (name) => button(name).click()
async function begin() {
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
  await page.locator(".coach").waitFor()
}
try {
  await page.clock.install({ time: new Date("2026-12-18T12:00:00") })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await button("Попробовать без аккаунта").waitFor()
  await capture("start")
  await click("Попробовать без аккаунта")
  await capture("guest")
  await click("Настроить план")
  await page.getByLabel("Имя", { exact: true }).fill("Тест")
  assert.equal(await page.locator(".buildGuide").count(), 0)
  await page.locator("#setup-age").fill("18")
  assert.equal(await page.locator(".buildGuide").count(), 0)
  await page.locator("#setup-age").fill("29")
  await page.locator("#setup-height").fill("174")
  await page.locator("#setup-weight").fill("70")
  await click("Женский")
  await click("Указать значение")
  const fat = page.getByLabel("Процент жира, %")
  await fat.fill("100")
  await click("Далее")
  await page.getByText(/меньше 100/).waitFor()
  await fat.fill("21,5")
  await page.reload()
  await fat.waitFor()
  assert.equal(await fat.inputValue(), "21,5")
  await capture("profile")
  await page.locator(".buildGuide summary").click()
  await click("Женский вариант 2")
  await capture("bodies", ".buildGuide")
  const figures = page.locator(".silhouettes span")
  assert.equal(await figures.count(), 6)
  assert.ok(
    await figures.evaluateAll((nodes) =>
      nodes.every((el) => el.clientWidth > 65 && el.clientHeight > 100),
    ),
  )
  await click("Далее")
  await click("Средний")
  await click("Далее")
  await click("Далее")
  await click("Далее")
  await capture("gear", ".geargrid")
  await click("Далее")
  await click("Далее")
  await capture("preview")
  await click("Определить веса во время тренировок")
  const { data } = await state()
  assert.equal(data.settings.profile.sex, "female")
  assert.equal(data.settings.profile.buildView, "f2")
  assert.equal(data.measurements[0].bodyFat, 21.5)
  await click("Открыть профиль")
  await page.getByText("21,5 %", { exact: true }).waitFor()
  await capture("account")
  await click("Закрыть")
  await click("Упражнения")
  await capture("catalog")
  await page.getByLabel("Поиск", { exact: true }).fill("Жим штанги лёжа")
  await page.locator(".list .item").first().click()
  await capture("mentor")
  if (!process.env.WEBKIT) {
    await click("Видео")
    const clip = page.locator("video")
    await clip.evaluate(async (el) => {
      await el.play()
      el.pause()
    })
    await click("Замедлить × 0,5")
    assert.equal(await clip.evaluate((el) => el.playbackRate), 0.5)
    await capture("demo")
  }
  await click("Оборудование")
  await capture("equipment")
  await page.getByLabel("Свой вопрос").fill("Какой номер фиксатора?")
  await click("Задать вопрос")
  await page.getByText(/модель неизвестна/).waitFor()
  await page.getByLabel("Свой вопрос").fill("Болит локоть")
  await click("Задать вопрос")
  await page.getByText(/Остановите упражнение/).waitFor()
  await click("Закрыть")
  await click("Питание")
  await click("Предыдущий день")
  const date = await page.locator(".foodDays input").inputValue()
  await click("Упражнения")
  assert.equal(await page.getByLabel("Поиск", { exact: true }).inputValue(), "Жим штанги лёжа")
  await click("Назад")
  assert.equal(await page.locator(".foodDays input").inputValue(), date)
  await click("Главная")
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
  await button("Начать тренировку").waitFor()
  await capture("home")
  await click("Тренировки")
  await capture("workouts")
  await click("План")
  await capture("plan")
  await click("Главная")
  await begin()
  await capture("active")
  await click("Свернуть")
  await capture("mini")
  await click("Вернуться к занятию")
  await click("Указать результат")
  await capture("manual")
  await page.setViewportSize({ width: 360, height: 420 })
  await page.locator("#kg0").fill("12,5")
  await page.locator("#reps0").fill("9")
  await button("Сохранить 12,5 кг × 9").scrollIntoViewIfNeeded()
  await page.screenshot({ path: "test-results/ironix-2/keyboard.png" })
  await click("Закрыть")
  const draft = (await state()).draft
  await page.evaluate((draft) => {
    const key = "ironix-v1:guest",
      s = JSON.parse(localStorage.getItem(key))
    delete s.draft
    Object.assign(s.data.settings.profile, { start: "2026-12-19", days: [5] })
    const m = draft.items[0]
    Object.assign(m.sets[0], { done: true, kg: "20", reps: "9" })
    s.data.history = [
      {
        ...draft,
        planned: undefined,
        calibration: true,
        title: "Замер",
        date: "2026-12-17",
        end: draft.started + 60000,
        items: [m],
      },
    ]
    localStorage.setItem(key, JSON.stringify(s))
  }, draft)
  await page.clock.fastForward(172800000)
  await page.reload()
  await page.locator("[data-tile=rings]").waitFor()
  assert.match(await page.locator("[data-tile=rings]").innerText(), /0\/1/)
  await capture("rest")
  await page.locator("[data-tile=rings] button").first().click()
  await page.locator(".periods").waitFor()
  assert.equal(await button("Неделя").getAttribute("aria-pressed"), "true")
  await page.getByText("14 декабря — 20 декабря", { exact: true }).first().waitFor()
  await page.getByText("0/1", { exact: true }).waitFor()
  await capture("progress")
  await click("Назад")
  await page.locator("[data-tile=time] .tileBody").click()
  assert.equal(await button("Неделя").getAttribute("aria-pressed"), "true")
  assert.equal(await page.getByLabel("Показатель", { exact: true }).inputValue(), "time")
  await click("Назад")
  await page.locator("[data-tile=volume] .tileBody").click()
  assert.equal(await button("Неделя").getAttribute("aria-pressed"), "true")
  assert.equal(await page.getByLabel("Показатель", { exact: true }).inputValue(), "")
  await click("Всё время")
  await click("Главная")
  await click("Прогресс")
  assert.equal(await button("Всё время").getAttribute("aria-pressed"), "true")
  if (!process.env.WEBKIT) {
    await click("Упражнения")
    for (const [id, title] of Object.entries({
      legs: "Жим ногами",
      pulldown: "Тяга верхнего блока",
      row: "Тяга нижнего блока",
      curl: "Сгибание рук с гантелями",
      lateral: "Махи гантелями в стороны",
      dbbench: "Жим гантелей лёжа",
      wrist: "Сгибание кистей с гантелями",
      "incline-dumbbell-press": "Жим гантелей на наклонной скамье",
      press: "Жим гантелей сидя",
      "chest-supported-dumbbell-row": "Тяга гантелей с опорой грудью",
      push: "Отжимания",
      close: "Узкие отжимания с колен",
      crunch: "Скручивания",
      abduction: "Отведение ноги лёжа",
      air: "Приседания",
      goblet: "Кубковый присед",
      lunge: "Выпады назад с гантелями",
      ext: "Разгибание ног сидя",
      "seated-leg-curl": "Сгибание ног сидя",
      "hip-abduction-machine": "Разведение ног сидя",
    })) {
      const exactTitle = new RegExp("^" + title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$")
      await page.getByLabel("Поиск", { exact: true }).fill(title)
      await page
        .locator(".list .item")
        .filter({ has: page.locator("b", { hasText: exactTitle }) })
        .first()
        .click()
      await click("Видео")
      const clip = page.locator("video")
      assert.equal(await clip.getAttribute("src"), "/motion/" + id + ".mp4")
      assert.equal(await clip.getAttribute("poster"), "/motion/" + id + ".webp")
      const videoWidth = await clip.evaluate(async (el) => {
        await el.play()
        const width = el.videoWidth
        el.pause()
        return width
      })
      assert.ok(videoWidth > 0, id + " videoWidth")
      await click("Закрыть")
    }
  }
  console.log(
    "V2 profile, optional fields, catalog, exercise guide, session, week and viewports passed",
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
async function capture(n, scroll) {
  const all = [
    [320, 568],
    [360, 800],
    [402, 874],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
  ]
  for (const [width, height] of [...(process.env.WEBKIT ? [] : all), [1280, 800], [390, 844]]) {
    await page.setViewportSize({ width, height })
    if (scroll) await page.locator(scroll).evaluate((e) => e.scrollIntoView({ block: "start" }))
    await page.waitForTimeout(110)
    await page.screenshot({
      path: "test-results/ironix-2/" + (process.env.WEBKIT ? "wk-" : "") + n + "-" + width + ".png",
    })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      n + " overflow " + width,
    )
    if (n === "active") {
      const r = await button("Указать результат").boundingBox()
      assert.ok(r.y >= 0 && r.y + r.height <= height + 1, "dock " + width)
    }
  }
}
