import { useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock3,
  Dumbbell,
  Flame,
  Layers3,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  Weight,
} from "lucide-react"
import {
  add,
  countExercises,
  dateLabel,
  monday,
  starter,
  type Data,
  type Plan,
  type PlanOverride,
  type Station,
  type Workout,
} from "@/lib/model"
import { calibration, generate, isPaused, streak } from "@/lib/program"
import { exercise, goals, muscles, type Muscle } from "@/lib/catalog"
import {
  defaultLoadMode,
  elapsedWorkoutMs,
  last,
  loadModeLabels,
  totals,
  total,
} from "@/lib/training"
import { Details, ExRow, Library, Modal, VolumeInfo, alternatives } from "./Shared"

export type Screen =
  | "home"
  | "nutrition"
  | "plan"
  | "library"
  | "progress"
  | "profile"
  | "active"
  | "setup"
  | "report"
  | "auth"
  | "club"

export type HomeProps = {
  data: Data
  plans: Plan[]
  today: string
  configured: boolean
  draft?: Workout
  go: (screen: Screen) => void
  start: (plan?: Plan) => void
  report: (w: Workout) => void
  review?: Plan
  postpone: () => void
  skipCalibration: () => void
  pauseProgram: () => void
  saveStations: (stations: Station[], defaultStations?: Record<string, string>) => void
  savePlanOverride: (date: string, override?: PlanOverride) => void
}

const unique = <T,>(arr: T[]) => Array.from(new Set(arr))
function groupNames(groups: Muscle[]) {
  const names = unique(
    groups.map((g) =>
      ["biceps", "triceps", "forearm"].includes(g) ? "Руки" : g === "ham" ? "Бицепс бедра" : muscles[g],
    ),
  )
  return names.slice(0, 4).join(" · ") + (names.length > 4 ? " +" + (names.length - 4) : "")
}

function DemoPreviewModal({
  today,
  close,
  setup,
}: {
  today: string
  close: () => void
  setup: () => void
}) {
  const sampleProfile = {
    ...starter(today),
    name: "Пример",
    age: 28,
    height: 175,
    weight: 72,
    level: 0,
    goal: 2,
    days: [0, 2, 4],
  }
  const sampleWeek = generate(sampleProfile, today, {
    history: [],
    measurements: [],
    approvals: [],
  }).slice(0, 3)

  return (
    <Modal title="Пример первой недели" close={close}>
      <small>
        Только для ознакомления — эти данные не сохраняются в ваш дневник. Свой план подстроится под
        ваш опыт, дни и оборудование.
      </small>
      <div className="weekPreview">
        {sampleWeek.map((day) => (
          <div key={day.date} className="previewDay">
            <div className="between">
              <b>
                {dateLabel(day.date, true)} · {day.title}
              </b>
              <span className="badge">{day.minutes} мин</span>
            </div>
            <small>{day.ids.map((id) => exercise(id).name).join(" · ")}</small>
          </div>
        ))}
      </div>
      <button
        className="primary"
        onClick={() => {
          close()
          setup()
        }}
      >
        Составить свой план
      </button>
    </Modal>
  )
}

