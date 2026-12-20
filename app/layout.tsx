import type { Metadata, Viewport } from "next"

import "@fontsource-variable/inter/index.css"
import "./globals.css"
import "./fitness.css"
export const metadata: Metadata = {
  title: "IRONIX — Дневник тренировок",
  description: "Ваш план, подходы и прогресс в силовых тренировках.",
  icons: { icon: "/favicon.svg?v=9", apple: "/brand/icon-180.png?v=9" },
}
export const viewport: Viewport = {
  themeColor: "#0d0e10",
  colorScheme: "dark",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
