import { useEffect, useRef, useState } from "react"
import { Box } from "lucide-react"
import { byExercise, models, type ModelId } from "@/lib/equipment"

const actor = "Sentinel-Titanium"
type Asset = ModelId | typeof actor
const all: Asset[] = [...(Object.keys(models) as ModelId[]), actor]
const title = (key: Asset) => (key === actor ? "Sentinel Titanium" : models[key][0])

export function ModelReview({ exerciseId }: { exerciseId?: string }) {
  const items = exerciseId ? byExercise[exerciseId] : all
  const [active, select] = useState<Asset>()
  if (!items?.length) return null
  return (
    <div className="modelReview">
      <button
        className="chip"
        aria-expanded={!!active}
        onClick={() => select(active ? undefined : items[0])}
      >
        <Box size={17} />
        {active ? "Скрыть 3D" : exerciseId ? "Посмотреть в 3D" : "Оборудование в 3D"}
      </button>
      {active && (
        <>
          {items.length > 1 && (
            <select
              aria-label="Выбор модели"
              value={active}
              onChange={(e) => select(e.target.value as Asset)}
            >
              {items.map((key) => (
                <option key={key} value={key}>
                  {title(key)}
                </option>
              ))}
            </select>
          )}
          <ModelCanvas key={active} asset={active} />
        </>
      )}
    </div>
  )
}

function ModelCanvas({ asset }: { asset: Asset }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [status, set] = useState("Загрузка модели…")
  const name = asset === actor ? asset : asset + "-" + models[asset][1]
  useEffect(() => {
    const abort = new AbortController()
    const el = canvas.current!
    const fail = () => {
      if (!abort.signal.aborted) set("3D недоступно. Проверьте сеть и поддержку WebGL.")
    }
    el.addEventListener("webglcontextlost", fail)
    import("./modelScene")
      .then(({ mount }) => mount(el, name, abort.signal))
      .then(() => {
        if (!abort.signal.aborted) set("")
      })
      .catch(fail)
    return () => {
      el.removeEventListener("webglcontextlost", fail)
      abort.abort()
    }
  }, [name])
  return (
    <div>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label={title(asset) + " · поворот стрелками"}
        hidden={status.startsWith("3D")}
      />
      <small role="status">{status || title(asset) + " · Вращайте пальцем или стрелками"}</small>
      <small>
        Для внутренней проверки ·{" "}
        {asset === actor ? (
          "Silver Sentinel / Meshy · права уточняются"
        ) : asset === "D" ? (
          "IRONIX · авторство уточняется"
        ) : (
          <>
            Адаптация IRONIX ·{" "}
            <a href="https://vinish.dev/free-3d-models/gym-equipment" target="_blank" rel="noreferrer">
              vinish.dev
            </a>{" "}
            ·{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
          </>
        )}
      </small>
    </div>
  )
}
