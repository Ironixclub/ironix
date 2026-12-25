import { existsSync } from "node:fs"
import type { NextConfig } from "next"
const review = existsSync("public/equipment-review")
if (review && process.env.VERCEL_ENV === "production")
  throw new Error("Remove internal equipment before production")
const config: NextConfig = {
  devIndicators: false,
  env: { NEXT_PUBLIC_EQUIPMENT_REVIEW: review ? "1" : "0" },
  turbopack: { root: process.cwd() },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }]
  },
}
export default config
