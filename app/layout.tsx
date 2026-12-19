import type { Metadata, Viewport } from "next"
import "@fontsource-variable/inter/index.css"
import "./globals.css"
export const metadata: Metadata = {
  title: "IRONIX — Дневник тренировок",
  description: "Ваш план, подходы и прогресс в силовых тренировках.",
  icons: { icon: "/favicon.svg", apple: "/brand/icon-180.png" },
}
export const viewport: Viewport = {
  themeColor: "#07080a",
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
