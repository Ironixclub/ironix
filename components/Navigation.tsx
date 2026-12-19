import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Dumbbell, Users, Play, Pause, X } from "lucide-react"
import { type Workout, clock } from "@/lib/model"
import { elapsedWorkoutMs } from "@/lib/training"
import type { Screen } from "./Home"

function RingsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M12 2a10 10 0 1 1-4 1M12 5.8a6.2 6.2 0 1 1-4.4 1.8M12 9.6a2.4 2.4 0 1 1-2 1.1" />
    </svg>
  )
}
const base = [
  ["home", "Сводка", RingsIcon],
  ["workouts", "Тренировка", Dumbbell],
] as const
export function Navigation({
  view,
  go,
  friends,
}: {
  view: string
  go: (s: Screen) => void
  friends: boolean
}) {
  const routes = friends ? [...base, ["club", "Друзья", Users] as const] : base
  const current = view === "plan" || view === "workouts" ? 1 : view === "club" ? 2 : 0
  const [pos, set] = useState<number>()
  const tracking = useRef<{ id: number; x: number; y: number; dragged: boolean } | null>(null)
  const skip = useRef(false)
  function position(e: PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(
      0,
      Math.min(routes.length - 1, ((e.clientX - r.left) * routes.length) / r.width - 0.5),
    )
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
        if (!p.dragged && Math.abs(e.clientY - p.y) > 14 && Math.abs(e.clientX - p.x) < 6) {
          skip.current = true
          cancel()
          return
        }
        if (!p.dragged && Math.abs(e.clientX - p.x) < 5) return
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
          { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: routes.length - 1 } as Record<
            string,
            number
          >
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
        aria-hidden
        style={{
          width: 100 / routes.length + "%",
          transform:
            "translateX(" +
            (pos ?? current) * 100 +
            "%) scale(" +
            (pos !== undefined ? 1.065 : 1) +
            ")",
        }}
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
