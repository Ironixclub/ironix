import type { MetadataRoute } from "next"
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "IRONIX — Дневник тренировок",
    short_name: "IRONIX",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f5",
    theme_color: "#f5f5f5",
    icons: [192, 512].map((size) => ({
      src: "/brand/icon-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  }
}
