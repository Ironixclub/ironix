import { type Muscle, muscles } from "@/lib/catalog"
import anatomy from "@/lib/anatomy.json"

// SVG paths from react-native-body-highlighter (MIT, public/anatomy-LICENSE.txt).
const areas: Partial<Record<string, Muscle>> = {
  chest: "chest",
  abs: "core",
  obliques: "core",
  biceps: "biceps",
  triceps: "triceps",
  trapezius: "back",
  "upper-back": "back",
  "lower-back": "back",
  deltoids: "shoulder",
  forearm: "forearm",
  quadriceps: "quads",
  calves: "calf",
  gluteal: "glutes",
  hamstring: "ham",
}

type Props = { selected: Muscle[]; secondary?: Muscle[]; toggle?: (m: Muscle) => void }

export function Body({ selected, secondary = [], toggle }: Props) {
  return (
    <div className="anatomy">
      {anatomy.map((view, i) => (
        <svg
          key={i}
          viewBox={i ? "724 0 724 1448" : "0 0 724 1448"}
          aria-label={i ? "Вид сзади" : "Вид спереди"}
        >
          {view.map(({ slug, paths }) => {
            const muscle = areas[slug]
            const active = muscle && selected.includes(muscle)
            const select = muscle && toggle ? () => toggle(muscle) : undefined
            return (
              <g
                key={slug}
                fill={
                  !muscle
                    ? "#363637"
                    : active
                      ? "#ebdfcc"
                      : secondary.includes(muscle)
                        ? "#a49787"
                        : "#606065"
                }
                role={select ? "button" : undefined}
                tabIndex={select ? 0 : undefined}
                aria-label={muscle && "Карта · " + muscles[muscle]}
                aria-pressed={select ? active : undefined}
                onClick={select}
                onKeyDown={
                  select &&
                  ((e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      select()
                    }
                  })
                }
              >
                {muscle && <title>{muscles[muscle]}</title>}
                {paths.map((d, j) => (
                  <path key={j} d={d} />
                ))}
              </g>
            )
          })}
        </svg>
      ))}
    </div>
  )
}
