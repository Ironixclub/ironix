import type { NextConfig } from "next"
const config: NextConfig = {
  devIndicators: false,
  turbopack: { root: process.cwd() },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }]
  },
}
export default config
