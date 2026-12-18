import assert from "node:assert/strict"
import { chromium } from "playwright"
const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const browser = await chromium.launch({ channel: "chrome" })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
})
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(String(e)))
page.setDefaultTimeout(5000)
const click = async (name) => page.getByRole("button", { name, exact: true }).first().click()
const snap = async (name) => {
  await page.waitForTimeout(300)
  await page.screenshot({ path: "test-results/ironix-" + name + ".png" })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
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
    await caches.open("other-app")
  })
  await page.goto(base)
  await page.waitForLoadState("networkidle")
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(async () => !(await caches.has("ironix-shell-1")))
  assert.ok(await page.evaluate(() => caches.has("other-app")))
  assert.ok(
    await page.evaluate(
      async () =>
        !(await caches.has("ironix-shell-2")) &&
        !(await caches.has("ironix-shell-4")) &&
        !(await caches.has("ironix-shell-3")) &&
        !!(await caches.match("/gear-machines.webp")) &&
        !!(await caches.match("/movement-detail.webp")) &&
        !!(await caches.match("/equipment-moves.webp")) &&
        !(await caches.match("/workout.webp")),
    ),
  )
  // Start from a pre-calibration alpha profile. No onboarding flag or new preferences.
  await page.evaluate(() => {
    const key = "ironix-v1:guest",
      saved = JSON.parse(localStorage.getItem(key))
    Object.assign(saved.data.settings.profile, {
      name: "Ирина",
      age: 25,
      height: 170,
      weight: 62,
      level: 1,
      focus: ["chest"],
    })
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await contains("Привет, Ирина")
  await click("Начать тренировку")
  await click("Всё хорошо")
  await snap("initial")
  for (const n of [1, 2, 3]) {
    if (n === 1) {
      await click("Указать результат")
      await field("Вес штанги с грифом, кг · Подход " + n).fill("30")
      await field("Повторения · Подход " + n).fill("12")
      await click("Сохранить 30 кг × 12")
    } else {
      await click("Пропустить")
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
  await click("Продолжить")
  await contains("Пропустить")
  await click("Исправить подход 1")
  await click("Ввести вручную")
  assert.equal(await field("Вес штанги с грифом, кг · Подход 1").inputValue(), "30")
  await click("Закрыть")
  await click("Исправить подход 3")
  await click("Ввести вручную")
  assert.equal(await field("Повторения · Подход 3").inputValue(), "12")
  await click("Закрыть")
  await page.evaluate(async () => {
    for (const path of ["/movement-detail.webp", "/gear-machines.webp"]) {
      const image = new Image()
      image.src = path
      await image.decode()
    }
  })
  console.log("Offline reload, draft and timer recovered")
  assert.equal(await restEnd(), before)
  assert.ok(await page.evaluate(async () => !!(await caches.match("/movements.webp"))))
  await click("Пропустить")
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
  await click("Тренировки")
  await click("Свободная тренировка")
  await click("Всё хорошо")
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
  await click("Добавить упражнение")
  await click("Добавить Тяга верхнего блока")
  await click("Список и порядок")
  await click("Выше")
  await click("Список и порядок")
  await click("Удалить упражнение")
  await click("Удалить")
  await click("Боль · остановить упражнение")
  await click("Остановить")
  await contains("Упражнение остановлено")
  await click("Отменить тренировку")
  await click("Удалить")
  await click("Упражнения")
  await field("Поиск").fill("скамья")
  await page.locator(".list .item").first().click()
  await snap("details")
  await click("Закрыть")
  await click("Открыть профиль")
  await contains("Исключено из-за боли")
  await click("Снять ограничение")
  await click("Поставить план на паузу")
  await click("Возобновить план")
  await page.reload()
  await contains("Привет, Ирина")
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")))
  assert.equal(saved.data.history.length, 1)
  assert.equal(saved.data.measurements[0].waist, 70)
  assert.equal(saved.draft, undefined)
  await click("Прогресс")
  await click("7 дней")
  await field("Поиск по истории").fill("жим")
  await page.locator(".item").first().click()
  await click("Исправить подходы")
  await page.getByLabel("Вес штанги с грифом, кг", { exact: true }).first().fill("20")
  await click("Сохранить изменения")
  await contains("960 кг")
  assert.equal(await page.getByText("Минимальный шаг", { exact: false }).count(), 0)
  await page.reload()
  const fixed = await page.evaluate(
    () => JSON.parse(localStorage.getItem("ironix-v1:guest")).data.history,
  )
  assert.equal(fixed.length, 1)
  assert.equal(fixed[0].id, saved.data.history[0].id)
  assert.equal(fixed[0].items[0].sets[0].kg, "20")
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
  // Exercise a previous profile with both exclusion types, before the optional joint flag.
  await page.evaluate(() => {
    const key = "ironix-v1:guest"
    const value = JSON.parse(localStorage.getItem(key))
    Object.assign(value.data.settings.profile, {
      avoid: ["calf"],
      elbow: true,
      regions: ["Колено", "Запястье"],
      limitations: "Тестовая заметка",
    })
    localStorage.setItem(key, JSON.stringify(value))
  })
  const restrictions = async () => {
    await page.reload()
    await click("Открыть профиль")
    await click("Изменить профиль и план")
    for (let i = 0; i < 6; i++) await click("Далее")
    await contains("Исключения важнее приоритетов")
    assert.equal(await page.locator("textarea").inputValue(), "Тестовая заметка")
    assert.equal(
      await page.getByRole("button", { name: "Икры", exact: true }).getAttribute("aria-pressed"),
      "true",
    )
  }
  const elbow = page.getByRole("button", { name: "Локоть", exact: true })
  await restrictions()
  assert.equal(await elbow.count(), 0)
  assert.equal(await page.getByText("Суставы и области спины").count(), 0)
  await snap("limits")
  await click("Сохранить план")
  await contains("Привет, Ирина")
  await restrictions()
  assert.equal(await elbow.count(), 0)
  const oldProfile = await page.evaluate(
    () => JSON.parse(localStorage.getItem("ironix-v1:guest")).data.settings.profile,
  )
  assert.equal(oldProfile.elbow, true)
  assert.deepEqual(oldProfile.regions, ["Колено", "Запястье"])
  await click("Сохранить план")
  await click("Тренировки")
  await click("Свободная тренировка")
  await click("Всё хорошо")
  await click("Добавить упражнение")
  await field("Поиск").fill("Сгибание рук с гантелями")
  await click("Добавить Сгибание рук с гантелями")
  const current = async (n) => {
    const row = page.locator(".setCard")
    await row.getByText("Подход " + n + " из").waitFor()
    assert.equal(await page.locator(".logLine[aria-current=step] b").innerText(), String(n))
    const box = await row.boundingBox()
    const dock = await page.locator(".sessionDock").boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= dock.y)
    assert.equal(await page.getByRole("button", { name: /^(Выполнил |Указать результат)/ }).count(), 1)
  }
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("ironix-v1:guest")).draft)
  await current(1)
  await snap("curl-empty")
  await click("Указать результат")
  await field("Вес одной гантели, кг · Подход 1").fill("12,5")
  await field("Повторения · Подход 1").fill("8")
  await contains("2 × 12,5 кг")
  await click("Сохранить 12,5 кг × 8")
  await click("Пропустить")
  const fresh = await draft()
  assert.equal(fresh.items[0].perDumbbell, true)
  await page.reload()
  await click("Продолжить")
  await current(2)
  await click("Исправить подход 1")
  await click("Ввести вручную")
  assert.equal(await field("Вес одной гантели, кг · Подход 1").inputValue(), "12,5")
  await click("Закрыть")
  assert.deepEqual(await draft(), fresh)
  await snap("curl-new")
  // Only mutate this isolated context. Simulate a pre-unit draft with distinct values.
  await page.evaluate(() => {
    const key = "ironix-v1:guest"
    const value = JSON.parse(localStorage.getItem(key))
    const item = value.draft.items[0]
    delete item.perDumbbell
    delete item.plan
    item.sets.forEach((s) => delete s.slot)
    Object.assign(item.sets[1], { kg: "20", reps: "7" })
    localStorage.setItem(key, JSON.stringify(value))
  })
  const legacy = await draft()
  await page.reload()
  await click("Продолжить")
  await current(2)
  await contains("В старой записи")
  await snap("curl-legacy")
  await click("Другой результат")
  await click("Ввести вручную")
  assert.equal(await field("Вес, кг · способ ввода неизвестен · Подход 2").inputValue(), "20")
  assert.equal(await page.getByText(/2 × .*кг/).count(), 0)
  await click("Закрыть")
  assert.deepEqual(await draft(), legacy)
  await click("Исправить подход 1")
  await click("Ввести вручную")
  await field("Повторения · Подход 1").fill("9")
  await click("Сохранить 12,5 кг × 9")
  await page.reload()
  await click("Продолжить")
  await current(2)
  const edited = await draft()
  assert.equal(edited.items[0].perDumbbell, undefined)
  assert.deepEqual(edited.items[0].sets[0], { ...legacy.items[0].sets[0], reps: "9" })
  assert.deepEqual(edited.items[0].sets[1], legacy.items[0].sets[1])
  await click("Добавить упражнение")
  await field("Поиск").fill("Отжимания")
  await click("Добавить Отжимания")
  await click("Другой результат")
  await click("Ввести вручную")
  await field("Повторения · Подход 1").fill("6")
  assert.equal(await field("Дополнительный вес, кг · Подход 1").inputValue(), "0")
  await click("Сохранить 0 кг × 6")
  await contains("Пропустить")
  await click("Боль · остановить упражнение")
  await click("Остановить")
  await contains("Упражнение остановлено")
  assert.equal(await page.getByRole("button", { name: /^(Выполнил |Указать результат)/ }).count(), 0)
  assert.equal((await draft()).restEnd, 0)
  const stopped = (await draft()).items.find((m) => m.id === "push")
  assert.equal(stopped.pain, true)
  assert.equal(stopped.sets[0].done, true)
  await page.reload()
  await click("Продолжить")
  await contains("Упражнение остановлено")
  await click("Список и порядок")
  await click("Выше")
  await contains("Упражнение остановлено")
  assert.equal(await page.getByRole("button", { name: "Заменить", exact: true }).count(), 0)
  assert.deepEqual((await draft()).items[0], stopped)
  await click("Добавить упражнение")
  await field("Поиск").fill("Отжимания")
  assert.equal(await page.getByRole("button", { name: "Добавить Отжимания", exact: true }).count(), 0)
  assert.deepEqual(errors, [])
  console.log("Workout, report, recommendation, library, measurements, history and pause passed")
} catch (e) {
  console.error(await page.locator("body").innerText(), errors)
  throw e
} finally {
  await browser.close()
}
