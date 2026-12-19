import { useLayoutEffect, useRef, useState, type PointerEvent } from "react"
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Minus,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react"
import { add, clock, dateLabel, local, monday, weekDays, type Plan } from "@/lib/model"
import { generate, isPaused, streak } from "@/lib/program"
import { totals, working } from "@/lib/training"
import { defaultTiles, readTiles, saveLocal, tileNames, type Tile, type Template } from "@/lib/storage"
import { Glyphs, PlanDetails, PlanFacts, fromPlan } from "./Workouts"
import { Modal } from "./Shared"
import type { HomeProps } from "./Home"

const week = (date: string) => Array.from({ length: 7 }, (_, i) => add(monday(date), i))
function Calendar({
  date,
  select,
  close,
  today,
}: {
  date: string
  select: (d: string) => void
  close: () => void
  today: string
}) {
  const [month, set] = useState(date.slice(0, 7) + "-01")
  const next = add(month, 32).slice(0, 7) + "-01"
  return (
    <Modal title="Календарь" close={close}>
      <div className="between">
        <button
          className="circle"
          aria-label="Предыдущий месяц"
          onClick={() => set(add(month, -1).slice(0, 7) + "-01")}
        >
          <ChevronLeft />
        </button>
        <b>{local(month).toLocaleDateString("ru-RU", { month: "long", year: "numeric" })}</b>
        <button className="circle" aria-label="Следующий месяц" onClick={() => set(next)}>
          <ChevronRight />
        </button>
      </div>
      <div className="monthPick">
        {weekDays.map((x) => (
          <small key={x}>{x}</small>
        ))}
        {Array.from({ length: 42 }, (_, i) => add(monday(month), i))
          .filter((d) => d < next)
          .map((d) =>
            d < month ? (
              <span key={d} />
            ) : (
              <button
                key={d}
                aria-pressed={d === date}
                aria-current={d === today ? "date" : undefined}
                onClick={() => select(d)}
              >
                {local(d).getDate()}
              </button>
            ),
          )}
      </div>
      <button className="secondary" onClick={() => select(today)}>
        Сегодня
      </button>
    </Modal>
  )
}
function Rings({ metrics }: { metrics: [string, number, number, string][] }) {
  const colors = ["#ff275d", "var(--lime)", "#00e5ec"]
  return (
    <div className="weekRings">
      <svg viewBox="0 0 144 144" aria-hidden>
        {metrics.map(([label, n, goal], i) => {
          const r = 62 - i * 19
          return (
            <g key={label} stroke={colors[i]} fill="none" strokeWidth="17">
              <circle cx="72" cy="72" r={r} opacity=".19" />
              {goal > 0 && n > 0 && (
                <circle
                  className="ringFill"
                  cx="72"
                  cy="72"
                  r={r}
                  pathLength="100"
                  strokeDasharray={Math.min(100, (n / goal) * 100) + " 100"}
                  strokeLinecap="round"
                  transform="rotate(-90 72 72)"
                />
              )}
              <g
                transform={"translate(72 " + (72 - r) + ")"}
                stroke={n && goal ? "#111" : "currentColor"}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.65"
                opacity={n && goal ? 1 : 0.6}
              >
                {i === 2 ? (
                  <path d="M0 5V-5m-4 4 4-4 4 4" />
                ) : (
                  <path d={i ? "M-6 0H1M-2 -4L2 0 -2 4M2 -4L6 0 2 4" : "M-5 0H5M1 -4L5 0 1 4"} />
                )}
              </g>
            </g>
          )
        })}
      </svg>
      <span>
        {metrics.map(([label, n, goal, unit], i) => (
          <span key={label}>
            {label}
            <strong style={{ color: colors[i] }}>
              {n}
              {goal > 0 ? "/" + goal : ""}
              {unit}
            </strong>
          </span>
        ))}
      </span>
    </div>
  )
}
export function Bars({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values)
  return (
    <span className="bars" aria-hidden>
      {values.map((n, i) => (
        <span key={i}>
          <i style={{ height: n ? Math.max(3, (100 * n) / max) + "%" : 1 }} />
          {labels[i] && <small>{labels[i]}</small>}
        </span>
      ))}
    </span>
  )
}

type TileDrag = {
  key: Tile
  x: number
  y: number
  left: number
  top: number
  before: Tile[]
  pointer: number
}
function lift(box: HTMLElement, d: TileDrag) {
  const rect = box.getBoundingClientRect()
  const face = box.querySelector<HTMLElement>(".tileFace")!
  face.style.transform = `translate(${d.left - rect.left}px, ${d.top - rect.top}px) scale(1.055)`
}

