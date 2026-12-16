import { chromium } from "playwright"
const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage()
  page.on("pageerror", (e) => console.log(e))
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text())
  })
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3030")
  await page.waitForSelector("h1")
  await page.waitForLoadState("networkidle")
  for (const width of [1440, 1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 990 })
    await page.screenshot({ path: "/tmp/ironix-" + width + ".png" })
    console.log(width, await page.evaluate(() => document.documentElement.scrollWidth))
  }
} finally {
  await browser.close()
}