function WeekSummary({ data, today, go }: Pick<HomeProps, "data" | "today" | "go">) {
  const workouts = data.history.filter((w) => w.date >= monday(today) && w.date <= today)
  const sum = totals(workouts)
  const goal = data.settings!.profile.days.length,
    n = workouts.length,
    chain = streak(data, today)
  return (
    <section className="panel content">
      <div className="between">
        <h2>Эта неделя</h2>
        <button className="circle small" aria-label="Открыть прогресс" onClick={() => go("progress")}>
          <ArrowUpRight />
        </button>
      </div>
      <div className="weekcore">
        <div className="weekRing">
          <svg viewBox="0 0 124 124">
            <circle cx="62" cy="62" r="55" stroke="#e5e5e5" />
            <circle
              cx="62"
              cy="62"
              r="55"
              stroke="#0a0a0a"
              pathLength="100"
              strokeDasharray={Math.min(100, (n / Math.max(1, goal)) * 100) + " 100"}
              strokeLinecap={n ? "round" : "butt"}
            />
          </svg>
          <div>
            <b>
              {n}
              <span> / {goal}</span>
            </b>
            <small>занятий</small>
          </div>
        </div>
        <div className="metrics">
          <div>
            <Clock3 size={16} />
            <span>Время</span>
            <b>{Math.round(sum.ms / 60000)} мин</b>
          </div>
          <div>
            <Weight size={16} />
            <span>
              Объём
              <VolumeInfo />
            </span>
            <b>{+sum.volume.toFixed(1)} кг</b>
          </div>
          <div>
            <Layers3 size={16} />
            <span>Подходы</span>
            <b>{sum.sets}</b>
          </div>
        </div>
      </div>
      <button className="streak" onClick={() => go("progress")}>
        <span className="fire">
          <Flame size={17} />
        </span>
        <span className="grow">
          <b>Серия по плану</b>
          <small>
            {isPaused(data.settings, today)
              ? "На паузе — серия сохраняется"
              : "Только плановые занятия подряд"}
          </small>
        </span>
        <strong>{chain}</strong>
        <ChevronRight size={17} />
      </button>
    </section>
  )
}

