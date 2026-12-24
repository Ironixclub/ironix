import { weekStats } from "@/lib/week"
import { useEffect, useState } from "react"
import { CalendarDays, Check, ChevronLeft, ChevronRight, LockKeyhole, Plus, Trophy } from "lucide-react"
import { exercise, muscles } from "@/lib/catalog"
import {
  add,
  clock,
  dateLabel,
  iso,
  local,
  monday,
  parseMeasurement,
  weekday,
  weekDays,
  type Approval,
  type Data,
  type Measurement,
  type Movement,
  type Plan,
  type Workout,
} from "@/lib/model"
import {
  approvalRecordKey,
  comparison,
  correctSet,
  effectiveLoadMode,
  last,
  loadModeLabels,
  movementKey,
  nextWorkoutAction,
  peak,
  recommend,
  records,
  resolveStationLabel,
  sessionItems,
  total,
  totals,
  validEntry,
  weightLabel,
  working,
} from "@/lib/training"
import { STREAK_RULES, isPaused, repeatPlan } from "@/lib/program"
import { calibrationComparison, measurementDynamics, muscleGroupStats } from "@/lib/stats"
import { Illustration, Modal, VolumeInfo } from "./Shared"
import { MonthlyCycleSection } from "./CoachPanel"
import type { HomeProps } from "./Home"

const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 })

