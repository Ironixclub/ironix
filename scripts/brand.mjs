import { writeFile } from "node:fs/promises"
import sharp from "sharp"
const x =
  "M0 5H72Q78 5 82 10L170 115 260 10Q264 5 270 5H340L206 154 340 304H264L170 192 74 304H0L134 154Z"
const glyphs = [
  "M0 5H60V304H0Z",
  "M120 304V5H313C455 5 455 200 321 203L428 304H346L246 204H219V152H310C380 152 380 58 315 58H178V304Z",
  "M622 0C730 0 795 63 795 154S730 309 622 309 449 246 449 154 514 0 622 0ZM622 53C546 53 507 91 507 154S546 256 622 256 737 218 737 154 698 53 622 53Z",
  "M840 304V5H873Q883 5 891 13L1082 214V5H1140V304H1097Q1091 304 1086 298L898 95V304Z",
  "M1201 5H1260V304H1201Z",
  x,
]
const metal =
  '<defs><linearGradient id="ti" x2="0" y2="1"><stop stop-color="#fff7ec"/><stop offset=".42" stop-color="#d2c7b9"/><stop offset=".85" stop-color="#a6998b"/><stop offset="1" stop-color="#c3b5a5"/></linearGradient></defs>'
const svg = (box, body) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + box + '">' + body + "</svg>"
for (const [suffix, color] of [
  ["", "url(#ti)"],
  ["-white", "#f7f6f4"],
  ["-dark", "#101010"],
]) {
  await writeFile(
    "public/brand/ironix-logo" + suffix + ".svg",
    svg(
      "0 0 1634 309",
      (suffix ? "" : metal) +
        '<g fill="' +
        color +
        '" fill-rule="evenodd">' +
        glyphs
          .map((d, i) => "<path " + (i === 5 ? 'transform="translate(1294)" ' : "") + 'd="' + d + '"/>')
          .join("") +
        "</g>",
    ),
  )
}
const icon = svg(
  "0 0 512 512",
  metal +
    '<rect width="512" height="512" rx="118" fill="#101011"/><path transform="translate(86 102)" fill="url(#ti)" d="' +
    x +
    '"/>',
)
for (const file of ["brand/ironix-icon", "favicon"]) await writeFile("public/" + file + ".svg", icon)
for (const size of [180, 192, 512])
  await sharp(Buffer.from(icon))
    .resize(size)
    .png()
    .toFile("public/brand/icon-" + size + ".png")