export function Home(props: HomeProps) {
  const { configured, draft, data, today, plans, go, start, report, review, postpone, skipCalibration } =
    props
  const [detail, show] = useState("")
  const [showDemo, setShowDemo] = useState(false)

  // Unconfigured user (no fake profile, no fake schedule, no fake pause!)
  if (!configured) {
    return (
      <div className="stack">
        <div className="welcome">
          <div className="date">{dateLabel(today, true)}</div>
          <h1>Сегодня</h1>
        </div>
        <div className="todayGrid">
          {draft ? (
            <article className="panel hero">
              <span className="kicker">
                <i />
                {draft.pausedAt ? "Занятие на паузе" : "Идёт тренировка"}
              </span>
              <div className="heroTitle">
                <h2>{draft.title}</h2>
                <p>
                  {countExercises(draft.items.length)} · записано подходов: {total(draft).sets}
                </p>
              </div>
              <div className="heroActions">
                <button className="primary" onClick={() => go("active")}>
                  <Play fill="currentColor" />
                  Продолжить тренировку
                </button>
                <button className="secondary" onClick={() => go("setup")}>
                  Составить план
                </button>
              </div>
            </article>
          ) : (
            <article className="panel hero">
              <span className="kicker">
                <i />
                Первый шаг
              </span>
              <div className="heroTitle">
                <h2>С чего начать?</h2>
                <p>
                  Составьте личную программу на 4 недели за пару минут или сразу начните свободную
                  тренировку.
                </p>
              </div>
              <div className="heroActions">
                <button className="primary" onClick={() => go("setup")}>
                  <Settings2 />
                  Составить план
                </button>
                <button className="secondary" onClick={() => start()}>
                  <Plus />
                  Свободная тренировка
                </button>
              </div>
              <button className="link self-start" onClick={() => setShowDemo(true)}>
                Посмотреть пример плана
                <ChevronRight size={15} />
              </button>
            </article>
          )}

          <section className="panel content stack">
            <h2>Как это работает</h2>
            {["Настройка под ваш ритм и зал", "Постепенный подбор весов без максимума", "Личный план на 4 недели и прогресс"].map(
              (text, i) => (
                <div className="introStep" key={text}>
                  <span>0{i + 1}</span>
                  <span>{text}</span>
                </div>
              ),
            )}
          </section>
        </div>

        {showDemo && (
          <DemoPreviewModal
            today={today}
            close={() => setShowDemo(false)}
            setup={() => go("setup")}
          />
        )}
      </div>
    )
  }

  const p = data.settings!.profile
  const paused = isPaused(data.settings, today)
  const resting = !!data.settings?.restDays?.includes(today)
  const todayPlan = paused ? undefined : plans.find((s) => s.date === today)
  const available = !!(todayPlan && todayPlan.ids.length > 0)
  const done = data.history.find((w) => w.planned === today)
  const anyToday = data.history.find((w) => w.date === today)
  const upcoming = plans.at(-1)?.date ?? today
  const next = [...plans, ...generate(p, add(upcoming, 28), data)].find(
    (x) =>
      x.date > today &&
      x.ids.length > 0 &&
      !isPaused(data.settings, x.date) &&
      !data.history.some((w) => w.planned === x.date),
  )

  const calibrationPlan =
    data.settings?.needsCalibration && !draft ? calibration(p, today, data) : undefined

  const heroIds = draft
    ? draft.items.map((m) => m.id)
    : done
      ? done.items.map((m) => m.id)
      : available
        ? todayPlan!.ids
        : (next?.ids ?? [])

  const mainMuscles = unique(heroIds.map((id) => exercise(id).main))

  return (
    <div className="stack">
      <div className="welcome">
        <div className="date">{dateLabel(today, true)}</div>
        <h1>Привет, {p.name}</h1>
      </div>

      {calibrationPlan && calibrationPlan.ids.length > 0 && (
        <section className="panel content between wrap">
          <div className="stack" style={{ gap: 4 }}>
            <span className="kicker">По желанию</span>
            <b>Доступен отдельный замер весов</b>
            <small>
              Можно пройти замер сейчас ({countExercises(calibrationPlan.ids.length)}) или вводить
              веса постепенно в плановых занятиях.
            </small>
          </div>
          <div className="row wrap">
            <button className="primary" onClick={() => start(calibrationPlan)}>
              Начать замер
            </button>
            <button className="link" onClick={skipCalibration}>
              Пропустить
            </button>
          </div>
        </section>
      )}

      <div className="todayGrid">
        {/* Strict top-to-bottom priority: 1) Active draft, 2) Today's planned workout, 3) Done / Paused / Rest + Next */}
        <article className="panel hero">
          {draft ? (
            <>
              <div className="between">
                <span className="kicker">
                  <i />
                  {draft.pausedAt ? "Занятие на паузе" : "Продолжить начатое"}
                </span>
                <span className="badge tabular">
                  {Math.floor(elapsedWorkoutMs(draft) / 60000)} мин
                </span>
              </div>
              <div className="heroTitle">
                <h2>{draft.title}</h2>
                <p>
                  {mainMuscles.length ? groupNames(mainMuscles) : "Добавьте первое упражнение"}
                </p>
              </div>
              <div className="facts">
                <span>
                  <Dumbbell size={16} />
                  {countExercises(draft.items.length)}
                </span>
                <i />
                <span>Подходов готово: {total(draft).sets}</span>
              </div>
              <div className="heroActions">
                <button className="primary" onClick={() => go("active")}>
                  <Play fill="currentColor" />
                  Продолжить тренировку
                </button>
              </div>
              {draft.items.length > 0 && (
                <div className="miniQueue">
                  {draft.items.slice(0, 4).map((m) => (
                    <ExRow
                      key={m.id + (m.stationId ?? "")}
                      id={m.id}
                      stationLabel={m.stationLabel}
                      target={m.target}
                      click={() => show(m.id)}
                    />
                  ))}
                </div>
              )}
            </>
          ) : done ? (
            <>
              <span className="kicker">
                <i />
                Завершено сегодня
              </span>
              <div className="heroTitle">
                <h2>{done.title}</h2>
                <p>
                  Подходов: {total(done).sets} · объём: {total(done).volume.toLocaleString("ru-RU")} кг
                </p>
              </div>
              <div className="heroActions">
                <button className="primary" onClick={() => report(done)}>
                  Открыть итоги
                  <ArrowUpRight />
                </button>
                <button className="secondary" onClick={() => start()}>
                  Свободная тренировка
                </button>
              </div>
              {next && (
                <button className="nextSession" onClick={() => go("plan")}>
                  <span>
                    <small>Далее · {dateLabel(next.date, true)}</small>
                    <b>
                      {next.title} · {next.minutes} мин
                    </b>
                  </span>
                  <ChevronRight size={17} />
                </button>
              )}
            </>
          ) : available ? (
            <>
              <div className="between wrap">
                <span className="kicker">
                  <i />
                  Сегодня по плану
                </span>
                <span className="badge">{goals[p.goal]}</span>
              </div>
              <div className="heroTitle">
                <h2>{todayPlan!.title}</h2>
                <p>{groupNames(mainMuscles)}</p>
              </div>
              {todayPlan!.reason && <small>{todayPlan!.reason}</small>}
              <div className="facts">
                <span>
                  <Clock3 size={16} />≈ {todayPlan!.minutes} мин
                </span>
                <i />
                <span>
                  <Dumbbell size={16} />
                  {countExercises(todayPlan!.ids.length)}
                </span>
              </div>
              <div className="heroActions">
                <button className="primary" onClick={() => start(todayPlan)}>
                  <Play fill="currentColor" />
                  Начать тренировку
                </button>
                <button className="secondary" onClick={() => start()}>
                  Свободная тренировка
                </button>
              </div>
              <div className="miniQueue">
                {todayPlan!.ids.map((id) => {
                  const stId =
                    data.settings?.planOverrides?.[today]?.stations?.[id] ??
                    data.settings?.defaultStations?.[id]
                  const st = stId ? data.settings?.stations?.find((s) => s.id === stId) : undefined
                  return (
                    <ExRow
                      key={id}
                      id={id}
                      stationLabel={st?.label}
                      target={todayPlan!.target}
                      click={() => show(id)}
                    />
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <span className="kicker">
                <i />
                {paused && !resting ? "Программа на паузе" : "День отдыха"}
              </span>
              <div className="heroTitle">
                <h2>{paused && !resting ? "Пауза программы" : "Сегодня восстановление"}</h2>
                <p>
                  {paused && !resting
                    ? "Серия сохраняется. Когда будете готовы, возобновите программу в настройках плана."
                    : "Отдых входит в план и не прерывает серию."}
                </p>
              </div>
              <div className="heroActions">
                {paused && !resting ? (
                  <button className="primary" onClick={() => go("plan")}>
                    Настройки плана
                  </button>
                ) : (
                  <button className="primary" onClick={() => go("plan")}>
                    <CalendarDays />
                    Открыть план
                  </button>
                )}
                <button className="secondary" onClick={() => start()}>
                  Свободная тренировка
                </button>
              </div>
              {anyToday && (
                <button className="link self-start" onClick={() => report(anyToday)}>
                  Итог · {anyToday.title}
                </button>
              )}
              {next && (
                <button className="nextSession" onClick={() => go("plan")}>
                  <span>
                    <small>Следующее занятие · {dateLabel(next.date, true)}</small>
                    <b>
                      {next.title} · {next.minutes} мин · {countExercises(next.ids.length)}
                    </b>
                  </span>
                  <ChevronRight size={17} />
                </button>
              )}
            </>
          )}
        </article>

        <div className="stack">
          <WeekSummary {...props} />

          {review && review.ids.length > 0 && (
            <section className="panel content stack">
              <h2>Сверить рабочие веса?</h2>
              <small>
                Прошло четыре недели. Можно добровольно повторить замеры без максимума или отложить
                напоминание.
              </small>
              <button className="secondary" onClick={() => start(review)}>
                Повторные замеры
              </button>
              <button className="link self-start" onClick={postpone}>
                Отложить на неделю
              </button>
            </section>
          )}
        </div>
      </div>

      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          target={todayPlan?.target}
          planTitle={todayPlan?.title}
        />
      )}
    </div>
  )
}

export function Plans(props: HomeProps) {
  const {
    plans,
    data,
    today,
    configured,
    start,
    go,
    draft,
    report,
    pauseProgram,
    saveStations,
    savePlanOverride,
  } = props
  const [opened, set] = useState(plans.find((s) => s.date >= today)?.date ?? "")
  const [detail, show] = useState("")
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [demoOpen, setDemoOpen] = useState(false)
  const [addForDate, setAddForDate] = useState("")
  const [swapTarget, setSwapTarget] = useState<{ date: string; id: string } | null>(null)
  const [stationTarget, setStationTarget] = useState<{ date: string; id: string } | null>(null)
  const [newStationLabel, setNewStationLabel] = useState("")

  const programPaused = !!data.settings?.pauses.some((a) => !a.to)
  const stations = data.settings?.stations ?? []

  if (!configured) {
    return (
      <div className="stack">
        <div className="between wrap">
          <h1>План</h1>
          <div className="row wrap">
            <button className="outline" onClick={() => setCatalogOpen(true)}>
              <BookOpen size={16} />
              Каталог
            </button>
            <button className="secondary" onClick={() => start()}>
              <Plus />
              Свободная тренировка
            </button>
          </div>
        </div>
        <section className="panel content stack narrow">
          <h2>Личного плана пока нет</h2>
          <p>
            Настройте цель, дни недели, оборудование и исключения — соберём детерминированный план
            на 4 недели.
          </p>
          <div className="heroActions">
            <button className="primary" onClick={() => go("setup")}>
              <Settings2 />
              Составить план
            </button>
            <button className="outline" onClick={() => setDemoOpen(true)}>
              Посмотреть пример плана
            </button>
          </div>
        </section>

        {catalogOpen && (
          <Modal title="Каталог упражнений" close={() => setCatalogOpen(false)}>
            <Library data={data} />
          </Modal>
        )}
        {demoOpen && (
          <DemoPreviewModal
            today={today}
            close={() => setDemoOpen(false)}
            setup={() => go("setup")}
          />
        )}
      </div>
    )
  }

  function updateOverride(date: string, planIds: string[], nextIds: string[], nextStations?: Record<string, string>) {
    const existingStations = data.settings?.planOverrides?.[date]?.stations
    savePlanOverride(date, {
      ids: nextIds,
      ...(nextStations || existingStations ? { stations: nextStations ?? existingStations } : {}),
    })
    void planIds
  }

  return (
    <div className="stack">
      <div className="between wrap">
        <div>
          <h1>План</h1>
          <small>
            4 недели · {goals[data.settings!.profile.goal]}
            {programPaused ? " · программа на паузе" : ""}
          </small>
        </div>
        <div className="row wrap">
          <button className="outline" onClick={() => setCatalogOpen(true)}>
            <BookOpen size={16} />
            Каталог
          </button>
          <button className="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={16} />
            Настройки плана
          </button>
          <button className="primary" onClick={() => start()}>
            <Plus />
            {draft ? "К тренировке" : "Свободная"}
          </button>
        </div>
      </div>

      <div className="planGrid">
        {[0, 1, 2, 3].map((i) => {
          const slice = plans.slice(
            Math.floor((i * plans.length) / 4),
            Math.floor(((i + 1) * plans.length) / 4),
          )
          return (
            <section key={i} className="panel content stack planWeek">
              <div className="kicker">Неделя {i + 1}</div>
              {slice.map((plan) => {
                const { date, ids, target: t } = plan,
                  done = data.history.find((w) => w.planned === date),
                  pause = isPaused(data.settings, date),
                  override = data.settings?.planOverrides?.[date],
                  editable = !done && date >= today
                return (
                  <div key={date}>
                    <button
                      aria-expanded={opened === date}
                      className="item"
                      onClick={() => set(opened === date ? "" : date)}
                    >
                      <CalendarDays size={18} />
                      <span className="grow">
                        <b>
                          {dateLabel(date, true)}
                          {date === today ? " · Сегодня" : ""}
                        </b>
                        <small>
                          {pause
                            ? data.settings?.restDays?.includes(date)
                              ? "День отдыха"
                              : "Пауза программы"
                            : plan.title +
                              " · " +
                              countExercises(ids.length) +
                              " · " +
                              plan.minutes +
                              " мин"}
                          {override && !done ? " · изменено" : ""}
                        </small>
                      </span>
                      <ChevronRight
                        size={17}
                        style={{
                          transform: opened === date ? "rotate(90deg)" : undefined,
                          transition: "transform 0.14s ease",
                        }}
                      />
                    </button>

                    {opened === date && (
                      <div className="stack" style={{ padding: "8px 4px 12px" }}>
                        {done ? (
                          <button className="secondary" onClick={() => report(done)}>
                            Открыть результаты
                          </button>
                        ) : pause ? (
                          data.settings?.restDays?.includes(date) ? (
                            <small>День отдыха · серия сохраняется.</small>
                          ) : (
                            <button className="secondary" onClick={() => setSettingsOpen(true)}>
                              Управление паузой
                            </button>
                          )
                        ) : (
                          <>
                            {plan.reason && <small>{plan.reason}</small>}
                            <small>
                              Отдых {t.rest} с · запас {t.rir} повт.
                            </small>
                            {ids.map((id, idx) => {
                              const stId =
                                override?.stations?.[id] ?? data.settings?.defaultStations?.[id]
                              const st = stId ? stations.find((s) => s.id === stId) : undefined
                              return (
                                <div key={id + "-" + idx} className="stack" style={{ gap: 4 }}>
                                  <ExRow
                                    id={id}
                                    stationLabel={st?.label}
                                    previous={last(data.history, id, stId || "general")}
                                    target={t}
                                    click={() => show(id)}
                                  />
                                  {editable && (
                                    <div className="planDayActions">
                                      <button
                                        className="chip"
                                        aria-label="Выше"
                                        disabled={idx === 0}
                                        onClick={() => {
                                          const next = [...ids]
                                          ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
                                          updateOverride(date, ids, next)
                                        }}
                                      >
                                        <ArrowUp size={13} />
                                      </button>
                                      <button
                                        className="chip"
                                        aria-label="Ниже"
                                        disabled={idx === ids.length - 1}
                                        onClick={() => {
                                          const next = [...ids]
                                          ;[next[idx + 1], next[idx]] = [next[idx], next[idx + 1]]
                                          updateOverride(date, ids, next)
                                        }}
                                      >
                                        <ArrowDown size={13} />
                                      </button>
                                      <button
                                        className="chip"
                                        onClick={() => setSwapTarget({ date, id })}
                                      >
                                        Заменить
                                      </button>
                                      <button
                                        className="chip"
                                        onClick={() => setStationTarget({ date, id })}
                                      >
                                        {st ? st.label : "Станция"}
                                      </button>
                                      <button
                                        className="chip danger"
                                        aria-label={"Убрать " + exercise(id).name}
                                        onClick={() =>
                                          updateOverride(
                                            date,
                                            ids,
                                            ids.filter((_, j) => j !== idx),
                                          )
                                        }
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )
                            })}

                            {editable && (
                              <div className="row wrap">
                                <button className="outline" onClick={() => setAddForDate(date)}>
                                  <Plus size={15} />
                                  Добавить
                                </button>
                                {override && (
                                  <button
                                    className="link"
                                    onClick={() => savePlanOverride(date, undefined)}
                                  >
                                    <RotateCcw size={14} />
                                    Сбросить день
                                  </button>
                                )}
                              </div>
                            )}

                            {ids.length > 0 && (
                              <button className="primary" onClick={() => start(plan)}>
                                {date === today ? "Начать тренировку" : "Выполнить сегодня вне плана"}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>

      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          planTitle={plans.find((s) => s.date === opened)?.title}
          target={plans.find((s) => s.date === opened)?.target}
        />
      )}

      {catalogOpen && (
        <Modal title="Каталог упражнений" close={() => setCatalogOpen(false)}>
          <Library data={data} />
        </Modal>
      )}

      {settingsOpen && (
        <Modal title="Настройки программы" close={() => setSettingsOpen(false)}>
          <button
            className="primary"
            onClick={() => {
              setSettingsOpen(false)
              go("setup")
            }}
          >
            <Settings2 />
            Изменить анкету и программу
          </button>
          <button className="secondary" onClick={pauseProgram}>
            {programPaused ? <Play /> : <Pause />}
            {programPaused ? "Возобновить программу" : "Пауза программы"}
          </button>
          <small>
            Пауза программы ставит расписание на ожидание и сохраняет серию. Выполненные тренировки
            остаются без изменений.
          </small>
          <button
            className="outline"
            onClick={() => {
              setSettingsOpen(false)
              start(calibration(data.settings!.profile, today, data))
            }}
          >
            Пройти отдельный замер весов
          </button>
        </Modal>
      )}

      {addForDate && (
        <Modal title="Добавить в день плана" close={() => setAddForDate("")}>
          <Library
            data={data}
            exclude={plans.find((p) => p.date === addForDate)?.ids ?? []}
            choose={(newId) => {
              const plan = plans.find((p) => p.date === addForDate)
              if (plan) updateOverride(addForDate, plan.ids, [...plan.ids, newId])
              setAddForDate("")
            }}
          />
        </Modal>
      )}

      {swapTarget && (
        <Modal title="Заменить упражнение" close={() => setSwapTarget(null)}>
          <small>Изменение затронет только выбранный будущий день.</small>
          {alternatives(
            data,
            swapTarget.id,
            plans.find((p) => p.date === swapTarget.date)?.ids ?? [],
          ).map((alt) => (
            <ExRow
              key={alt.id}
              id={alt.id}
              click={() => {
                const plan = plans.find((p) => p.date === swapTarget.date)
                if (plan) {
                  const next = plan.ids.map((id) => (id === swapTarget.id ? alt.id : id))
                  updateOverride(swapTarget.date, plan.ids, next)
                }
                setSwapTarget(null)
              }}
            />
          ))}
          <button
            className="outline"
            onClick={() => {
              const d = swapTarget.date
              setSwapTarget(null)
              setAddForDate(d)
            }}
          >
            Открыть весь каталог
          </button>
        </Modal>
      )}

      {stationTarget && (
        <Modal title="Станция в зале" close={() => setStationTarget(null)}>
          <small>{exercise(stationTarget.id).name} · разные станции хранят отдельные веса.</small>
          <button
            className="option"
            onClick={() => {
              const plan = plans.find((p) => p.date === stationTarget.date)
              if (plan) {
                const nextStations = { ...(data.settings?.planOverrides?.[plan.date]?.stations ?? {}) }
                delete nextStations[stationTarget.id]
                updateOverride(plan.date, plan.ids, plan.ids, nextStations)
              }
              setStationTarget(null)
            }}
          >
            Общая станция (по умолчанию)
          </button>
          {stations
            .filter((s) => s.exercise === stationTarget.id)
            .map((st) => (
              <button
                key={st.id}
                className="option"
                onClick={() => {
                  const plan = plans.find((p) => p.date === stationTarget.date)
                  if (plan) {
                    const nextStations = {
                      ...(data.settings?.planOverrides?.[plan.date]?.stations ?? {}),
                      [stationTarget.id]: st.id,
                    }
                    updateOverride(plan.date, plan.ids, plan.ids, nextStations)
                  }
                  setStationTarget(null)
                }}
              >
                <span>
                  <b>{st.label}</b>
                  <small>
                    {st.loadMode ? loadModeLabels[st.loadMode] : loadModeLabels[defaultLoadMode(st.exercise)]}
                  </small>
                </span>
              </button>
            ))}
          <div className="stack" style={{ gap: 8, paddingTop: 8, borderTop: "1px solid var(--color-hairline)" }}>
            <label>
              Новая станция (например, Тренажёр №4)
              <input
                maxLength={60}
                value={newStationLabel}
                placeholder="Тренажёр №4"
                onChange={(e) => setNewStationLabel(e.target.value)}
              />
            </label>
            <button
              className="primary"
              disabled={!newStationLabel.trim()}
              onClick={() => {
                const id = "st-" + Date.now().toString(36)
                const created: Station = {
                  id,
                  exercise: stationTarget.id,
                  label: newStationLabel.trim(),
                  loadMode: defaultLoadMode(stationTarget.id),
                }
                saveStations([...stations, created])
                const plan = plans.find((p) => p.date === stationTarget.date)
                if (plan) {
                  const nextStations = {
                    ...(data.settings?.planOverrides?.[plan.date]?.stations ?? {}),
                    [stationTarget.id]: id,
                  }
                  updateOverride(plan.date, plan.ids, plan.ids, nextStations)
                }
                setNewStationLabel("")
                setStationTarget(null)
              }}
            >
              Создать и выбрать
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
