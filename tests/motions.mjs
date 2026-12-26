import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { chromium } from "playwright"

const base = process.env.BASE_URL || "http://127.0.0.1:3030"
const outDir = "test-results/motions"
await mkdir(outDir, { recursive: true })

const legacy = new Set(["bench", "legs", "pulldown", "row"])
const items = [
  ["bench", "Жим штанги лёжа"],
  ["legs", "Жим ногами"],
  ["pulldown", "Тяга верхнего блока"],
  ["row", "Тяга нижнего блока"],
  ["dbbench", "Жим гантелей лёжа"],
  ["curl", "Сгибание рук с гантелями"],
  ["lateral", "Махи гантелями в стороны"],
  ["wrist", "Сгибание кистей с гантелями"],
  ["incline-dumbbell-press", "Жим гантелей на наклонной скамье"],
  ["press", "Жим гантелей сидя"],
  ["chest-supported-dumbbell-row", "Тяга гантелей с опорой грудью"],
  ["push", "Отжимания"],
  ["close", "Узкие отжимания с колен"],
  ["crunch", "Скручивания"],
  ["abduction", "Отведение ноги лёжа"],
  ["air", "Приседания"],
  ["goblet", "Кубковый присед"],
  ["lunge", "Выпады назад с гантелями"],
  ["ext", "Разгибание ног сидя"],
  ["seated-leg-curl", "Сгибание ног сидя"],
  ["hip-abduction-machine", "Разведение ног сидя"],
]

const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
})
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
page.setDefaultTimeout(15000)

const click = (name) => page.getByRole("button", { name, exact: true }).last().click()
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

async function openExercise(title) {
  const exactTitle = new RegExp("^" + escapeRe(title) + "$")
  await page.getByLabel("Поиск", { exact: true }).fill(title)
  await page
    .locator(".list .item")
    .filter({ has: page.locator("b", { hasText: exactTitle }) })
    .first()
    .click()
}

try {
  await page.goto(base)
  await page.getByText(/Локальный режим · данные профиля/).waitFor()
  await page.locator('[name="username"]').fill("motion_review")
  const password = crypto.randomUUID()
  await page.locator('[name="password"]').fill(password)
  await page.locator('[name="confirmPassword"]').fill(password)
  await click("Создать аккаунт")
  await click("Пропустить")
  await click("Отмена")
  await page.getByRole("button", { name: /Гайды упражнений/ }).click()

  for (const [id, title] of items) {
    await openExercise(title)
    await click("Видео")
    const clip = page.locator("video")
    const expectedSrc = "/motion/" + id + ".mp4"
    const expectedPoster = "/motion/" + id + ".webp"
    assert.equal(await clip.getAttribute("src"), expectedSrc, id + " src")
    assert.equal(await clip.getAttribute("poster"), expectedPoster, id + " poster")

    const posterStatus = await page.evaluate(async (url) => {
      const res = await fetch(url)
      return res.status
    }, expectedPoster)
    assert.equal(posterStatus, 200, id + " poster HTTP 200")

    const dims = await clip.evaluate(async (el) => {
      await el.play()
      const size = { w: el.videoWidth, h: el.videoHeight }
      el.pause()
      return size
    })
    const expectedW = legacy.has(id) ? 800 : 720
    const expectedH = legacy.has(id) ? 640 : 720
    assert.deepEqual(dims, { w: expectedW, h: expectedH }, id + " dimensions")

    if (id === "curl") {
      await click("Замедлить × 0,5")
      assert.equal(await clip.evaluate((el) => el.playbackRate), 0.5, "curl playbackRate")
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [1280, 800],
      ]) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(120)
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          "curl overflow " + width,
        )
        if (width === 390 || width === 1280) {
          await page.screenshot({ path: outDir + "/curl-" + width + ".png" })
        }
      }
      await page.setViewportSize({ width: 390, height: 844 })
    }

    await click("Закрыть")
    console.log("OK", id, dims.w + "x" + dims.h)
  }

  // Verify video load failure gracefully falls back to illustration
  await page.route("**/motion/lunge.mp4", (r) => r.abort())
  await openExercise("Выпады назад с гантелями")
  await click("Видео")
  await page.getByText("Видео недоступно. Показана иллюстрация.").waitFor()
  assert.equal(await page.locator("video").count(), 0, "video hidden after error")
  assert.ok((await page.locator(".demo .pose").count()) > 0, "illustration fallback visible")
  await page.unroute("**/motion/lunge.mp4")
  await click("Закрыть")

  assert.deepEqual(errors, [])
  console.log("Verified all 21 motion clips, posters, 0.5x rate, responsive layout and fallback")
} finally {
  await browser.close()
}
