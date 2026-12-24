import type { Template } from "@/lib/storage"
import { Summary } from "./Summary"

import { useLayoutEffect, useRef, useState } from "react"
import {
  ArrowDown,
  CalendarClock,
  CalendarDays,
  ArrowUp,
  BookOpen,
  ChevronRight,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react"
import {
  add,
  countExercises,
  dateLabel,
  weekDays,
  weekday,
  starter,
  type Data,
  type Plan,
  type PlanOverride,
  type Station,
  type Workout,
} from "@/lib/model"
import { calibration, calibrationStatus, generate, isPaused } from "@/lib/program"
import { exercise, goals } from "@/lib/catalog"
import { defaultLoadMode, last, loadModeLabels } from "@/lib/training"
import { Details, ExRow, Library, Modal, alternatives } from "./Shared"
import { PlanDetails } from "./Workouts"
import { CalibrationSelectorCard } from "./CoachPanel"

export type Screen =
  | "home"
  | "workouts"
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
  lockedUntilCalibration: boolean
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
  reschedulePlan: (originalDate: string, targetDate?: string) => void
  openCoachModal?: (mode: "initial" | "next_cycle") => void
  coachBusy?: boolean
  coachFeedback?: string
  hasCloudAuth?: boolean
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
        Только для ознакомления — эти данные не сохраняются в ваш дневник. Свой план подстроится под ваш
        опыт, дни и оборудование.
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

export function Home(props: Parameters<typeof Summary>[0] & { hasSetupDraft: boolean }) {
  const { configured, draft, data, today, go, start, review, postpone, plans, openCoachModal, coachBusy, hasCloudAuth } = props
  const [calPreview, setCalPreview] = useState<Plan>()
  const calState = configured ? calibrationStatus(data, today) : undefined
  const showCalibration = Boolean(configured && data.settings?.needsCalibration && calState?.nextPart)
  const readyForInitialCycle = Boolean(
    configured &&
      calState?.readyForPlan &&
      !data.settings?.activeCycle &&
      !draft &&
      openCoachModal,
  )
  const next = plans.find(
    (x) =>
      x.date > today &&
      x.ids.length &&
      !isPaused(data.settings, x.date) &&
      !data.history.some((w) => w.planned === x.date),
  )
  return (
    <Summary {...props}>
      {!configured && (
        <article className="trainingCard">
          <small className="eyebrow">Первый шаг</small>
          <strong>Настройте свой профиль</strong>
          <small>
            Ответьте на несколько вопросов о целях, днях и оборудовании — затем начнём короткую
            калибровку весов.
          </small>
          <button className="primary" onClick={() => go("setup")}>
            {props.hasSetupDraft ? "Продолжить настройку" : "Настроить программу"}
          </button>
        </article>
      )}
      {configured &&
        !draft &&
        !showCalibration &&
        next &&
        data.history.some((w) => w.date === today) && (
          <button className="nextSession" onClick={() => go("plan")}>
            <span>
              <small>Далее · {dateLabel(next.date, true)}</small>
              <b>{next.title}</b>
            </span>
            <ChevronRight />
          </button>
        )}
      {showCalibration && calState?.nextPart && (
        <CalibrationSelectorCard
          part={calState.nextPart}
          data={data}
          today={today}
          hasDraft={!!draft}
          cloudConnected={hasCloudAuth}
          onStart={(plan) => start(plan)}
          onOpenDraft={() => go("workouts")}
          onPreview={(plan) => setCalPreview(plan)}
        />
      )}
      {readyForInitialCycle && openCoachModal && (
        <article className="trainingCard">
          <small className="eyebrow">Калибровка завершена</small>
          <strong>Сформировать программу на месяц</strong>
          <small>
            Оба этапа калибровки готовы. Составим 4-недельный план с весами, повторениями и плавной
            прогрессией{hasCloudAuth ? " через AI-тренера DeepSeek или базовый алгоритм" : ""}.
          </small>
          <button
            className="primary"
            disabled={coachBusy}
            onClick={() => openCoachModal("initial")}
          >
            {coachBusy ? "Формируем программу…" : "Составить план на месяц"}
          </button>
        </article>
      )}
      {calPreview && (
        <PlanDetails plan={calPreview} data={data} close={() => setCalPreview(undefined)} />
      )}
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
    </Summary>
  )
}

export function Plans(
  props: HomeProps & {
    templateFor: (plan: Plan) => Template | undefined
    editTemplate: (t: Template) => void
  },
) {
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
    reschedulePlan,
  } = props
  const [opened, setOpened] = useState(plans.find((s) => s.date >= today)?.date ?? "")
  const anchor = useRef<{ button: HTMLButtonElement; top: number } | null>(null)

  function selectDay(date: string, button: HTMLButtonElement) {
    if (date === opened) return
    anchor.current = { button, top: button.getBoundingClientRect().top }
    setOpened(date)
  }

  // Closing another day above the tap must not displace the selected row.
  useLayoutEffect(() => {
    const previous = anchor.current
    if (!previous) return
    anchor.current = null
    window.scrollBy(0, previous.button.getBoundingClientRect().top - previous.top)
  }, [opened])
  const [detail, show] = useState("")
  const [editingDay, editDay] = useState("")
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [demoOpen, setDemoOpen] = useState(false)
  const [addForDate, setAddForDate] = useState("")
  const [swapTarget, setSwapTarget] = useState<{ date: string; id: string } | null>(null)
  const [stationTarget, setStationTarget] = useState<{ date: string; id: string } | null>(null)
  const [newStationLabel, setNewStationLabel] = useState("")
  const [rescheduleTarget, setRescheduleTarget] = useState<Plan | null>(null)
  const [moveDate, setMoveDate] = useState(today)

  const programPaused = !!data.settings?.pauses.some((a) => !a.to)
  const stations = data.settings?.stations ?? []

  if (!configured) {
    return (
      <div className="stack">
        <div className="between wrap">
          <h1>План</h1>
          <button className="outline" onClick={() => setCatalogOpen(true)}>
            <BookOpen size={16} />
            Каталог
          </button>
        </div>
        <section className="panel content stack narrow">
          <h2>Личного плана пока нет</h2>
          <p>Выберите цель, дни недели и оборудование для программы на 4 недели.</p>
          <div className="heroActions">
            <button className="primary" onClick={() => go("setup")}>
              <Settings2 />
              Составить план
            </button>
            <button className="secondary" onClick={() => start()}>
              <Plus /> Свободная тренировка
            </button>
            <button className="link" onClick={() => setDemoOpen(true)}>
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
          <DemoPreviewModal today={today} close={() => setDemoOpen(false)} setup={() => go("setup")} />
        )}
      </div>
    )
  }

  function updateOverride(
    date: string,
    planIds: string[],
    nextIds: string[],
    nextStations?: Record<string, string>,
  ) {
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
            {data.settings?.activeCycle
              ? ` · Цикл №${data.settings.activeCycle.cycleNumber} (${
                  data.settings.activeCycle.source === "deepseek"
                    ? "AI DeepSeek"
                    : "Алгоритм IRONIX"
                })`
              : ""}
            {programPaused ? " · программа на паузе" : ""}
          </small>
        </div>
        <div className="planTools">
          <button className="outline" onClick={() => setCatalogOpen(true)}>
            <BookOpen size={16} />
            Каталог
          </button>
          <button
            className="outline"
            aria-label="Настройки плана"
            title="Настройки плана"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 />
          </button>
          <button className="secondary" onClick={() => start()}>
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
          // Each training week starts on the weekday of the saved program start.
          const startDay = weekday(data.settings!.profile.start)
          const from = slice.length
            ? add(slice[0].date, -((weekday(slice[0].date) - startDay + 7) % 7))
            : undefined
          return (
            <section key={i} className="panel content stack planWeek">
              <div className="between">
                <h2>Неделя {i + 1}</h2>
                {from && (
                  <small>
                    {dateLabel(from)} – {dateLabel(add(from, 6))}
                  </small>
                )}
              </div>
              {from && (
                <div className="days weekStrip">
                  {weekDays.map((_, n) => {
                    const date = add(from, n)
                    const plan = slice.find((day) => day.date === date)
                    return (
                      <button
                        key={date}
                        disabled={!plan}
                        aria-label={dateLabel(date, true) + (plan ? " · " + plan.title : " · Отдых")}
                        aria-pressed={date === opened}
                        aria-current={today === date ? "date" : undefined}
                        onClick={(event) => selectDay(date, event.currentTarget)}
                      >
                        <span>{weekDays[weekday(date)]}</span>
                        <b>{Number(date.slice(-2))}</b>
                      </button>
                    )
                  })}
                </div>
              )}
              {slice.map((plan) => {
                const { date, ids, target: t } = plan,
                  done = data.history.find((w) => w.planned === date),
                  pause = isPaused(data.settings, date),
                  override = data.settings?.planOverrides?.[date],
                  template = plan.custom ? props.templateFor(plan) : undefined,
                  editable = !done && date >= today && !template
                return (
                  <div key={date}>
                    <button
                      aria-expanded={opened === date}
                      className="item"
                      onClick={(event) => selectDay(opened === date ? "" : date, event.currentTarget)}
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
                          {(override || template) && !done ? " · изменено" : ""}
                          {plan.originalDate ? " · перенесено" : ""}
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
                      <div className="stack planMoves">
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
                            <div className="between">
                              <small>
                                {template ? "Свой шаблон" : "Отдых " + t.rest + " с"} · запас {t.rir}{" "}
                                повт.
                              </small>
                              {template && date >= today && (
                                <button className="link" onClick={() => props.editTemplate(template)}>
                                  <Settings2 /> Изменить шаблон
                                </button>
                              )}
                              {editable && (
                                <button
                                  className="link"
                                  aria-pressed={editingDay === date}
                                  onClick={() => editDay(editingDay === date ? "" : date)}
                                >
                                  <Settings2 />
                                  {editingDay === date ? "Готово" : "Изменить"}
                                </button>
                              )}
                            </div>
                            {ids.map((id, idx) => {
                              const spec = plan.custom?.find((x) => x.id === id)
                              const stId = spec
                                ? spec.stationId
                                : (override?.stations?.[id] ?? data.settings?.defaultStations?.[id])
                              const st = stId ? stations.find((s) => s.id === stId) : undefined
                              return (
                                <div key={id + "-" + idx} className="stack" style={{ gap: 4 }}>
                                  <ExRow
                                    id={id}
                                    stationLabel={st?.label}
                                    previous={last(data.history, id, stId || "general")}
                                    target={
                                      spec
                                        ? {
                                            ...t,
                                            sets: spec.sets,
                                            low: spec.reps ?? t.low,
                                            high: spec.reps ?? t.high,
                                            rest: spec.rest,
                                          }
                                        : t
                                    }
                                    click={() => show(id)}
                                  />
                                  {editable && editingDay === date && (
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
                              <div className="row wrap">
                                <button className="primary grow" onClick={() => start(plan)}>
                                  {date === today ? "Начать тренировку" : "Провести сегодня"}
                                </button>
                                {!done && (
                                  <button
                                    className="outline"
                                    onClick={() => {
                                      setMoveDate(date < today ? today : add(date, 1))
                                      setRescheduleTarget(plan)
                                    }}
                                  >
                                    <CalendarClock size={15} />
                                    Перенести
                                  </button>
                                )}
                              </div>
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
                    {st.loadMode
                      ? loadModeLabels[st.loadMode]
                      : loadModeLabels[defaultLoadMode(st.exercise)]}
                  </small>
                </span>
              </button>
            ))}
          <div
            className="stack"
            style={{ gap: 8, paddingTop: 8, borderTop: "1px solid var(--color-hairline)" }}
          >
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

      {rescheduleTarget && (
        <Modal title="Перенести тренировку" close={() => setRescheduleTarget(null)}>
          <p>
            <b>{rescheduleTarget.title}</b> ({dateLabel(rescheduleTarget.date, true)}). Выберите новый
            день — тренировка сохранит все упражнения и статус плановой.
          </p>
          <div className="row wrap">
            {[today, add(today, 1), add(today, 2)].map((d) => (
              <button
                key={d}
                type="button"
                className={"chip " + (moveDate === d ? "on" : "")}
                onClick={() => setMoveDate(d)}
              >
                {d === today ? "Сегодня" : d === add(today, 1) ? "Завтра" : dateLabel(d)}
              </button>
            ))}
          </div>
          <label>
            Новая дата
            <input
              type="date"
              min={today}
              value={moveDate}
              onChange={(e) => {
                if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) setMoveDate(e.target.value)
              }}
            />
          </label>
          <button
            className="primary"
            disabled={!moveDate}
            onClick={() => {
              const orig = rescheduleTarget.originalDate ?? rescheduleTarget.date
              reschedulePlan(orig, moveDate === orig ? undefined : moveDate)
              setRescheduleTarget(null)
            }}
          >
            Перенести на {dateLabel(moveDate)}
          </button>
          {rescheduleTarget.originalDate && (
            <button
              className="link"
              onClick={() => {
                reschedulePlan(rescheduleTarget.originalDate!, undefined)
                setRescheduleTarget(null)
              }}
            >
              Вернуть на {dateLabel(rescheduleTarget.originalDate)}
            </button>
          )}
        </Modal>
      )}
    </div>
  )
}
