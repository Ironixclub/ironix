import { exercise, muscles } from "@/lib/catalog"
import { calibration } from "@/lib/program"
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react"
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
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
import { weekStats, planFinished } from "@/lib/week"
import { totals } from "@/lib/training"
import { defaultTiles, readTiles, saveLocal, tileNames, type Tile, type Template } from "@/lib/storage"
import { Glyphs, PlanDetails, PlanFacts, fromPlan } from "./Workouts"
import { ExRow, Details, Modal } from "./Shared"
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
  openMetric: (metric: "time" | "volume" | "week", date: string) => void
  selectedDay: string
  selectDay: (d: string) => void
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
  selectedDay: date,
  selectDay: select,
}: Props & { children?: React.ReactNode }) {
  const [calendar, showCalendar] = useState(false),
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
  const done =
    data.history.find((w) => planFinished(w, date)) ?? data.history.find((w) => w.date === date)
  const current = date === today
  const [movement, show] = useState("")
  const firstPlan =
    current && data.settings?.needsCalibration && profile && !draft
      ? calibration(profile, today, data)
      : undefined
  const calibrating = !!firstPlan?.ids.length
  const nextPlan = plans.find(
    (x) =>
      x.date > date &&
      x.ids.length &&
      !isPaused(data.settings, x.date) &&
      !data.history.some((w) => planFinished(w, x.date)),
  )
  const upcoming = calibrating
    ? firstPlan
    : planned && (!done || !planFinished(done, date))
      ? planned
      : nextPlan
  const inProgress = draft?.items[draft.current ?? 0]
  const stats = weekStats(data, date, today, plans, configured)
  const { days, sessions, sums, work } = stats
  const minutes = Math.round(sums.ms / 60000)
  const latest = data.history[0]
  const chain = configured ? streak(data, today) : 0
  function tile(key: Tile) {
    switch (key) {
      case "rings":
        return (
          <span className="weekBrief">
            <small>
              {dateLabel(days[0])} — {dateLabel(days[6])}
            </small>
            <strong>
              {stats.planned
                ? "По плану · " + stats.completed + "/" + stats.planned
                : "Без плановых занятий"}
            </strong>
            <progress value={stats.completed} max={stats.planned || 1} />
            <small>
              Всего занятий · {sessions.length}　Рабочих подходов · {work}
            </small>
          </span>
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
                    dateLabel(d, true) + (completed ? ", есть запись" : "") + (plan ? ", по плану" : "")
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
          {calibrating ? null : current && draft ? (
            <article className="trainingCard">
              <small className="eyebrow">Незавершённая тренировка</small>
              <strong>{inProgress ? exercise(inProgress.id).name : draft.title}</strong>
              <small>
                {draft.pausedAt ? "Занятие на паузе" : "Идёт тренировка"} · {totals([draft]).sets} подх.
              </small>
              <button className="primary" onClick={() => go("active")}>
                Продолжить тренировку
              </button>
            </article>
          ) : done && (!planned || planFinished(done, date) || !current) ? (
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
                <small className="eyebrow">
                  {current ? "Сегодня" : dateLabel(date, true)} ·{" "}
                  {Array.from(new Set(planned.ids.map((id) => muscles[exercise(id).main])))
                    .slice(0, 3)
                    .join(" · ")}
                </small>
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
              {nextPlan && (
                <button className="planName" onClick={() => showDetails(nextPlan)}>
                  <b>
                    {dateLabel(nextPlan.date, true)} · {nextPlan.title}
                  </b>
                  <PlanFacts plan={nextPlan} />
                </button>
              )}
              <button className="primary" onClick={() => go("plan")}>
                Открыть план
              </button>
              {current && (
                <button className="link" onClick={() => start()}>
                  Свободная тренировка сегодня
                </button>
              )}
            </article>
          ) : null}
          {current && children}
          {upcoming && profile && !draft && (
            <div className="nextMoves">
              <div className="between">
                <b>
                  {calibrating
                    ? "На калибровке"
                    : upcoming === planned
                      ? "В тренировке"
                      : "Далее по плану"}
                </b>
                <button className="link" onClick={() => showDetails(upcoming)}>
                  Все · {upcoming.ids.length}
                </button>
              </div>
              {upcoming.ids.slice(0, 3).map((id) => (
                <ExRow key={id} id={id} click={() => show(id)} />
              ))}
            </div>
          )}
          {movement && (
            <Details data={data} id={movement} close={() => show("")} planTitle={upcoming?.title} />
          )}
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
                      if (key === "time" || key === "volume" || key === "rings" || key === "sets")
                        openMetric(key === "time" || key === "volume" ? key : "week", date)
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
