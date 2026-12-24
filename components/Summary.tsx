import { exercise, muscles } from "@/lib/catalog"
import { useRef, useState, type PointerEvent } from "react"
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  GripVertical,
  Minus,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Utensils,
} from "lucide-react"
import { add, clock, dateLabel, local, monday, weekDays, type Plan } from "@/lib/model"
import { generate, isPaused, streak } from "@/lib/program"
import { weekStats, planFinished } from "@/lib/week"
import { totals } from "@/lib/training"
import { defaultTiles, readTiles, saveLocal, tileNames, type Tile, type Template } from "@/lib/storage"
import { Glyphs, PlanDetails, PlanFacts, fromPlan } from "./Workouts"
import { Details, Modal } from "./Shared"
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
          <i style={{ height: n ? Math.max(6, (100 * n) / max) + "%" : 2 }} />
          {labels[i] && <small>{labels[i]}</small>}
        </span>
      ))}
    </span>
  )
}

function WidgetOrderEditor({
  initial,
  onSave,
  close,
}: {
  initial: Tile[]
  onSave: (next: Tile[]) => void
  close: () => void
}) {
  const [order, setOrder] = useState<Tile[]>(initial)
  const [dragging, setDragging] = useState<Tile | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const allKeys = Object.keys(tileNames) as Tile[]
  const hidden = allKeys.filter((k) => !order.includes(k))

  function move(key: Tile, to: number) {
    if (to < 0 || to >= order.length) return
    const next = order.filter((k) => k !== key)
    next.splice(to, 0, key)
    setOrder(next)
  }

  function onHandleDown(e: PointerEvent<HTMLButtonElement>, key: Tile) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(key)
  }

  function onHandleMove(e: PointerEvent<HTMLButtonElement>, key: Tile) {
    if (dragging !== key || !listRef.current) return
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-widget-row]"))
    const target = rows.find((el) => {
      const r = el.getBoundingClientRect()
      return e.clientY >= r.top && e.clientY <= r.bottom
    })?.dataset.widgetRow as Tile | undefined
    if (target && target !== key) {
      move(key, order.indexOf(target))
    }
  }

  return (
    <Modal title="Виджеты на главной" close={close}>
      <small>Выберите показатели и перетащите их за ручку в нужном порядке.</small>
      <div className="stack" ref={listRef} style={{ gap: 8 }}>
        {order.map((key, i) => (
          <div
            key={key}
            data-widget-row={key}
            className={"dragRow" + (dragging === key ? " isDragging" : "")}
          >
            <button
              type="button"
              className="dragHandle"
              aria-label={"Перетащить · " + tileNames[key]}
              onPointerDown={(e) => onHandleDown(e, key)}
              onPointerMove={(e) => onHandleMove(e, key)}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
            >
              <GripVertical size={18} />
            </button>
            <b className="grow">{tileNames[key]}</b>
            <button
              type="button"
              className="circle small"
              disabled={i === 0}
              aria-label={"Раньше · " + tileNames[key]}
              onClick={() => move(key, i - 1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              className="circle small"
              disabled={i === order.length - 1}
              aria-label={"Позже · " + tileNames[key]}
              onClick={() => move(key, i + 1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              type="button"
              className="circle small danger"
              disabled={order.length <= 1}
              aria-label={"Убрать · " + tileNames[key]}
              onClick={() => setOrder(order.filter((k) => k !== key))}
            >
              <Minus size={15} />
            </button>
          </div>
        ))}
      </div>
      {hidden.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <small>Скрытые виджеты</small>
          <div className="row wrap">
            {hidden.map((key) => (
              <button
                key={key}
                type="button"
                className="chip"
                onClick={() => setOrder([...order, key])}
              >
                <Plus size={14} />
                {tileNames[key]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="between wrap" style={{ marginTop: 4 }}>
        <button type="button" className="link" onClick={() => setOrder([...defaultTiles])}>
          <RotateCcw size={14} />
          Стандартный набор
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            onSave(order)
            close()
          }}
        >
          Готово
        </button>
      </div>
    </Modal>
  )
}

type Props = HomeProps & {
  owner: string
  units: string
  editTemplate: (t: Template) => void
  templateFor: (p: Plan) => Template | undefined
  openMetric: (metric: "time" | "volume" | "week", date: string) => void
  selectedDay: string
  selectDay: (d: string) => void
  onTilesChange?: () => void
}

export function Summary({
  owner,
  units,
  plans,
  data,
  today,
  configured,
  lockedUntilCalibration,
  go,
  start,
  report,
  children,
  editTemplate,
  templateFor,
  openMetric,
  selectedDay: date,
  selectDay: select,
  onTilesChange,
}: Props & { children?: React.ReactNode }) {
  const [calendar, showCalendar] = useState(false),
    [details, showDetails] = useState<Plan>()
  const [saved, save] = useState(() => readTiles(owner)),
    [editingWidgets, setEditingWidgets] = useState(false),
    [activeSlide, setActiveSlide] = useState(0),
    [error, warn] = useState("")
  const trackRef = useRef<HTMLDivElement>(null)
  const [movement, show] = useState("")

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
  const nextPlan = plans.find(
    (x) =>
      x.date > date &&
      x.ids.length &&
      !isPaused(data.settings, x.date) &&
      !data.history.some((w) => planFinished(w, x.date)),
  )

  const stats = weekStats(data, date, today, plans, configured)
  const { days, sessions, sums, work } = stats
  const minutes = Math.round(sums.ms / 60000)
  const latest = data.history[0]
  const chain = configured ? streak(data, today) : 0
  const tiles = saved.length ? saved : [...defaultTiles]

  function scrollToSlide(i: number) {
    const el = trackRef.current
    if (!el) return
    setActiveSlide(i)
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" })
  }

  function handleTrackScroll() {
    const el = trackRef.current
    if (!el || !el.clientWidth) return
    const idx = Math.round(el.scrollLeft / el.clientWidth)
    if (idx !== activeSlide) setActiveSlide(Math.max(0, Math.min(tiles.length - 1, idx)))
  }

  function openWidget(key: Tile) {
    if (key === "history" && latest) {
      report(latest)
      return
    }
    if (key === "time" || key === "volume" || key === "rings" || key === "sets") {
      openMetric(key === "time" || key === "volume" ? key : "week", date)
      return
    }
    go("progress")
  }

  function renderWidgetContent(key: Tile) {
    switch (key) {
      case "rings":
        return (
          <div className="wSlideBody">
            <div className="between">
              <span className="kicker">Неделя · {dateLabel(days[0])} — {dateLabel(days[6])}</span>
              <ChevronRight size={16} />
            </div>
            <div className="wSlideMetric">
              <strong>
                {stats.planned ? `${stats.completed}/${stats.planned}` : `${sessions.length}`}
              </strong>
              <span>
                {stats.planned ? "по плану" : "занятий"} · подходов {work}
              </span>
            </div>
            <progress value={stats.completed} max={stats.planned || 1} />
          </div>
        )
      case "streak":
        return (
          <div className="wSlideBody">
            <div className="between">
              <span className="kicker">Серия по плану</span>
              <ChevronRight size={16} />
            </div>
            <div className="wSlideMetric">
              <strong className="row" style={{ gap: 6 }}>
                <Flame size={24} />
                {chain}
              </strong>
              <span>занятий подряд · всего за неделю {sessions.length}</span>
            </div>
          </div>
        )
      case "volume":
      case "time": {
        const isVolume = key === "volume"
        const scale = units === "t" ? 1000 : 1
        return (
          <div className="wSlideBody wSlideChart">
            <div className="wSlideCol">
              <span className="kicker">{isVolume ? "Объём за неделю" : "Время за неделю"}</span>
              <strong className="wSlideNum">
                {isVolume
                  ? (sums.volume / scale).toLocaleString("ru-RU", {
                      maximumFractionDigits: scale === 1 ? 0 : 2,
                    })
                  : minutes}
                <em>{isVolume ? (scale === 1 ? " кг" : " т") : " мин"}</em>
              </strong>
            </div>
            <Bars
              labels={weekDays}
              values={days.map((d) => {
                const t = totals(sessions.filter((w) => w.date === d))
                return isVolume ? t.volume : t.ms
              })}
            />
          </div>
        )
      }
      case "history":
        return (
          <div className="wSlideBody">
            <div className="between">
              <span className="kicker">Последнее занятие</span>
              <ChevronRight size={16} />
            </div>
            {latest ? (
              <div className="between" style={{ gap: 10 }}>
                <div className="grow">
                  <b style={{ display: "block", fontSize: 16 }}>{latest.title}</b>
                  <small>
                    {dateLabel(latest.date)} · {clock(totals([latest]).ms)}
                  </small>
                </div>
                <Glyphs ids={latest.items.map((x) => x.id).slice(0, 1)} />
              </div>
            ) : (
              <small>Завершите тренировку, чтобы увидеть её здесь.</small>
            )}
          </div>
        )
      case "sets":
        return (
          <div className="wSlideBody">
            <div className="between">
              <span className="kicker">Рабочие подходы</span>
              <ChevronRight size={16} />
            </div>
            <div className="wSlideMetric">
              <strong>{work}</strong>
              <span>за неделю без разминки</span>
            </div>
          </div>
        )
    }
  }

  return (
    <div className="summary compactHome">
      <div className="summaryStart">
        <div className="between greeting">
          <b>{profile ? "Привет, " + profile.name : "Привет"}</b>
          {!lockedUntilCalibration && (
            <button onClick={() => showCalendar(true)}>
              {dateLabel(date, true)} <ChevronDown />
            </button>
          )}
        </div>

        {/* Before calibration: focus strictly on calibration hero (passed via children), no empty stats/week */}
        {lockedUntilCalibration ? (
          <>
            {children}
            <div className="quickCards single">
              <button className="quickCard" onClick={() => go("library")}>
                <BookOpen size={20} />
                <span>
                  <b>Гайды упражнений</b>
                  <small>Техника и каталог 69 движений</small>
                </span>
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        ) : (
          <>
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
              <button className="link self-start" onClick={() => select(today)}>
                Вернуться к сегодня
              </button>
            )}

            {/* Main action card for the selected day (unfinished draft lives in "Тренировка", not here) */}
            {done && (!planned || planFinished(done, date) || !current) ? (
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
                    {planned.originalDate
                      ? "Перенесено · "
                      : current
                        ? "Сегодня · "
                        : dateLabel(date, true) + " · "}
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
                <button className="secondary" onClick={() => go("workouts")}>
                  Открыть раздел «Тренировка»
                </button>
              </article>
            ) : null}

            {current && children}
          </>
        )}
      </div>

      {/* Compact iPhone-style swipeable widget stack + Quick access cards (only post-calibration) */}
      {!lockedUntilCalibration && (
        <div className="tileColumn">
          <section className="widgetStack" aria-label="Сводка">
            <div className="between widgetHead">
              <small className="kicker">Сводка</small>
              <button
                type="button"
                className="link widgetEditBtn"
                onClick={() => setEditingWidgets(true)}
              >
                <SlidersHorizontal size={14} />
                Изменить
              </button>
            </div>
            <div
              ref={trackRef}
              className="widgetTrack"
              onScroll={handleTrackScroll}
            >
              {tiles.map((key) => (
                <button
                  key={key}
                  type="button"
                  data-tile={key}
                  className="widgetSlide"
                  aria-label={tileNames[key]}
                  onClick={() => openWidget(key)}
                >
                  {renderWidgetContent(key)}
                </button>
              ))}
            </div>
            {tiles.length > 1 && (
              <div className="widgetDots" role="tablist" aria-label="Переключить виджет">
                {tiles.map((key, i) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={i === activeSlide}
                    aria-label={tileNames[key]}
                    className={i === activeSlide ? "on" : ""}
                    onClick={() => scrollToSlide(i)}
                  />
                ))}
              </div>
            )}
            {error && <small role="alert">{error}</small>}
          </section>

          <div className="quickCards">
            <button className="quickCard" onClick={() => go("library")}>
              <BookOpen size={20} />
              <span>
                <b>Гайды упражнений</b>
                <small>Каталог · 69 движений</small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button className="quickCard" onClick={() => go("nutrition")}>
              <Utensils size={20} />
              <span>
                <b>Питание</b>
                <small>Дневник КБЖУ</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </div>

          <button className="quickCard planShortcut" onClick={() => go("plan")}>
            <CalendarDays size={20} />
            <span>
              <b>План на месяц</b>
              <small>Расписание, замены и перенос дней</small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      )}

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
      {movement && <Details data={data} id={movement} close={() => show("")} />}
      {editingWidgets && (
        <WidgetOrderEditor
          initial={tiles}
          close={() => setEditingWidgets(false)}
          onSave={(next) => {
            try {
              saveLocal(owner, "tiles", next)
              save(next)
              onTilesChange?.()
              setActiveSlide(0)
              trackRef.current?.scrollTo({ left: 0 })
              warn("")
            } catch {
              warn("Не удалось сохранить настройки виджета.")
            }
          }}
        />
      )}
    </div>
  )
}
