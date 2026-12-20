import assert from "node:assert/strict"
import { chromium } from "playwright"
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
})
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
page.setDefaultTimeout(9000)
const click = async (name) => page.getByRole("button", { name, exact: true }).first().click()
const snap = async (name) => {
  await page.waitForTimeout(160)
  await page.screenshot({ path: "test-results/flow-" + name + ".png" })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}
const field = (name) => page.getByLabel(name, { exact: true })
const contains = async (text) => page.getByText(text, { exact: false }).first().waitFor()

try {
  await page.goto(new URL("/favicon.svg", base).href)
  await page.evaluate(async () => {
    await caches.open("ironix-shell-1")
    await caches.open("ironix-shell-2")
    await caches.open("ironix-shell-3")
    await caches.open("ironix-shell-4")
    await caches.open("ironix-shell-5")
    await caches.open("ironix-shell-7")
    await caches.open("ironix-shell-9")
    await caches.open("other-app")
  })
  await page.goto(base)
  await page.waitForLoadState("networkidle")
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(async () => !(await caches.has("ironix-shell-5")))
  assert.ok(await page.evaluate(() => caches.has("other-app")))
  assert.ok(
    await page.evaluate(
      async () =>
        !(await caches.has("ironix-shell-1")) &&
        !(await caches.has("ironix-shell-2")) &&
        !(await caches.has("ironix-shell-3")) &&
        !(await caches.has("ironix-shell-4")) &&
        !(await caches.has("ironix-shell-7")) &&
        !(await caches.has("ironix-shell-9")) &&
        !!(await caches.match("/fitness/exercises/bench.svg")) &&
        !!(await caches.match("/gear-machines.webp")) &&
        !!(await caches.match("/movement-detail.webp")) &&
        !!(await caches.match("/equipment-moves.webp")) &&
        !!(await caches.match("/brand/ironix-logo-dark.svg")) &&
        !(await caches.match("/workout.webp")),
    ),
  )

  // Seed a pre-existing legacy alpha profile — returning user MUST skip Welcome automatically!
  await page.evaluate(() => {
    const today = new Date()
    const iso = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-")
    const wd = (today.getDay() + 6) % 7
    const snapshot = {
      data: {
        settings: {
          profile: {
            name: "Ирина",
            age: 25,
            height: 170,
            weight: 62,
            goal: 0,
            level: 1,
            days: [wd, (wd + 2) % 7, (wd + 4) % 7],
            minutes: 60,
            focus: ["chest"],
            gear: Array.from({ length: 33 }, (_, i) => i),
            avoid: [],
            limitations: "",
            start: iso,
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
  await contains("Привет, Ирина")
  await click("Начать тренировку")
  await click("Всё хорошо")
  await click("Начать сразу")
  await snap("initial")

  for (const n of [1, 2, 3]) {
    if (n === 1) {
      await click("Указать результат")
      await field("Вес штанги с грифом, кг · Подход 1").fill("30")
      await field("Повторения · Подход 1").fill("12")
      await click("Сохранить 30 кг × 12")
    } else {
      await click("Пропустить отдых")
      await click("Выполнил 30 кг × 12")
    }
    await field("Запас " + n).selectOption("3")
    await click("Легко")
  }
  await field("Техника стабильна во всех подходах").check()
  await snap("active")

  const restEnd = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")).draft.restEnd)
  const before = await restEnd()
  await click("+15 с")
  assert.equal(await restEnd(), before + 15000)
  await click("−15 с")
  assert.equal(await restEnd(), before)

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload({ waitUntil: "domcontentloaded" })
  await click("Продолжить тренировку")
  await contains("Пропустить отдых")
  await click("Исправить подход 1")
  await click("Ввести вручную")
  assert.equal(await field("Вес штанги с грифом, кг · Подход 1").inputValue(), "30")
  await click("Закрыть")
  assert.equal(await restEnd(), before)

  await click("Пропустить отдых")
  await click("Завершить")
  await click("Сохранить тренировку")
  await contains("Минимальный шаг")
  await snap("summary")
  await page.locator("input").fill("1")
  await click("Подтвердить прибавку · 31 кг")
  await click("Готово")
  await context.setOffline(false)

  await click("Прогресс")
  await contains("История")
  await snap("progress")
  await click("Записать")
  await field("Талия, см").fill("70")
  await click("Сохранить замеры")

  await click("Главная")
  await click("План")
  await click("Свободная")
  await click("Всё хорошо")
  await click("Начать сразу")
  await click("Добавить упражнение")
  await field("Поиск").fill("Жим штанги лёжа")
  await click("Добавить Жим штанги лёжа")
  await click("Другой результат")
  await click("Ввести вручную")
  assert.equal(await field("Вес штанги с грифом, кг · Подход 1").inputValue(), "31")
  await click("Закрыть")
  await click("Параметры упражнения")
  await click("Добавить рабочий подход")
  assert.equal(await page.locator(".logLine").count(), 5)
  await click("Параметры упражнения")
  await click("Удалить незавершённый подход")
  assert.equal(await page.locator(".logLine").count(), 4)
  await click("Боль · остановить")
  await click("Остановить")
  await contains("Упражнение остановлено")
  await click("Отменить тренировку")
  await click("Удалить")

  // Catalog search via План -> Каталог
  await click("План")
  await click("Каталог")
  await field("Поиск").fill("скамья")
  await page.locator("dialog .list .item").first().click()
  await snap("details")
  await page.getByRole("button", { name: "Закрыть", exact: true }).last().click()
  await page.getByRole("button", { name: "Закрыть", exact: true }).last().click()

  // Profile: pain unblock & program pause/resume
  await click("Открыть профиль")
  await contains("Исключено из-за боли")
  await click("Снять ограничение")
  await click("Пауза программы")
  await click("Возобновить программу")

  await page.reload()
  await contains("Привет, Ирина")
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
  assert.equal(saved.data.history.length, 1)
  assert.equal(saved.data.measurements[0].waist, 70)
  assert.equal(saved.draft, undefined)

  // History correction invalidates stale approval
  await click("Прогресс")
  await click("7 дней")
  await field("Поиск по истории").fill("жим")
  await page.locator(".item").first().click()
  await click("Исправить подходы")
  await page.getByLabel("Вес штанги с грифом, кг", { exact: true }).first().fill("20")
  await click("Сохранить изменения")
  await contains("960 кг")
  assert.equal(await page.getByText("Минимальный шаг", { exact: false }).count(), 0)

  // No private/API entries in Cache Storage
  assert.ok(
    await page.evaluate(async () => {
      for (const k of await caches.keys()) {
        const c = await caches.open(k)
        for (const req of await c.keys()) {
          const u = new URL(req.url)
          if (u.origin !== location.origin || u.pathname.startsWith("/api/") || req.method !== "GET")
            return false
        }
      }
      return true
    }),
  )

  // Legacy dumbbell record without perDumbbell stays untouched
  await page.evaluate(() => {
    const key = "ironix-v1:guest"
    const s = JSON.parse(localStorage.getItem(key))
    s.draft = {
      id: "legacy-draft",
      title: "Старый черновик",
      date: s.data.settings.profile.start,
      started: Date.now() - 60000,
      restEnd: 0,
      items: [
        {
          id: "curl",
          pain: false,
          stable: false,
          target: { sets: 2, low: 8, high: 12, rest: 90, rir: 2 },
          sets: [
            { kg: "12,5", reps: "8", rir: "", effort: "", done: true },
            { kg: "20", reps: "7", rir: "", effort: "", done: false },
          ],
        },
      ],
    }
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await click("Продолжить тренировку")
  await contains("В старой записи")
  await click("Другой результат")
  await click("Ввести вручную")
  assert.equal(await field("Вес, кг · способ ввода неизвестен · Подход 2").inputValue(), "20")
  assert.equal(await page.getByText(/2 × .*кг/).count(), 0)
  await click("Закрыть")

  assert.deepEqual(errors, [])
  console.log("Legacy profile recovery, offline reload, approvals, history edits, catalog and SW cache passed")
} finally {
  await browser.close()
}
