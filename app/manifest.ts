import type { MetadataRoute } from "next"
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "IRONIX — Дневник тренировок",
    short_name: "IRONIX",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [192, 512].map((size) => ({
      src: "/brand/icon-" + size + ".png?v=9",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  }
}
