import { type Muscle, muscles } from "@/lib/catalog"
import { useId } from "react"
type Shape = [Muscle | "base", string]
const limbs: Shape[] = [
  ["base", "M50 2 Q38 2 39 15 L38 16 40 22 42 23 43 27 48 32 50 32"],
  ["base", "M43 26L42 34 34 38 50 43 50 32Z"],
  ["shoulder", "M33 38 Q18 37 18 59 L26 55 34 45Z"],
  ["forearm", "M16 79 Q10 83 8 94L4 111 10 113 21 93 23 81 20 84 13 101Z M16 81L21 77 14 97Z"],
  ["base", "M4 111L0 120 1 124 4 119 2 130 6 132 11 122 10 113Z"],
  ["base", "M30 168L37 171 42 167 41 176 38 181 32 178Z"],
  ["base", "M32 178L40 179 42 210 42 222 36 222 31 203 29 191Z"],
  ["base", "M36 221L42 221 43 230 41 234 28 234 28 230Z"],
]
const front: Shape[] = [
  ["chest", "M49.5 44Q42 41 34 43L26 55 32 65Q40 69 49.5 63Z"],
  ["biceps", "M26 56C18 56 17 68 17 78Q24 75 27 64Z M17 61L15 76 18 69 21 57Z"],
  ["triceps", "M28 60L28 71 23 80 22 76 26 68Z"],
  [
    "core",
    "M30 64L37 69 39 95 32 90 33 80Z M32 91L39 97 47 113 31 103Z M49 65L40 68 39 75 49 74Z M49 75L39 76 40 84 49 83Z M49 84L40 85 41 93 49 93Z M49 94L41 94 49 115Z",
  ],
  ["base", "M32 103L49 116 49 128 40 116Z"],
  [
    "quads",
    "M30 101Q22 127 30 158L34 164 32 136Z M31 104L38 115Q44 133 37 161L33 142Z M40 116L49 129 44 153 42 166 37 169 37 163 42 137Z",
  ],
  ["calf", "M31 178L29 187 31 202 36 217 35 198Z M39 179L43 185 44 198 41 213 39 197Z"],
]
const rear: Shape[] = [
  [
    "back",
    "M42 30L30 38 39 44 50 64 50 36Z M33 42L27 56 35 61 48 64 39 46Z M28 57L33 76 41 85 49 67Z M34 78L34 94 48 99 43 87Z M49 69L43 86 49 99Z",
  ],
  ["triceps", "M26 55Q16 56 15 77L20 68 22 79 28 71Z M18 76L21 72 21 81Z"],
  ["glutes", "M33 95Q27 105 29 119L40 123 49 117 49 100Z"],
  [
    "ham",
    "M28 120Q24 136 32 164L34 149 39 124Z M40 124L48 119Q50 137 42 166L36 149Z M35 151L32 165 40 168Z",
  ],
  ["calf", "M32 175Q24 193 35 201L37 190Z M39 177Q48 192 40 204L37 198Z"],
]
export function Body({ selected, toggle }: { selected: Muscle[]; toggle?: (m: Muscle) => void }) {
  const id = useId()
  return (
    <div className="anatomy">
      {[front, rear].map((view, j) => (
        <svg key={j} viewBox="0 0 100 238" aria-label={j ? "Вид сзади" : "Вид спереди"}>
          <defs>
            {["#5d5d60", "#e2c7aa"].map((c, k) => (
              <linearGradient key={c} id={id + j + "g" + k} x1="0" x2="1" y2=".45">
                <stop stopColor={k ? "#ad9074" : "#363638"} />
                <stop offset=".52" stopColor={c} />
                <stop offset="1" stopColor={k ? "#b99f86" : "#48484b"} />
              </linearGradient>
            ))}
          </defs>
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(100 0) scale(-1 1)" : ""}
              stroke="#161617"
              strokeWidth=".85"
              strokeLinejoin="round"
            >
              {[...limbs, ...view].map(([m, d], i) => (
                <path
                  key={i}
                  d={d}
                  fill={"url(#" + id + j + "g" + Number(m !== "base" && selected.includes(m)) + ")"}
                  onClick={m !== "base" && toggle ? () => toggle(m) : undefined}
                  style={{ cursor: toggle && m !== "base" ? "pointer" : "inherit" }}
                >
                  <title>{m === "base" ? "" : muscles[m]}</title>
                </path>
              ))}
            </g>
          ))}
        </svg>
      ))}
    </div>
  )
}