function Numbers({ values }: { values: [string, string | number][] }) {
  return (
    <div className="numbers">
      {values.map(([label, v]) => (
        <div key={label}>
          <strong>{v}</strong>
          <small>
            {label}
            {label === "Объём" && <VolumeInfo />}
          </small>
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
  const [keep, decline] = useState(false)
  const [step, set] = useState(m.kgStep ? String(m.kgStep) : "")
  const mode = effectiveLoadMode(m)
  const stLabel = resolveStationLabel(data, m)
  const tip = data.settings
    ? recommend(data.settings.blocked?.includes(m.id) ? { ...m, pain: true } : m, data.settings.profile)
    : { reason: "Составьте программу, чтобы получать рекомендации по прибавке." }
  const targetApprovalKey = approvalRecordKey({
    exercise: m.id,
    stationId: m.stationId,
    loadMode: mode === "unknown" ? undefined : mode,
  })
  const accepted = data.approvals.find(
    (a) => a.workout === w.id && approvalRecordKey(a) === targetApprovalKey,
  )
  const review = w.repeat ? comparison(data, w, m) : undefined
  const kg = w.calibration || w.light ? undefined : tip.kg,
    delta = Number(step.replace(",", ".")),
    next = Number(((kg ?? 0) + delta).toFixed(3))
  const isLatest =
    last(data.history, m.id, m.stationId || "general", mode === "unknown" ? undefined : mode)?.id ===
    w.id

  return (
    <div className="suggestion stack">
      <div className="row">
        <Illustration id={m.id} />
        <div className="grow">
          <b>{exercise(m.id).name}</b>
          <small>
            {stLabel ? stLabel : "Общая станция"}
            {mode !== "unknown" ? " · " + loadModeLabels[mode] : ""}
          </small>
        </div>
      </div>
      <small>
        {m.sets
          .filter((s) => s.done)
          .map((s) => (s.warmup ? "Разминка · " : "") + s.kg + " кг × " + s.reps)
          .join(" / ")}
      </small>
      {m.plan && (
        <details className="technique">
          <summary>План и результат</summary>
          {m.plan.map((goal, i) => {
            const fact = m.sets.find((s) => s.slot === i && working(s))
            return (
              <div key={i} className="between">
                <small>
                  {i + 1} ·{" "}
                  {goal.kg === undefined ? goal.reps + " повт." : fmt(goal.kg) + " кг × " + goal.reps}
                </small>
                <b>{fact ? fact.kg + " кг × " + fact.reps : "—"}</b>
              </div>
            )
          })}
        </details>
      )}
      {w.repeat &&
        !m.pain &&
        (review ? (
          <div className="stack">
            <small>
              До повторного замера · {dateLabel(review.before.date)} ·{" "}
              {review.previous.map((s) => s.kg + " кг × " + s.reps).join(" / ")}
            </small>
            {review.eligible && isLatest ? (
              accepted?.reference === review.before.id ? (
                <p>Рабочий вес обновлён.</p>
              ) : (
                <button
                  className="secondary"
                  onClick={() =>
                    approve({
                      exercise: m.id,
                      workout: w.id,
                      kg: review.kg,
                      reference: review.before.id,
                      ...(m.stationId ? { stationId: m.stationId } : {}),
                      ...(mode !== "unknown" ? { loadMode: mode } : {}),
                    })
                  }
                >
                  Применить {fmt(review.kg)} кг
                </button>
              )
            ) : (
              <small>
                Вес не обновлён. Нужны стабильная техника, достаточный запас и одинаковый вес без
                повышения относительно прошлой записи.
              </small>
            )}
          </div>
        ) : (
          <small>Недостаточно совместимых рабочих данных для сравнения.</small>
        ))}
      {(!w.calibration || m.pain) && <p>{tip.reason}</p>}
      {keep && (
        <small>Оставляем прежний вес ({kg !== undefined ? fmt(kg) + " кг" : "без изменений"}).</small>
      )}
      {!keep &&
        kg !== undefined &&
        isLatest &&
        (accepted ? (
          <span className="row">
            <Check size={16} />
            Принято · {fmt(accepted.kg)} кг
          </span>
        ) : (
          <>
            <p>
              Вы уверенно выполнили все рабочие подходы
              {stLabel ? ` на «${stLabel}»` : ""}. Попробовать следующий шаг?
            </p>
            <label>
              Минимальный шаг оборудования, кг
              <input
                readOnly={!!m.kgStep}
                inputMode="decimal"
                value={step}
                placeholder={"До " + fmt(kg * 0.05)}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              disabled={
                !(
                  /^\d{1,3}([.,]\d{1,3})?$/.test(step) &&
                  delta > 0 &&
                  (!m.kgStep || delta === m.kgStep) &&
                  delta <= kg * 0.05 &&
                  next > kg &&
                  next <= 1500
                )
              }
              onClick={() =>
                approve({
                  workout: w.id,
                  exercise: m.id,
                  kg: next,
                  ...(m.stationId ? { stationId: m.stationId } : {}),
                  ...(mode !== "unknown" ? { loadMode: mode } : {}),
                })
              }
            >
              Подтвердить прибавку {delta > 0 && Number.isFinite(next) ? "· " + fmt(next) + " кг" : ""}
            </button>
            <button className="link self-start" onClick={() => decline(true)}>
              Оставить прежний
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
  syncState = "local",
  retrySync,
}: {
  data: Data
  w: Workout
  plans: Plan[]
  today: string
  approve: (a: Approval) => void
  correct: (w: Workout) => void
  openPlan: () => void
  back: () => void
  syncState?: "local" | "syncing" | "synced" | "pending" | "error"
  retrySync?: () => void
}) {
  const [editing, edit] = useState(false)
  const t = total(w),
    best = records(w, data.history),
    signature = (x: Workout) =>
      x.items
        .map((m) => movementKey(m))
        .sort()
        .join("|"),
    prev = data.history.find((x) => x.started < w.started && signature(x) === signature(w))
  const diff = prev ? t.volume - total(prev).volume : 0,
    next = plans.find(
      (s) =>
        s.date > w.date &&
        s.date >= today &&
        s.ids.length &&
        !isPaused(data.settings, s.date) &&
        !data.history.some((x) => x.planned === s.date),
    )
  const action = nextWorkoutAction(w, data, next)
  const starts = w.calibration && next ? sessionItems(data, next.date, next, false) : []

  return (
    <div className="stack narrow report">
      <section className="panel content stack">
        <div className="between wrap">
          <span className="kicker">
            <Check size={14} />
            {syncState === "error"
              ? "Ошибка синхронизации · "
              : syncState === "pending" || syncState === "syncing"
                ? "На устройстве · ожидает облака · "
                : syncState === "synced"
                  ? "Сохранено в аккаунте · "
                  : "Сохранено · "}
            {dateLabel(w.date)}
          </span>
          {syncState === "error" && retrySync && (
            <button type="button" className="link" onClick={retrySync}>
              Повторить
            </button>
          )}
        </div>
        <h1>{w.title}</h1>
        <Numbers
          values={[
            ["Время", clock(t.ms)],
            ["Объём", fmt(t.volume) + " кг"],
            ["Подходы", t.sets],
            ["Повторы", t.reps],
          ]}
        />
        {prev ? (
          <small>
            Сравнение с совместимым занятием {dateLabel(prev.date)}: {diff > 0 ? "+" : ""}
            {fmt(diff)} кг объёма.
          </small>
        ) : (
          <small>
            Первое совместимое занятие с таким составом и станциями — база для сравнения создана.
          </small>
        )}
        {best.map((m, idx) => (
          <div className="noticeBox" key={m.id + "-" + idx}>
            <b className="row" style={{ gap: 6 }}>
              <Trophy size={16} />
              Новый максимум · {exercise(m.id).name}
              {m.stationLabel ? " (" + resolveStationLabel(data, m) + ")" : ""} ·{" "}
              {fmt(Math.max(0, ...m.sets.filter(working).map((s) => Number(s.kg.replace(",", ".")))))}{" "}
              кг
            </b>
          </div>
        ))}
        <div className={action.kind === "pain" ? "alertBox" : "noticeBox"}>
          <span className="kicker">Один шаг на следующий раз</span>
          <b>{action.title}</b>
          <small>{action.detail}</small>
        </div>
        {w.calibration && next && (
          <div className="stack">
            <b>
              Ближайший план · {dateLabel(next.date)} · {next.title}
            </b>
            <small>
              Рабочие подходы из журнала задают стартовые веса. Цель, опыт, расписание и оборудование
              определяют состав плана. Другие станции учитываются отдельно.
            </small>
            {starts.map((item, i) => {
              const kg = item.plan?.[0]?.kg
              return (
                <div key={i}>
                  <b>{exercise(item.id).name}</b>
                  <small>
                    {kg === undefined
                      ? "Пока нет сопоставимого веса · замер на занятии"
                      : kg === 0 && effectiveLoadMode(item) === "bodyweight_extra"
                        ? "Свой вес"
                        : weightLabel(item) + " · " + fmt(kg)}
                  </small>
                </div>
              )
            })}
          </div>
        )}
        {w.calibration && (
          <button className="primary" onClick={openPlan}>
            Открыть личный план
          </button>
        )}
      </section>

      <section className="panel content">
        <div className="between wrap">
          <h2>Подходы и нагрузка</h2>
          <button className="outline" onClick={() => edit(true)}>
            Исправить подходы
          </button>
        </div>
        {w.items.map((m, idx) => (
          <Suggestion key={m.id + "-" + (m.stationId ?? idx)} {...{ data, w, m, approve }} />
        ))}
      </section>

      {editing && <Correction w={w} data={data} close={() => edit(false)} correct={correct} />}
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
  data,
  close,
  correct,
}: {
  w: Workout
  data: Data
  close: () => void
  correct: (w: Workout) => void
}) {
  const [source] = useState(w)
  const [copy, set] = useState(w)
  const conflict = JSON.stringify(source) !== JSON.stringify(w)
  const invalid = copy.items.some((m, mIdx) =>
    m.sets.some((s, i) => s.done && !validEntry(m, s) && s !== source.items[mIdx]?.sets[i]),
  )
  return (
    <Modal title="Исправить подходы" close={close}>
      <small>
        Вес и повторы изменят объём и рекорды. Для изменённых упражнений сбросятся подтверждения техники
        и прибавки на этой станции.
      </small>
      {copy.items.map((m, mIdx) => (
        <div key={m.id + "-" + (m.stationId ?? mIdx)} className="stack" style={{ gap: 6 }}>
          <b>
            {exercise(m.id).name}
            {m.stationLabel ? " · " + resolveStationLabel(data, m) : ""}
          </b>
          {m.sets.map(
            (s, i) =>
              s.done && (
                <div className="correction" key={i}>
                  <span style={{ fontSize: 12, color: "var(--color-mid-gray)", paddingBottom: 10 }}>
                    {s.warmup ? "Р·" : ""}
                    {m.sets.slice(0, i + 1).filter((row) => !!row.warmup === !!s.warmup).length}
                  </span>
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
                            items: copy.items.map((x, xi) =>
                              xi !== mIdx
                                ? x
                                : {
                                    ...x,
                                    sets: x.sets.map((a, ai) =>
                                      ai === i ? { ...s, [k]: e.target.value } : a,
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
          copy.items.forEach((m, mIdx) =>
            m.sets.forEach((s, i) => {
              if (s.done) result = correctSet(result, mIdx, i, s.kg, s.reps)
            }),
          )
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
  if (!points.length) return <small>Нет записей за выбранный период.</small>
  const min = Math.min(...points.map((p) => p.v)),
    max = Math.max(...points.map((p) => p.v)),
    pos = points[selected ?? -1] ?? points.at(-1)!
  const firstDate = Date.parse(points[0].date)
  const days = Date.parse(points.at(-1)!.date) - firstDate
  const coords = points.map(({ v }, i) => [
    points.length === 1
      ? 160
      : 12 + 296 * (days ? (Date.parse(points[i].date) - firstDate) / days : i / (points.length - 1)),
    max === min ? 55 : 96 - (82 * (v - min)) / (max - min),
  ])
  return (
    <div className="chart stack" style={{ gap: 6 }}>
      <div className="between">
        <b>
          {fmt(pos.v)} <span>{unit}</span>
        </b>
        <small>{dateLabel(pos.date)}</small>
      </div>
      <div className="between">
        <small>{min === max ? unit : fmt(min) + "–" + fmt(max) + " " + unit}</small>
        <small>Дата занятия</small>
      </div>
      <svg viewBox="0 0 320 112" role="group" aria-label="Динамика показателя">
        {[14, 55, 96].map((y) => (
          <path key={y} d={"M12 " + y + "h296"} stroke="var(--edge)" strokeDasharray="3 4" />
        ))}
        <polyline
          strokeLinejoin="round"
          points={coords.map((pair) => pair.join(",")).join(" ")}
          stroke="#ffffff"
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
            {points[i] === pos && (
              <>
                <path
                  d={"M" + cx + " 6V105"}
                  stroke="var(--muted)"
                  opacity=".6"
                  strokeDasharray="3 4"
                />
                <circle cx={cx} cy={cy} r="11" fill="#ffffff" opacity=".16" />
              </>
            )}
            <circle
              cx={cx}
              cy={cy}
              r={points[i] === pos ? 5 : 3.5}
              fill={points[i] === pos ? "#ffffff" : "var(--ix-panel)"}
              stroke="#ffffff"
              strokeWidth="2"
            />
            <circle cx={cx} cy={cy} r={20} fill="transparent">
              <title>
                {dateLabel(points[i].date)} · {points[i].v} {unit}
              </title>
            </circle>
          </g>
        ))}
      </svg>
      {points.length > 1 ? (
        <div className="between">
          <small>{dateLabel(points[0].date)}</small>
          <small>{dateLabel(points.at(-1)!.date)}</small>
        </div>
      ) : (
        <small className="text-center">Одна запись за период</small>
      )}
    </div>
  )
}

const fields = {
  weight: "Вес",
  chest: "Грудь",
  waist: "Талия",
  hip: "Бёдра",
  arm: "Плечо",
  bodyFat: "Процент жира",
}
type Field = keyof typeof fields
const keys = Object.keys(fields) as Field[]
const unit = (k: Field) => (k === "weight" ? "кг" : k === "bodyFat" ? "%" : "см")

export type ProgressFilters = {
  period: number
  prPeriod: number
  field: Field
  month: string
  search: string
  mode: string
}
export function Progress({
  initial,
  remember,
  weekDate,
  plans,
  metric,
  data,
  today,
  configured,
  go,
  start,
  report,
  measure,
  openCoachModal,
  coachBusy,
  coachFeedback,
  hasCloudAuth,
}: Pick<
  HomeProps,
  | "data"
  | "today"
  | "configured"
  | "go"
  | "start"
  | "report"
  | "openCoachModal"
  | "coachBusy"
  | "coachFeedback"
  | "hasCloudAuth"
> & {
  initial?: ProgressFilters
  remember: (filters: ProgressFilters) => void
  metric?: "time" | "volume" | "week"
  weekDate?: string
  plans: Plan[]
  measure: (m: Measurement) => void
}) {
  const { history, measurements } = data
  const [period, range] = useState(initial?.period ?? (weekDate ? -1 : 30))
  const [prPeriod, setPrPeriod] = useState(initial?.prPeriod ?? 0)
  const [search, find] = useState(initial?.search ?? "")
  const [drillKey, setDrillKey] = useState("")
  const [month, setMonth] = useState(initial?.month ?? today.slice(0, 7) + "-01"),
    [field, pick] = useState<Field>(initial?.field ?? "weight"),
    [show, open] = useState(""),
    [mode, choose] = useState(initial?.mode ?? (metric === "time" ? "time" : ""))
  const [issue, setIssue] = useState("")

  useEffect(() => {
    remember({ period, prPeriod, search, month, mode, field })
  }, [period, prPeriod, search, month, mode, field, remember])
  const editDay = (date: string) => {
    setIssue("")
    open(date)
  }

  const stats = weekStats(data, weekDate ?? today, today, plans, configured)
  const overview = (
    <section className="panel content weekDetail">
      <div className="between wrap">
        <b>За неделю</b>
        <small>
          {dateLabel(stats.days[0])} — {dateLabel(stats.days[6])}
        </small>
      </div>
      <Numbers
        values={[
          ["По плану", stats.planned ? stats.completed + "/" + stats.planned : "—"],
          ["Всего занятий", stats.sessions.length],
          ["Свободных", stats.free],
          ["Калибровок", stats.calibrations],
          ["Рабочих подходов", stats.work],
          ["Активное время", clock(stats.sums.ms)],
        ]}
      />
      {stats.target ? (
        <small>
          Рабочие подходы по плану · {stats.sets} из {stats.target}
        </small>
      ) : null}
    </section>
  )
  // Empty state: one focused action instead of a wall of zeros
  if (history.length === 0 && !measurements.length) {
    return (
      <div className="stack">
        <h1>Прогресс</h1>
        {overview}
        <section className="panel content empty" style={{ paddingBlock: 40 }}>
          <CalendarDays size={28} />
          <h2>История пока пуста</h2>
          <p>Завершите первую тренировку, чтобы увидеть здесь объём и рабочие веса.</p>
          <div className="row wrap" style={{ justifyContent: "center" }}>
            <button className="primary" onClick={() => (configured ? go("home") : go("setup"))}>
              {configured ? "К сегодняшней тренировке" : "Составить план"}
            </button>
            <button className="secondary" onClick={() => editDay(today)}>
              <Plus size={16} />
              Записать замеры
            </button>
            {!configured && (
              <button className="link" onClick={() => start()}>
                Свободная тренировка
              </button>
            )}
          </div>
        </section>

        {show && (
          <MeasureModal
            show={show}
            today={today}
            measurements={measurements}
            issue={issue}
            setIssue={setIssue}
            close={() => open("")}
            save={(row) => {
              measure(row)
              open("")
            }}
          />
        )}
      </div>
    )
  }

  const fromDate =
    period === -1
      ? stats.days[0]
      : period
        ? add(today, 1 - period)
        : (history.at(-1)?.date ?? measurements.at(-1)?.date ?? today)
  const intervalLabel = dateLabel(fromDate) + " — " + dateLabel(period === -1 ? stats.days[6] : today)

  const recent =
    period === -1
      ? stats.sessions
      : history.filter((w) => w.date <= today && (!period || w.date >= fromDate))
  const aggregate = totals(recent)
  const matches = recent.filter((w) =>
    [w.title, dateLabel(w.date), ...w.items.map((m) => exercise(m.id).name)]
      .join(" ")
      .toLowerCase()
      .replaceAll("ё", "е")
      .includes(search.trim().toLowerCase().replaceAll("ё", "е")),
  )

  // Unique (exercise, station, loadMode) options for chart & drill-down
  const seriesOptions = Array.from(
    history.reduce((map, w) => {
      for (const m of w.items) {
        if (!m.sets.some(working)) continue
        const k = movementKey(m)
        if (!map.has(k)) {
          const stLabel = resolveStationLabel(data, m)
          const lm = effectiveLoadMode(m)
          map.set(k, {
            key: k,
            id: m.id,
            stationId: m.stationId || "general",
            loadMode: lm,
            label:
              exercise(m.id).name +
              (stLabel ? " · " + stLabel : "") +
              (lm === "total" || lm === "machine_stack"
                ? ""
                : " · " + (lm === "unknown" ? "старый формат" : loadModeLabels[lm])),
          })
        }
      }
      return map
    }, new Map<string, { key: string; id: string; stationId: string; loadMode: ReturnType<typeof effectiveLoadMode>; label: string }>()),
  ).map(([, v]) => v)

  const selectedSeries = seriesOptions.find((s) => s.key === mode)
  const points = recent
    .filter(
      (w) =>
        !selectedSeries ||
        w.items.some((m) => movementKey(m) === selectedSeries.key && m.sets.some(working)),
    )
    .map((w) => ({
      date: w.date,
      v: selectedSeries
        ? peak(w, selectedSeries.id, selectedSeries.stationId, selectedSeries.loadMode)
        : mode === "time"
          ? +(total(w).ms / 60000).toFixed(1)
          : total(w).volume,
    }))
    .reverse()
    .reduce<{ date: string; v: number }[]>((list, p) => {
      const previous = list.at(-1)
      if (previous?.date === p.date)
        previous.v = selectedSeries ? Math.max(previous.v, p.v) : previous.v + p.v
      else list.push(p)
      return list
    }, [])

  const d = local(month),
    shift = (n: number) => iso(new Date(d.getFullYear(), d.getMonth() + n, 1)),
    days = local(add(shift(1), -1)).getDate()
  const week = history.filter((w) => w.date >= monday(today) && w.date <= today),
    monthly = history.filter((w) => w.date >= month && w.date < shift(1))

  // Separate personal records with its own period
  const prFrom = prPeriod ? add(today, 1 - prPeriod) : ""
  const prHistory = prPeriod ? history.filter((w) => w.date <= today && w.date >= prFrom) : history
  const prMap = new Map<string, { kg: number; label: string; w: Workout }>()
  for (const w of prHistory) {
    for (const m of w.items) {
      const lm = effectiveLoadMode(m)
      if (lm === "unknown") continue
      const kg = Math.max(0, ...m.sets.filter(working).map((s) => Number(s.kg.replace(",", "."))))
      if (kg <= 0) continue
      const k = movementKey(m)
      const prevBest = prMap.get(k)
      if (!prevBest || kg > prevBest.kg) {
        const stLabel = resolveStationLabel(data, m)
        prMap.set(k, {
          kg,
          label: exercise(m.id).name + (stLabel ? " · " + stLabel : ""),
          w,
        })
      }
    }
  }
  const prRows = Array.from(prMap.entries())

  const drillWorkouts = drillKey
    ? history.filter((w) => w.items.some((m) => movementKey(m) === drillKey && m.sets.some(working)))
    : []
  const muscleStats = muscleGroupStats(recent)
  const calCompare = calibrationComparison(history)
  const fieldDynamics = measurementDynamics(measurements, field)

  return (
    <div className="stack">
      <div className="between wrap">
        <div>
          <h1>Прогресс</h1>
          <small>{intervalLabel}</small>
        </div>
        <div className="switcher periods" role="group" aria-label="Период">
          <span
            className="selection"
            aria-hidden="true"
            style={{
              transform: "translateX(" + [weekDate ? -1 : 7, 30, 0].indexOf(period) * 100 + "%)",
            }}
          />
          {[7, 30, 0].map((n) => (
            <button
              key={n}
              aria-pressed={n === period || (period === -1 && n === 7)}
              onClick={() => range(n === 7 && weekDate ? -1 : n)}
            >
              {n === 7 && weekDate ? "Неделя" : n ? n + " дней" : "Всё время"}
            </button>
          ))}
        </div>
      </div>

      {overview}
      {configured && openCoachModal && (
        <MonthlyCycleSection
          data={data}
          today={today}
          hasCloudAuth={!!hasCloudAuth}
          busy={!!coachBusy}
          lastFeedback={coachFeedback ?? ""}
          onOpenGenerate={openCoachModal}
          onStartRepeatCalibration={(plan) => start(plan)}
          repeatPlanOption={
            data.settings?.profile ? repeatPlan(data.settings.profile, today, data) : undefined
          }
        />
      )}
      <div className="twocol insights">
        <section className="panel content stack trend" aria-label="Динамика нагрузки">
          <select aria-label="Показатель" value={mode} onChange={(e) => choose(e.target.value)}>
            <option value="">Объём за день</option>
            <option value="time">Время за день</option>
            {seriesOptions.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label} · макс. вес
              </option>
            ))}
          </select>
          <Chart points={points} key={mode + period} unit={mode === "time" ? "мин" : "кг"} />
          {selectedSeries && (
            <button className="link" onClick={() => setDrillKey(selectedSeries.key)}>
              История станции <ChevronRight />
            </button>
          )}
          {recent.length > 0 && !selectedSeries && (
            <div className="periodTotals">
              <div className="between">
                <span className="row">
                  {mode === "time"
                    ? "За период · " + clock(aggregate.ms)
                    : recent.length > 1
                      ? "За период · " + fmt(aggregate.volume) + " кг"
                      : "Объём"}
                  {mode !== "time" && <VolumeInfo />}
                </span>
                <small>
                  {aggregate.sets} подх. · {fmt(aggregate.reps)} повт.
                </small>
              </div>
              {recent.length > 1 && <small>Тренировок за период · {recent.length}</small>}
            </div>
          )}
        </section>
        <section className="stack historyList">
          <h2>История</h2>
          <input
            aria-label="Поиск по истории"
            type="search"
            placeholder="Упражнение, дата или тренировка"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          {matches.length ? (
            matches.map((w) => (
              <button key={w.id} className="item" onClick={() => report(w)}>
                <CalendarDays size={18} />
                <span className="grow">
                  <b>{w.title}</b>
                  <small>
                    {dateLabel(w.date)} {w.date.slice(0, 4)} · {clock(total(w).ms)} ·{" "}
                    {fmt(total(w).volume)} кг
                  </small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))
          ) : (
            <small>Нет записей за выбранный интервал с такими условиями.</small>
          )}
        </section>

        <section className="panel content stack calendar">
          <h2>Календарь тренировок</h2>
          <small>Все занятия за месяц, независимо от периода графика</small>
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
          <div className="between wrap">
            <h2>Личные рекорды</h2>
            <div className="switcher" style={{ minWidth: 200 }}>
              {[30, 90, 0].map((n) => (
                <button
                  key={n}
                  aria-pressed={prPeriod === n}
                  style={{ fontSize: 12, padding: "4px 6px", minHeight: 44 }}
                  onClick={() => setPrPeriod(n)}
                >
                  {n ? n + " д." : "Всё"}
                </button>
              ))}
            </div>
          </div>
          {prRows.length ? (
            prRows.map(([k, info]) => (
              <button key={k} className="item" onClick={() => setDrillKey(k)}>
                <Trophy size={18} />
                <span className="grow">
                  <b>{info.label}</b>
                  <small>{dateLabel(info.w.date)}</small>
                </span>
                <strong className="tabular">{fmt(info.kg)} кг</strong>
              </button>
            ))
          ) : (
            <small>За этот период нет рабочих записей с внешним весом.</small>
          )}
        </section>

        <section className="panel content stack">
          <div className="between">
            <h2>Замеры</h2>
            <button className="chip" onClick={() => editDay(today)}>
              <Plus size={14} />
              Записать
            </button>
          </div>
          <small>
            {data.settings?.profile.height ? "Рост " + data.settings.profile.height + " см · " : ""}
            Вес, обхваты и состав тела
          </small>
          <select aria-label="Тип замера" value={field} onChange={(e) => pick(e.target.value as Field)}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {fields[k]}
              </option>
            ))}
          </select>
          {fieldDynamics && fieldDynamics.count > 1 && (
            <small>
              Динамика: {fmt(fieldDynamics.startValue)} → {fmt(fieldDynamics.endValue)}{" "}
              {unit(field)} ({fieldDynamics.delta > 0 ? "+" : ""}
              {fmt(fieldDynamics.delta)} {unit(field)})
            </small>
          )}
          <Chart
            key={field}
            points={measurements
              .filter((m) => m[field] !== undefined)
              .map((m) => ({ date: m.date, v: m[field]! }))
              .reverse()}
            unit={unit(field)}
          />
          {measurements.length > 0 && (
            <details className="measureList">
              <summary>История замеров</summary>
              {measurements.map((row) => (
                <button
                  type="button"
                  className="between"
                  key={row.date}
                  onClick={() => editDay(row.date)}
                >
                  <span>
                    <b>
                      {dateLabel(row.date)} · {row.date.slice(0, 4)}
                    </b>
                    <small>
                      {keys
                        .filter((k) => row[k] !== undefined)
                        .map((k) => fields[k] + " " + fmt(row[k]!) + " " + unit(k))
                        .join(" · ")}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </details>
          )}
          <small className="row" style={{ gap: 6 }}>
            <LockKeyhole size={14} />
            Видны только вам
          </small>
        </section>

        <section className="panel content stack">
          <h2>По группам мышц</h2>
          <small>Реальные рабочие подходы и объём за выбранный период</small>
          {muscleStats.length ? (
            muscleStats.map((row) => (
              <div key={row.muscle} className="between">
                <span>
                  <b>{muscles[row.muscle]}</b>
                  <small style={{ display: "block" }}>
                    {row.sessions} зан. · {row.sets} подх. · {fmt(row.reps)} повт.
                  </small>
                </span>
                <strong className="tabular">{fmt(row.volume)} кг</strong>
              </div>
            ))
          ) : (
            <small>Нет рабочих подходов за выбранный период.</small>
          )}
        </section>

        {(calCompare.part1 || calCompare.part2) && (
          <section className="panel content stack">
            <h2>Сравнение калибровок</h2>
            <div className="numbers">
              <div>
                <strong>{calCompare.part1 ? fmt(calCompare.part1.volume) + " кг" : "—"}</strong>
                <small>
                  Часть 1{calCompare.part1 ? " · " + dateLabel(calCompare.part1.date) : ""}
                </small>
              </div>
              <div>
                <strong>{calCompare.part2 ? fmt(calCompare.part2.volume) + " кг" : "—"}</strong>
                <small>
                  Часть 2{calCompare.part2 ? " · " + dateLabel(calCompare.part2.date) : ""}
                </small>
              </div>
            </div>
            {calCompare.common.length > 0 ? (
              calCompare.common.map((row) => (
                <div key={row.exerciseId} className="between">
                  <span>
                    <b>{exercise(row.exerciseId).name}</b>
                    <small style={{ display: "block" }}>
                      {fmt(row.part1Kg)} кг × {row.part1Reps} → {fmt(row.part2Kg)} кг ×{" "}
                      {row.part2Reps}
                    </small>
                  </span>
                  <strong className="tabular">
                    {row.deltaKg > 0 ? "+" : ""}
                    {fmt(row.deltaKg)} кг
                  </strong>
                </div>
              ))
            ) : (
              <small>
                {calCompare.part1 && !calCompare.part2
                  ? "Выполните часть 2 калибровки для сравнения рабочих весов."
                  : "Нет общих упражнений между двумя калибровками."}
              </small>
            )}
          </section>
        )}

        <section className="panel content stack">
          <small>
            {STREAK_RULES}
            {data.settings?.profile.timezone ? ` (${data.settings.profile.timezone})` : ""}
            {data.settings?.planVersion ? ` · Активный план: v${data.settings.planVersion}` : ""}
          </small>
        </section>
      </div>

      {drillKey && (
        <Modal
          title={seriesOptions.find((s) => s.key === drillKey)?.label ?? "История движения"}
          close={() => setDrillKey("")}
        >
          <small>Записи только для этой станции и способа учёта веса.</small>
          {drillWorkouts.map((w) => {
            const matched = w.items.filter((m) => movementKey(m) === drillKey && m.sets.some(working))
            return (
              <div key={w.id} className="noticeBox">
                <div className="between">
                  <b>
                    {dateLabel(w.date)} · {w.title}
                  </b>
                  <button
                    className="link"
                    onClick={() => {
                      setDrillKey("")
                      report(w)
                    }}
                  >
                    Исправить
                  </button>
                </div>
                {matched.map((m, i) => (
                  <small key={i}>
                    {m.sets
                      .filter(working)
                      .map((s) => s.kg + " кг × " + s.reps)
                      .join(" / ")}
                  </small>
                ))}
              </div>
            )
          })}
        </Modal>
      )}

      {show && (
        <MeasureModal
          show={show}
          today={today}
          measurements={measurements}
          issue={issue}
          setIssue={setIssue}
          close={() => open("")}
          save={(row) => {
            measure(row)
            if (row.bodyFat !== undefined) pick("bodyFat")
            open("")
          }}
        />
      )}
    </div>
  )
}

function MeasureModal({
  show,
  today,
  measurements,
  issue,
  setIssue,
  close,
  save,
}: {
  show: string
  today: string
  measurements: Measurement[]
  issue: string
  setIssue: (s: string) => void
  close: () => void
  save: (row: Measurement) => void
}) {
  return (
    <Modal title={show === today ? "Замеры за сегодня" : "Замеры · " + dateLabel(show)} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const row: Measurement = { date: show }
          for (const k of keys) {
            const raw = String(form.get(k) ?? "").trim()
            if (!raw) continue
            const n = parseMeasurement(k, raw)
            if (n === undefined) {
              setIssue(
                fields[k] +
                  " — " +
                  (k === "bodyFat"
                    ? "больше 0 и меньше 100 %"
                    : k === "weight"
                      ? "20–400 кг"
                      : "1–500 см") +
                  ". До двух знаков после запятой.",
              )
              e.currentTarget.querySelector<HTMLInputElement>('[name="' + k + '"]')?.focus()
              return
            }
            row[k] = n
          }
          if (!keys.some((k) => row[k] !== undefined)) return setIssue("Введите хотя бы один замер.")
          save(row)
        }}
      >
        <div className="measureGrid">
          {keys.map((k) => (
            <label key={k}>
              {fields[k]}, {unit(k)}
              <input
                name={k}
                inputMode="decimal"
                maxLength={8}
                placeholder="—"
                defaultValue={measurements
                  .find((m) => m.date === show)
                  ?.[k]?.toString()
                  .replace(".", ",")}
              />
            </label>
          ))}
        </div>
        <small>
          Процент жира указывайте только при наличии замера. Пустые поля сохранят прежние значения.
        </small>
        {issue && <p role="alert">{issue}</p>}
        <button className="primary">Сохранить замеры</button>
      </form>
    </Modal>
  )
}
