import type { MetadataRoute } from "next"
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "IRONIX — Дневник тренировок",
    short_name: "IRONIX",
    start_url: "/",
    display: "standalone",
    background_color: "#07080a",
    theme_color: "#07080a",
    icons: [192, 512].map((size) => ({
      src: "/brand/icon-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  }
}