type Props = HomeProps & {
  owner: string
  units: string
  editTemplate: (t: Template) => void
  templateFor: (p: Plan) => Template | undefined
  openMetric: (metric: "time" | "volume") => void
}
export function Summary({
  owner,
  units,
  plans,
  data,
  today,
  configured,
  go,
  start,
  draft,
  report,
  children,
  editTemplate,
  templateFor,
  openMetric,
}: Props & { children?: React.ReactNode }) {
  const [date, select] = useState(today),
    [calendar, showCalendar] = useState(false),
    [details, showDetails] = useState<Plan>()
  const [saved, save] = useState(() => readTiles(owner)),
    [pending, setPending] = useState<Tile[]>(),
    [adding, setAdding] = useState(false),
    [error, warn] = useState("")
  const editing = !!pending,
    order = pending ?? saved
  const profile = configured ? data.settings?.profile : undefined
  function around(d: string) {
    if (!profile || d < profile.start) return []
    return plans.length && d >= plans[0].date && d <= plans[plans.length - 1].date
      ? plans
      : generate(profile, d, data)
  }
  const dates = week(date)
  const blocks = [...new Set([around(dates[0]), around(dates[6])])].flat()
  const schedule = (d: string) =>
    isPaused(data.settings, d) ? undefined : blocks.find((p) => p.date === d && p.ids.length)
  const planned = schedule(date)
  const done = data.history.find((w) => w.planned === date) ?? data.history.find((w) => w.date === date)
  const current = date === today
  const days = week(today)
  const sessions = data.history.filter((w) => days.includes(w.date) && w.date <= today)
  const sums = totals(sessions)
  const work = sessions
    .flatMap((w) => w.items)
    .flatMap((m) => m.sets)
    .filter(working).length
  const targets = days
    .map((d) =>
      isPaused(data.settings, d) ? undefined : around(d).find((p) => p.date === d && p.ids.length),
    )
    .filter((p): p is Plan => !!p)
  const sets = targets.reduce(
    (n, p) => n + (p.custom?.reduce((s, x) => s + x.sets, 0) ?? p.ids.length * p.target.sets),
    0,
  )
  const minutes = Math.round(sums.ms / 60000)
  const latest = data.history[0]
  const chain = configured ? streak(data, today) : 0
  function tile(key: Tile) {
    switch (key) {
      case "rings":
        return (
          <Rings
            metrics={[
              ["Тренировки", sessions.length, targets.length, ""],
              ["Подходы", work, sets, ""],
              ["Время", minutes, targets.reduce((n, p) => n + p.minutes, 0), " мин"],
            ]}
          />
        )
      case "volume":
      case "time": {
        const volume = key === "volume",
          scale = units === "t" ? 1000 : 1
        return (
          <span className={"stat " + key}>
            <small>За неделю</small>
            <strong>
              {volume
                ? (sums.volume / scale).toLocaleString("ru-RU", {
                    maximumFractionDigits: scale === 1 ? 2 : 4,
                  })
                : minutes}
              <em>{volume ? (scale === 1 ? " кг" : " т") : " мин"}</em>
            </strong>
            <Bars
              labels={weekDays}
              values={days.map((d) => {
                const t = totals(sessions.filter((w) => w.date === d))
                return volume ? t.volume : t.ms
              })}
            />
          </span>
        )
      }
      case "history":
        return latest ? (
          <span className="row">
            <Glyphs ids={latest.items.map((x) => x.id).slice(0, 1)} />
            <span className="grow">
              <b>{latest.title}</b>
              <strong className="mint">{clock(totals([latest]).ms)}</strong>
            </span>
            <small>{dateLabel(latest.date)}</small>
          </span>
        ) : (
          <span className="emptyHistory">Завершите первое занятие, чтобы увидеть его в истории.</span>
        )
      case "streak":
        return (
          <span className="stat">
            <Flame />
            <strong>{chain}</strong>
            <small>Занятий подряд по плану</small>
          </span>
        )
      case "sets":
        return (
          <span className="stat">
            <small>Рабочих за неделю</small>
            <strong>{work}</strong>
            <small>Без разминки</small>
          </span>
        )
    }
  }
  const grid = useRef<HTMLDivElement>(null)
  const drag = useRef<TileDrag | undefined>(undefined)
  const previous = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    for (const box of grid.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? []) {
      const key = box.dataset.tile!,
        old = previous.current.get(key)
      if (drag.current && key === drag.current.key) {
        lift(box, drag.current)
        continue
      }
      if (!old) continue
      const rect = box.getBoundingClientRect()
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        box.animate(
          [
            { transform: "translate(" + (old.left - rect.left) + "px," + (old.top - rect.top) + "px)" },
            { transform: "none" },
          ],
          { duration: 240, easing: "ease-out" },
        )
    }
    previous.current.clear()
  }, [pending])
  function move(key: Tile, index: number) {
    if (index < 0 || index >= order.length || index === order.indexOf(key)) return
    grid.current
      ?.querySelectorAll<HTMLElement>("[data-tile]")
      .forEach((box) => previous.current.set(box.dataset.tile!, box.getBoundingClientRect()))
    const list = order.filter((x) => x !== key)
    list.splice(index, 0, key)
    setPending(list)
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    const el = e.currentTarget.querySelector<HTMLElement>('[data-tile="' + d.key + '"]')!
    d.left += e.clientX - d.x
    d.top += e.clientY - d.y
    d.x = e.clientX
    d.y = e.clientY
    if (e.clientY > window.innerHeight - 100) window.scrollBy(0, 8)
    else if (e.clientY < 85) window.scrollBy(0, -8)
    lift(el, d)
    // Hit-test destination slots without counting the animated tiles crossing them.
    const slots = e.currentTarget.querySelectorAll<HTMLElement>("[data-tile]")
    const gridRect = e.currentTarget.getBoundingClientRect()
    const target = Array.from(slots).find((slot) => {
      const x = e.clientX - gridRect.left - slot.offsetLeft
      const y = e.clientY - gridRect.top - slot.offsetTop
      return x >= 0 && y >= 0 && x <= slot.offsetWidth && y <= slot.offsetHeight
    })?.dataset.tile as Tile | undefined
    if (target && target !== d.key) move(d.key, order.indexOf(target))
  }
  function release(cancel = false) {
    const d = drag.current
    if (!d) return
    if (cancel) setPending(d.before)
    const box = grid.current?.querySelector<HTMLElement>(".lifting")
    box?.classList.remove("lifting")
    box?.querySelector<HTMLElement>(".tileFace")?.style.removeProperty("transform")
    drag.current = undefined
  }
  function finish() {
    try {
      saveLocal(owner, "tiles", order)
      save(order)
      setPending(undefined)
      warn("")
      window.scrollTo(0, 0)
    } catch {
      warn("Не удалось сохранить сводку на устройстве.")
    }
  }
  return (
    <div className={"summary" + (editing ? " editing" : "")}>
      {editing ? (
        <div className="editHead between">
          <button className="circle" aria-label="Добавить блок" onClick={() => setAdding(true)}>
            <Plus />
          </button>
          <b>Изменить сводку</b>
          <button className="circle launch" aria-label="Готово" onClick={finish}>
            <Check />
          </button>
        </div>
      ) : (
        <div className="summaryStart">
          <div className="between greeting">
            <b>{profile ? "Привет, " + profile.name : current ? "Сегодня" : "Обзор"}</b>
            <button onClick={() => showCalendar(true)}>
              {dateLabel(date, true)} <ChevronDown />
            </button>
          </div>
          <div className="weekPicker">
            {dates.map((d, i) => {
              const completed = data.history.some((w) => w.date === d),
                plan = schedule(d)
              return (
                <button
                  key={d}
                  aria-label={
                    dateLabel(d, true) + (completed ? ", выполнено" : plan ? ", по плану" : "")
                  }
                  aria-current={d === today ? "date" : undefined}
                  aria-pressed={d === date}
                  onClick={() => select(d)}
                >
                  {weekDays[i]}
                  <b>{local(d).getDate()}</b>
                  <span>{completed ? <Check /> : plan ? <i /> : null}</span>
                </button>
              )
            })}
          </div>
          {!current && (
            <button className="link" onClick={() => select(today)}>
              Сегодня
            </button>
          )}
          {current && draft ? (
            <article className="trainingCard">
              <Glyphs ids={draft.items.map((m) => m.id)} />
              <strong>{draft.title}</strong>
              <small>
                {draft.pausedAt ? "Занятие на паузе" : "Идёт тренировка"} · {totals([draft]).sets} подх.
              </small>
              <button className="primary" onClick={() => go("active")}>
                Продолжить тренировку
              </button>
            </article>
          ) : done && (!planned || done.planned === date || !current) ? (
            <article className="trainingCard">
              <Glyphs ids={done.items.map((m) => m.id)} />
              <strong>{done.title}</strong>
              <small>
                {current ? "Завершено сегодня" : dateLabel(date)} · {totals([done]).sets} подх.
              </small>
              <button className="primary" onClick={() => report(done)}>
                Посмотреть итог
              </button>
            </article>
          ) : planned ? (
            <article className="trainingCard">
              <div className="between">
                <Glyphs ids={planned.ids} />
                {current && (
                  <button
                    className="circle"
                    aria-label="Изменить тренировку"
                    onClick={() => editTemplate(templateFor(planned) ?? fromPlan(planned, data))}
                  >
                    <Pencil />
                  </button>
                )}
              </div>
              <button className="planName" onClick={() => showDetails(planned)}>
                <strong>{planned.title}</strong>
                <PlanFacts plan={planned} />
              </button>
              {planned.reason && <small>{planned.reason}</small>}
              <button
                className="primary"
                onClick={() => (current ? start(planned) : showDetails(planned))}
              >
                {current ? "Начать тренировку" : "Упражнения"}
              </button>
            </article>
          ) : profile ? (
            <article className="trainingCard">
              <Moon />
              <strong>
                {isPaused(data.settings, date) && !data.settings?.restDays?.includes(date)
                  ? "Пауза программы"
                  : "День отдыха"}
              </strong>
              <small>Отдых не прерывает серию.</small>
              <button className="primary" onClick={() => go("workouts")}>
                Выбрать тренировку
              </button>
            </article>
          ) : null}
          {current && children}
          {!current && !profile && !done && <p>Нет записей за этот день.</p>}
        </div>
      )}
      <div className="tileColumn">
        <div
          className="tileGrid"
          ref={grid}
          onPointerMove={pointer}
          onPointerCancel={() => release(true)}
          onPointerUp={() => release()}
          onLostPointerCapture={(e) => {
            if (e.target === e.currentTarget) release(true)
          }}
        >
          {order.map((key, i) => (
            <div
              key={key}
              data-tile={key}
              className={"fitnessTile " + (key === "rings" || key === "history" ? "wide" : "")}
            >
              <div className="tileFace">
                <button
                  className="tileBody"
                  aria-label={tileNames[key]}
                  onClick={() => {
                    if (!editing) {
                      if (key === "time" || key === "volume") openMetric(key)
                      else go("progress")
                    }
                  }}
                  onPointerDown={(e) => {
                    if (!editing || e.button !== 0 || drag.current) return
                    const el = e.currentTarget.closest<HTMLElement>("[data-tile]")!,
                      rect = el.getBoundingClientRect()
                    drag.current = {
                      key,
                      x: e.clientX,
                      y: e.clientY,
                      left: rect.left,
                      top: rect.top,
                      before: order,
                      pointer: e.pointerId,
                    }
                    grid.current!.setPointerCapture(e.pointerId)
                    el.classList.add("lifting")
                    lift(el, drag.current)
                  }}
                >
                  <span className="tileTitle">
                    {tileNames[key]}
                    {!editing && <ChevronRight />}
                  </span>
                  {tile(key)}
                </button>
                {editing && (
                  <>
                    <button
                      className="removeTile"
                      aria-label={"Убрать · " + tileNames[key]}
                      onClick={() => setPending(order.filter((x) => x !== key))}
                    >
                      <Minus />
                    </button>
                    <div className="reorder">
                      <button
                        aria-label={"Раньше · " + tileNames[key]}
                        disabled={!i}
                        onClick={() => move(key, i - 1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        aria-label={"Позже · " + tileNames[key]}
                        disabled={i === order.length - 1}
                        onClick={() => move(key, i + 1)}
                      >
                        <ArrowDown />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        {error && <small role="alert">{error}</small>}
        {editing ? (
          <>
            <button className="secondary" onClick={() => setAdding(true)}>
              <Plus />
              Добавить
            </button>
            <div className="editOptions">
              <button className="secondary" onClick={() => setPending([...defaultTiles])}>
                <RotateCcw />
                Стандартный набор
              </button>
              <button
                className="link"
                onClick={() => {
                  setPending(undefined)
                  warn("")
                }}
              >
                Отмена
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              className="secondary"
              onClick={() => {
                setPending([...saved])
                window.scrollTo(0, 0)
              }}
            >
              Изменить сводку
            </button>
            <div className="cardPair">
              <button onClick={() => go("plan")}>
                <CalendarDays />
                План
              </button>
              <button onClick={() => go("progress")}>
                <ChartNoAxesCombined />
                Прогресс
              </button>
            </div>
          </>
        )}
      </div>
      {calendar && (
        <Calendar
          date={date}
          today={today}
          close={() => showCalendar(false)}
          select={(d) => {
            select(d)
            showCalendar(false)
          }}
        />
      )}
      {details && <PlanDetails data={data} plan={details} close={() => showDetails(undefined)} />}
      {adding && (
        <Modal title="Добавить блок" close={() => setAdding(false)}>
          {(Object.keys(tileNames) as Tile[])
            .filter((k) => !order.includes(k))
            .map((k) => (
              <button
                key={k}
                className="secondary"
                onClick={() => {
                  setPending([...order, k])
                  setAdding(false)
                }}
              >
                <Plus />
                {tileNames[k]}
              </button>
            ))}
          {order.length === Object.keys(tileNames).length && <p>Все блоки уже в сводке.</p>}
        </Modal>
      )}
    </div>
  )
}
