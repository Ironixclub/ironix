import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Dumbbell, House, BookOpen, Utensils, ChartNoAxesCombined, Play, Pause, X } from "lucide-react"
import { type Workout, clock } from "@/lib/model"
import { elapsedWorkoutMs } from "@/lib/training"
import type { Screen } from "./Home"

const routes = [
  ["home", "Главная", House],
  ["workouts", "Тренировки", Dumbbell],
  ["library", "Упражнения", BookOpen],
  ["nutrition", "Питание", Utensils],
  ["progress", "Прогресс", ChartNoAxesCombined],
] as const
export function Navigation({ view, go }: { view: string; go: (s: Screen) => void }) {
  const current = routes.findIndex(
    (r) => r[0] === (view === "report" ? "progress" : view === "plan" ? "workouts" : view),
  )
  const [pos, set] = useState<number>()
  const tracking = useRef<{ id: number; x: number; y: number; dragged: boolean } | null>(null)
  const skip = useRef(false)
  function position(e: PointerEvent<HTMLElement>) {
    const [first, second] = Array.from(e.currentTarget.querySelectorAll("button")).map((button) =>
      button.getBoundingClientRect(),
    )
    const vertical = Math.abs(second.top - first.top) > Math.abs(second.left - first.left)
    const offset = vertical
      ? (e.clientY - first.top - first.height / 2) / (second.top - first.top)
      : (e.clientX - first.left - first.width / 2) / (second.left - first.left)
    return Math.max(0, Math.min(routes.length - 1, offset))
  }
  function cancel() {
    tracking.current = null
    set(undefined)
  }
  return (
    <nav
      className={"bottomNav glass" + (pos !== undefined ? " tracking" : "")}
      aria-label="Разделы"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        skip.current = false
        tracking.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false }
        set(position(e))
      }}
      onPointerMove={(e) => {
        const p = tracking.current
        if (!p || p.id !== e.pointerId) return
        if (
          e.currentTarget.clientWidth > e.currentTarget.clientHeight &&
          !p.dragged &&
          Math.abs(e.clientY - p.y) > 14 &&
          Math.abs(e.clientX - p.x) < 6
        ) {
          skip.current = true
          cancel()
          return
        }
        if (!p.dragged && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return
        p.dragged = true
        e.currentTarget.setPointerCapture(e.pointerId)
        set(position(e))
      }}
      onPointerUp={(e) => {
        const p = tracking.current
        if (!p || p.id !== e.pointerId) return
        const r = e.currentTarget.getBoundingClientRect()
        const outside =
          e.clientY < r.top - 24 ||
          e.clientY > r.bottom + 24 ||
          e.clientX < r.left - 24 ||
          e.clientX > r.right + 24
        skip.current = p.dragged || outside
        if (p.dragged && !outside) go(routes[Math.round(position(e))][0])
        cancel()
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={(e) => {
        if (e.target === e.currentTarget) cancel()
      }}
      onPointerLeave={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) cancel()
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          skip.current = true
          cancel()
          return
        }
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"))
        const index = buttons.indexOf(e.target as HTMLButtonElement)
        const dest = (
          {
            ArrowDown: index + 1,
            ArrowUp: index - 1,
            ArrowRight: index + 1,
            ArrowLeft: index - 1,
            Home: 0,
            End: routes.length - 1,
          } as Record<string, number>
        )[e.key]
        if (dest === undefined) return
        e.preventDefault()
        const next = (dest + routes.length) % routes.length
        buttons[next].focus({ preventScroll: true })
        go(routes[next][0])
      }}
    >
      <span
        className="lens"
        hidden={current < 0 && pos === undefined}
        aria-hidden
        style={
          {
            "--pos": pos ?? current,
            width: 100 / routes.length + "%",
            transform:
              "translateX(" +
              (pos ?? current) * 100 +
              "%) scale(" +
              (pos !== undefined ? 1.065 : 1) +
              ")",
          } as React.CSSProperties
        }
      />
      {routes.map(([key, label, Icon], i) => (
        <button
          key={key}
          data-route={key}
          aria-current={i === current ? "page" : undefined}
          className={Math.round(pos ?? current) === i ? "chosen" : ""}
          onClick={(e) => {
            if (!skip.current || !e.detail) go(key)
            skip.current = false
          }}
        >
          <Icon />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

export function MiniPlayer({ draft, resume }: { draft: Workout; resume: () => void }) {
  const [now, tick] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  return (
    <button className="miniPlayer" onClick={resume} aria-label="Вернуться к занятию">
      {draft.pausedAt ? <Pause /> : <Play fill="currentColor" />}
      <b>{draft.title}</b>
      {!draft.pausedAt && draft.restEnd > now && <small>Отдых {clock(draft.restEnd - now)}</small>}
      <span>{clock(elapsedWorkoutMs(draft, now))}</span>
    </button>
  )
}

export function Countdown({
  title,
  complete,
  cancel,
}: {
  title: string
  complete: () => void
  cancel: () => void
}) {
  const [count, set] = useState(3)
  const done = useRef(complete)
  useEffect(() => {
    done.current = complete
  })
  useEffect(() => {
    const until = performance.now() + 3000
    const timer = setInterval(() => {
      const left = Math.ceil((until - performance.now()) / 1000)
      if (left <= 0) {
        clearInterval(timer)
        done.current()
      } else set(left)
    }, 40)
    return () => clearInterval(timer)
  }, [])
  return (
    <main
      className="countdown"
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel()
      }}
    >
      <button autoFocus className="circle" aria-label="Отменить запуск" onClick={cancel}>
        <X />
      </button>
      <button className="counter" aria-label="Начать сразу" onClick={complete}>
        <svg viewBox="0 0 120 120" aria-hidden>
          <circle cx="60" cy="60" r="54" />
          <circle
            cx="60"
            cy="60"
            r="54"
            pathLength="100"
            strokeDasharray="100"
            transform="rotate(-90 60 60)"
          />
        </svg>
        <span key={count} aria-live="polite">
          {count}
        </span>
      </button>
      <h2>{title}</h2>
    </main>
  )
}
