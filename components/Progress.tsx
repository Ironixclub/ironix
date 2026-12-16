import { useState } from "react"
import { CalendarDays, ChevronLeft, ChevronRight, Check, LockKeyhole, Plus, Trophy } from "lucide-react"
import { exercise } from "@/lib/catalog"
import {
  add,
  clock,
  dateLabel,
  iso,
  local,
  monday,
  weekday,
  weekDays,
  type Data,
  type Measurement,
  type Workout,
  type Movement,
  type Approval,
  type Plan,
} from "@/lib/model"
import {
  weightLabel,
  correctSet,
  totals,
  validEntry,
  achievements,
  last,
  peak,
  recommend,
  records,
  total,
} from "@/lib/training"
import { isPaused } from "@/lib/program"
import { Modal } from "./Shared"
import type { HomeProps } from "./Home"
const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 })
function Numbers({ values }: { values: [string, string | number][] }) {
  return (
    <div className="numbers">
      {values.map(([label, v]) => (
        <div key={label}>
          <strong>{v}</strong>
          <small>{label}</small>
        </div>
      ))}
    </div>
  )
}
function Suggestion({
  m,
  w,
  data,
  approve,
}: {
  m: Movement
  w: Workout
  data: Data
  approve: (a: Approval) => void
}) {
  const [step, set] = useState("")
  const tip = recommend(
    data.settings?.blocked?.includes(m.id) ? { ...m, pain: true } : m,
    data.settings!.profile,
  )
  const accepted = data.approvals.find((a) => a.workout === w.id && a.exercise === m.id)
  const kg = tip.kg,
    delta = Number(step.replace(",", ".")),
    next = Number(((kg ?? 0) + delta).toFixed(3))
  return (
    <div className="suggestion stack">
      <b>{exercise(m.id).name}</b>
      <small>
        {m.sets
          .filter((s) => s.done)
          .map((s) => s.kg + " кг × " + s.reps)
          .join(" / ")}
      </small>
      {m.perDumbbell && <small>Вес одной гантели</small>}
      {(!w.calibration || m.pain) && <p>{tip.reason}</p>}
      {kg !== undefined &&
        last(data.history, m.id)?.id === w.id &&
        (accepted ? (
          <span className="row">
            <Check />
            Принято · {accepted.kg} кг
          </span>
        ) : (
          <>
            <label>
              Минимальный шаг оборудования, кг
              <input
                inputMode="decimal"
                value={step}
                placeholder={"До " + fmt(kg * 0.05)}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              disabled={!(delta > 0 && delta <= kg * 0.05 && next > kg && next <= 1500)}
              onClick={() => approve({ workout: w.id, exercise: m.id, kg: next })}
            >
              Подтвердить {Number.isFinite(next) ? fmt(next) : ""} кг
            </button>
          </>
        ))}
    </div>
  )
}
export function Report({
  data,
  w,
  plans,
  today,
  approve,
  correct,
  openPlan,
  back,
}: {
  data: Data
  w: Workout
  plans: Plan[]
  today: string
  approve: (a: Approval) => void
  correct: (w: Workout) => void
  openPlan: () => void
  back: () => void
}) {
  const [editing, edit] = useState(false)
  const t = total(w),
    best = records(w, data.history),
    prev = data.history.find(
      (x) =>
        x.started < w.started &&
        x.title === w.title &&
        x.items
          .map((m) => m.id)
          .sort()
          .join() ===
          w.items
            .map((m) => m.id)
            .sort()
            .join(),
    )
  const diff = prev ? t.volume - total(prev).volume : 0,
    next = plans.find(
      (s) =>
        s.date > w.date &&
        s.date >= today &&
        s.ids.length &&
        !isPaused(data.settings, s.date) &&
        !data.history.some((x) => x.planned === s.date),
    )
  return (
    <div className="stack narrow">
      <button className="link self-start" onClick={back}>
        <ChevronLeft />
        Назад
      </button>
      <section className="panel content stack">
        <span className="kicker">
          <Check />
          Сохранено · {dateLabel(w.date)}
        </span>
        <h1>{w.title}</h1>
        <Numbers
          values={[
            ["Длительность", clock(t.ms)],
            ["Объём", fmt(t.volume) + " кг"],
            ["Упражнения", t.exercises],
            ["Подходы", t.sets],
            ["Повторения", t.reps],
          ]}
        />
        {w.calibration && (
          <button className="primary" onClick={openPlan}>
            Открыть личный план
          </button>
        )}
        {prev && (
          <p>
            Объём к аналогичной тренировке {dateLabel(prev.date)} · {diff > 0 ? "+" : ""}
            {fmt(diff)} кг
          </p>
        )}
        {best.map((m) => (
          <b className="row" key={m.id}>
            <Trophy />
            {exercise(m.id).name} · рекорд {peak(w, m.id)} кг
          </b>
        ))}
        {next && (
          <p>
            Далее · {dateLabel(next.date)} — {next.title}
          </p>
        )}
      </section>
      {w.calibration && (
        <section className="stack panel content">
          <h2>Как составлен ваш план</h2>
          <p>
            Вес и повторения из отмеченных подходов станут стартовыми для тех же упражнений. При боли
            вес не переносится. Для новых упражнений вес укажите сами.
          </p>
          <p>
            Цель, опыт, расписание, тип тренировки и оборудование определяют выбор и порядок упражнений.
            Исключённые группы пропускаем.
          </p>
        </section>
      )}
      <section className="panel content">
        <div className="between wrap">
          <h2>Подходы и нагрузка</h2>
          <button className="chip" onClick={() => edit(true)}>
            Исправить подходы
          </button>
        </div>
        {w.items.map((m) => (
          <Suggestion key={m.id} {...{ data, w, m, approve }} />
        ))}
      </section>
      {editing && <Correction w={w} close={() => edit(false)} correct={correct} />}
      {!w.calibration && (
        <button className="primary" onClick={back}>
          Готово
        </button>
      )}
    </div>
  )
}
function Correction({
  w,
  close,
  correct,
}: {
  w: Workout
  close: () => void
  correct: (w: Workout) => void
}) {
  const [source] = useState(w)
  const [copy, set] = useState(w)
  const conflict = JSON.stringify(source) !== JSON.stringify(w)
  const invalid = copy.items.some((m) =>
    m.sets.some(
      (s, i) => s.done && !validEntry(m, s) && s !== source.items.find((x) => x.id === m.id)?.sets[i],
    ),
  )
  return (
    <Modal title="Исправить подходы" close={close}>
      <small>
        Вес и повторы изменят объём и рекорды. Для изменённых упражнений сбросятся подтверждения техники
        и прибавки.
      </small>
      {copy.items.map((m) => (
        <div key={m.id}>
          <b>{exercise(m.id).name}</b>
          {m.sets.map(
            (s, i) =>
              s.done && (
                <div className="correction" key={i}>
                  <span>{i + 1}</span>
                  {(["kg", "reps"] as const).map((k) => (
                    <label key={k}>
                      {k === "kg" ? weightLabel(m) : "Повторения"}
                      <input
                        inputMode={k === "kg" ? "decimal" : "numeric"}
                        value={s[k]}
                        maxLength={k === "kg" ? 8 : 3}
                        onChange={(e) =>
                          set({
                            ...copy,
                            items: copy.items.map((x) =>
                              x !== m
                                ? x
                                : {
                                    ...x,
                                    sets: x.sets.map((a) =>
                                      a === s ? { ...s, [k]: e.target.value } : a,
                                    ),
                                  },
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ),
          )}
        </div>
      ))}
      {invalid && (
        <p role="alert">
          Укажите вес до 1500 кг и от 1 до 999 повторений. Ноль допустим для своего веса.
        </p>
      )}
      {conflict && <p role="alert">Запись изменилась на другом устройстве. Откройте её снова.</p>}
      <button
        className="primary"
        disabled={invalid || conflict}
        onClick={() => {
          let result = w
          for (const m of copy.items)
            m.sets.forEach((s, i) => {
              if (s.done) result = correctSet(result, m.id, i, s.kg, s.reps)
            })
          if (result !== w) correct(result)
          close()
        }}
      >
        Сохранить изменения
      </button>
    </Modal>
  )
}
function Chart({ points, unit }: { points: { date: string; v: number }[]; unit: string }) {
  const [selected, set] = useState<number>()
  if (!points.length) return <p>Пока нет записей. График появится после первого сохранения.</p>
  const min = Math.min(...points.map((p) => p.v)),
    max = Math.max(...points.map((p) => p.v)),
    pos = points[selected ?? -1] ?? points.at(-1)!
  const coords = points.map(({ v }, i) => [
    points.length === 1 ? 160 : 10 + (300 * i) / (points.length - 1),
    max === min ? 55 : 98 - (86 * (v - min)) / (max - min),
  ])
  return (
    <div className="chart">
      <div className="between">
        <b>
          {fmt(pos.v)} {unit}
        </b>
        <small>{dateLabel(pos.date)}</small>
      </div>
      <svg viewBox="0 0 320 112" role="group" aria-label="Динамика показателя">
        {[12, 55, 98].map((y) => (
          <path key={y} d={"M10 " + y + "h300"} stroke="#444" strokeDasharray="3 4" />
        ))}
        <polyline
          points={coords.map((pair) => pair.join(",")).join(" ")}
          stroke="#cdbca6"
          strokeWidth="2"
          fill="none"
        />
        {coords.map(([cx, cy], i) => (
          <g
            key={i}
            role="button"
            aria-label={dateLabel(points[i].date) + " · " + points[i].v + " " + unit}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                set(i)
              }
            }}
            onClick={() => set(i)}
          >
            <circle cx={cx} cy={cy} r={points[i] === pos ? 5 : 3} fill="#efdfca" />
            <circle cx={cx} cy={cy} r={11} fill="transparent">
              <title>
                {dateLabel(points[i].date)} · {points[i].v} {unit}
              </title>
            </circle>
          </g>
        ))}
      </svg>
      <div className="between">
        <small>{dateLabel(points[0].date)}</small>
        <small>{dateLabel(points.at(-1)!.date)}</small>
      </div>
    </div>
  )
}
const fields = { weight: "Вес", chest: "Грудь", waist: "Талия", hip: "Бёдра", arm: "Плечо" }
type Field = keyof typeof fields
const keys = Object.keys(fields) as Field[]
export function Progress({
  data,
  today,
  report,
  measure,
}: Pick<HomeProps, "data" | "today" | "report"> & { measure: (m: Measurement) => void }) {
  const { history, measurements } = data
  const [period, range] = useState(0)
  const [search, find] = useState("")
  const recent = history.filter((w) => w.date <= today && (!period || w.date >= add(today, 1 - period)))
  const aggregate = totals(recent)
  const matches = recent.filter((w) =>
    [w.title, dateLabel(w.date), ...w.items.map((m) => exercise(m.id).name)]
      .join(" ")
      .toLowerCase()
      .replaceAll("ё", "е")
      .includes(search.trim().toLowerCase().replaceAll("ё", "е")),
  )
  const [month, setMonth] = useState(today.slice(0, 7) + "-01"),
    [field, pick] = useState<Field>("weight"),
    [show, open] = useState(false),
    [mode, choose] = useState("")
  const d = local(month),
    shift = (n: number) => iso(new Date(d.getFullYear(), d.getMonth() + n, 1)),
    days = local(add(shift(1), -1)).getDate()
  const [isEmpty, setEmpty] = useState(false)
  const week = history.filter((w) => w.date >= monday(today) && w.date <= today),
    monthly = history.filter((w) => w.date >= month && w.date < shift(1))
  const ids = [...new Set(history.flatMap((w) => w.items.map((m) => m.id)))],
    pr = [...new Set(achievements(history).map((x) => x.m.id))]
  const points = recent
    .filter((w) => !mode || w.items.some((m) => m.id === mode && m.sets.some((s) => s.done)))
    .map((w) => ({ date: w.date, v: mode ? peak(w, mode) : total(w).volume }))
    .reverse()
  return (
    <div className="stack">
      <div className="between wrap">
        <h1>Прогресс</h1>
        <div className="switcher periods">
          {[7, 30, 0].map((n) => (
            <button key={n} aria-pressed={n === period} onClick={() => range(n)}>
              {n ? n + " дней" : "Всё время"}
            </button>
          ))}
        </div>
      </div>
      <div className="summaryStats panel">
        <Numbers
          values={[
            ["Тренировки", recent.length],
            ["Объём", fmt(aggregate.volume) + " кг"],
            ["Подходы", aggregate.sets],
            ["Повторения", fmt(aggregate.reps)],
          ]}
        />
      </div>
      <div className="twocol">
        <section className="panel content stack">
          <div className="between">
            <button
              className="circle"
              aria-label="Предыдущий месяц"
              onClick={() => setMonth(shift(-1))}
            >
              <ChevronLeft />
            </button>
            <h2 className="capitalize">
              {d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" })}
            </h2>
            <button
              className="circle"
              aria-label="Следующий месяц"
              disabled={shift(1) > today}
              onClick={() => setMonth(shift(1))}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="month">
            {weekDays.map((v) => (
              <small key={v}>{v}</small>
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = add(month, i),
                w = history.find((x) => x.date === day)
              return (
                <button
                  key={i}
                  disabled={!w}
                  className={w ? "on" : day === today ? "current" : ""}
                  style={{ gridColumnStart: i === 0 ? weekday(month) + 1 : undefined }}
                  onClick={() => w && report(w)}
                >
                  {i + 1}
                </button>
              )
            })}
          </div>
          <Numbers
            values={[
              ["За эту неделю", week.length],
              ["За месяц", monthly.length],
            ]}
          />
        </section>
        <section className="panel content stack">
          <h2>Динамика нагрузки</h2>
          <select aria-label="Показатель" value={mode} onChange={(e) => choose(e.target.value)}>
            <option value="">Объём тренировки</option>
            {ids.map((id) => (
              <option key={id} value={id}>
                {exercise(id).name} · макс. вес
              </option>
            ))}
          </select>
          <Chart points={points} key={mode + period} unit="кг" />
          <small>
            Объём — записанный вес × повторения. Для пары гантелей учитываем вес одной без удвоения.
            Старые записи не пересчитываем.
          </small>
        </section>
        <section className="panel content">
          <h2>История</h2>
          <input
            className="historyQuery"
            aria-label="Поиск по истории"
            type="search"
            placeholder="Упражнение, дата или тренировка"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          {matches.length ? (
            matches.map((w) => (
              <button key={w.id} className="item" onClick={() => report(w)}>
                <CalendarDays />
                <span className="grow">
                  <b>{w.title}</b>
                  <small>
                    {dateLabel(w.date)} {w.date.slice(0, 4)} · {clock(total(w).ms)} ·{" "}
                    {fmt(total(w).volume)} кг
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))
          ) : (
            <p className="mt-4">
              {history.length
                ? "Нет записей за этот период с такими условиями."
                : "Завершите первую тренировку, чтобы увидеть результаты."}
            </p>
          )}
          <h2 className="mt-6">Личные рекорды</h2>
          <small>За всё время</small>
          {pr.length ? (
            pr.map((id) => (
              <div className="item" key={id}>
                <Trophy />
                {exercise(id).name} · {Math.max(...history.map((w) => peak(w, id)))} кг
              </div>
            ))
          ) : (
            <p className="mt-4">
              Здесь появятся новые максимумы веса после улучшения предыдущего результата.
            </p>
          )}
        </section>
        <section className="panel content stack">
          <div className="between">
            <h2>Замеры</h2>
            <button className="chip" onClick={() => open(true)}>
              <Plus />
              Записать
            </button>
          </div>
          <select aria-label="Тип замера" value={field} onChange={(e) => pick(e.target.value as Field)}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {fields[k]}
              </option>
            ))}
          </select>
          <Chart
            key={field}
            points={measurements
              .filter((m) => m[field] !== undefined)
              .map((m) => ({ date: m.date, v: m[field]! }))
              .reverse()}
            unit={field === "weight" ? "кг" : "см"}
          />
          <small className="row">
            <LockKeyhole />
            Видны только вам
          </small>
        </section>
      </div>
      {show && (
        <Modal title="Замеры за сегодня" close={() => open(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget),
                m: Measurement = { date: today }
              for (const k of keys) if (f.get(k)) m[k] = Number(f.get(k))
              if (keys.some((k) => m[k])) {
                measure(m)
                open(false)
              } else {
                e.currentTarget.querySelector("input")?.focus()
                setEmpty(true)
              }
            }}
          >
            {keys.map((k) => (
              <label key={k}>
                {fields[k]}, {k === "weight" ? "кг" : "см"}
                <input
                  name={k}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={k === "weight" ? 20 : 1}
                  max={k === "weight" ? 400 : 500}
                  defaultValue={measurements.find((m) => m.date === today)?.[k]}
                />
              </label>
            ))}
            {isEmpty && <p role="alert">Введите хотя бы один замер.</p>}
            <button className="primary">Сохранить замеры</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
