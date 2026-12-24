import { useRef, useState, type PointerEvent } from "react"
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  Clock,
  Dumbbell,
  GripVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react"
import { bodyweight, exercise } from "@/lib/catalog"
import {
  add,
  clock,
  dateLabel,
  regions,
  type Data,
  type Plan,
  type Prescription,
} from "@/lib/model"
import {
  calibrationStatus,
  isPaused,
  allowed,
  missedRecentPlan,
  recoveryReason,
  target,
} from "@/lib/program"
import { templateSchema, type Template } from "@/lib/storage"
import {
  defaultLoadMode,
  elapsedWorkoutMs,
  fatiguePreview,
  numberOf,
  remainingWorkoutMs,
  total,
  weightLabel,
} from "@/lib/training"
import { Illustration, Library, Modal, Details } from "./Shared"
import { CalibrationSelectorCard } from "./CoachPanel"
import type { HomeProps } from "./Home"

export function Glyphs({ ids }: { ids: string[] }) {
  return (
    <span className="glyphs" aria-hidden>
      {ids.length ? (
        ids.slice(0, 3).map((id, i) => <Illustration key={id + i} id={id} />)
      ) : (
        <Dumbbell />
      )}
    </span>
  )
}

export function planKey(plan: Plan) {
  return "plan:" + plan.title + ":" + plan.ids.join(",")
}

function canUse(data: Data, id: string) {
  return (
    !data.settings ||
    (!data.settings.blocked?.includes(id) && allowed(exercise(id), data.settings.profile))
  )
}

export function asPlan(template: Template, data: Data, today: string, source?: Plan): Plan {
  const t =
    source?.target ??
    (data.settings ? target(data.settings.profile) : { sets: 3, low: 8, high: 12, rest: 90, rir: 2 })
  const items = template.items.filter((x) => canUse(data, x.id))
  return {
    ...source,
    title: template.title,
    ids: items.map((x) => x.id),
    custom: items,
    target: t,
    date: source?.date ?? today,
    unscheduled: !source,
    minutes: Math.ceil(items.reduce((n, x) => n + x.sets * (45 + x.rest), 0) / 60),
  }
}

export function fromPlan(plan: Plan, data: Data): Template {
  return {
    key: planKey(plan),
    title: plan.title,
    items:
      plan.custom ??
      plan.ids.map((id) => ({
        id,
        sets: plan.target.sets,
        rest: plan.target.rest,
        stationId:
          data.settings?.planOverrides?.[plan.date]?.stations?.[id] ??
          data.settings?.defaultStations?.[id],
      })),
  }
}

export function resolveTemplate(templates: Template[], key: string, date: string) {
  return (
    templates.find((t) => t.key === key && t.date === date) ??
    templates.find((t) => t.key === key && !t.date)
  )
}

export function PlanFacts({ plan }: { plan: Plan }) {
  return (
    <small>
      {plan.ids.length} упр. ·{" "}
      {plan.custom?.reduce((sum, x) => sum + x.sets, 0) ?? plan.target.sets * plan.ids.length} подх. · ≈{" "}
      {plan.minutes} мин
    </small>
  )
}

export function PlanDetails({ plan, data, close }: { plan: Plan; data: Data; close: () => void }) {
  const [detail, show] = useState("")
  return (
    <Modal title={plan.title} close={close}>
      <PlanFacts plan={plan} />
      {plan.reason && <small>{plan.reason}</small>}
      {plan.ids.map((id) => {
        const spec = plan.custom?.find((x) => x.id === id)
        return (
          <button className="exerciseRow" key={id} onClick={() => show(id)}>
            <Glyphs ids={[id]} />
            <span className="grow">
              <b>{exercise(id).name}</b>
              <small>
                {spec?.sets ?? plan.target.sets} ×{" "}
                {spec?.reps ?? plan.target.low + "–" + plan.target.high}
                {spec?.kg !== undefined ? " · " + String(spec.kg).replace(".", ",") + " кг" : ""} ·
                отдых {spec?.rest ?? plan.target.rest} с
              </small>
            </span>
            <ChevronRight />
          </button>
        )
      })}
      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          target={plan.target}
          planTitle={plan.title}
        />
      )}
    </Modal>
  )
}

export function PreWorkoutModal({
  plan,
  data,
  today,
  close,
  onStart,
  onRestDay,
}: {
  plan?: Plan
  data: Data
  today: string
  close: () => void
  onStart: (plan: Plan | undefined, light: boolean, minutes: number) => void
  onRestDay: () => void
}) {
  const defaultMin = plan?.minutes ?? data.settings?.profile.minutes ?? 60
  const [minutes, setMinutes] = useState(Math.max(15, Math.min(180, defaultMin)))
  const [ids, setIds] = useState<string[]>(() => plan?.ids ?? [])
  const [mode, setMode] = useState<"normal" | "tired" | "rest">("normal")
  const [areas, setAreas] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const recovery = recoveryReason(data, today)
  const effectivePlan: Plan | undefined = plan
    ? {
        ...plan,
        ids,
        minutes,
        custom: plan.custom
          ? ids
              .map((id) => plan.custom!.find((x) => x.id === id))
              .filter((x): x is Prescription => !!x)
          : undefined,
      }
    : ids.length
      ? {
          date: today,
          title: "Свободная тренировка",
          unscheduled: true,
          ids,
          target: data.settings
            ? target(data.settings.profile)
            : { sets: 3, low: 8, high: 12, rest: 90, rir: 2 },
          minutes,
        }
      : undefined

  function moveId(id: string, to: number) {
    const idx = ids.indexOf(id)
    if (idx < 0 || to < 0 || to >= ids.length || idx === to) return
    const next = [...ids]
    next.splice(to, 0, ...next.splice(idx, 1))
    setIds(next)
  }

  function handleDragMove(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (draggingId !== id || !listRef.current) return
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-ex-id]"))
    const hit = rows.find((el) => {
      const r = el.getBoundingClientRect()
      return e.clientY >= r.top && e.clientY <= r.bottom
    })?.dataset.exId
    if (hit && hit !== id) {
      moveId(id, ids.indexOf(hit))
    }
  }

  return (
    <Modal title={plan?.title ?? "Свободная тренировка"} close={close}>
      {plan && plan.date !== today && !plan.calibration && (
        <small>
          Сегодня это дополнительная тренировка — исходная дата ({dateLabel(plan.date)}) останется без
          изменений. Чтобы перенести слот, нажмите «Перенести» на карточке.
        </small>
      )}
      {recovery && <small>{recovery}</small>}

      <div className="stack" style={{ gap: 6 }}>
        <div className="between">
          <b>Длительность сегодня</b>
          <strong>{minutes} мин</strong>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {[30, 45, 60, 75, 90].map((v) => (
            <button
              key={v}
              type="button"
              className={"chip " + (minutes === v ? "on" : "")}
              aria-pressed={minutes === v}
              onClick={() => setMinutes(v)}
            >
              {v} мин
            </button>
          ))}
          <button
            type="button"
            className="chip"
            aria-label="Минус 5 минут"
            onClick={() => setMinutes((m) => Math.max(15, m - 5))}
          >
            −5
          </button>
          <button
            type="button"
            className="chip"
            aria-label="Плюс 5 минут"
            onClick={() => setMinutes((m) => Math.min(180, m + 5))}
          >
            +5
          </button>
        </div>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <b>Самочувствие</b>
        <div className="optionTabs">
          {(
            [
              ["normal", "Обычное"],
              ["tired", "Усталость"],
              ["rest", "Боль / отдых"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={mode === k}
              onClick={() => setMode(k)}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "tired" && (
          <small>{fatiguePreview(data, today, effectivePlan)} Вес и повторы не повышаем.</small>
        )}
      </div>

      {mode === "rest" ? (
        <div className="stack" style={{ gap: 10 }}>
          <small>Если есть дискомфорт, лучше отдохнуть — серия по плану сохранится.</small>
          <div className="row wrap">
            {["Плечо", "Локоть", ...regions.slice(1), "Другая область"].map((area) => {
              const on = areas.includes(area)
              return (
                <button
                  key={area}
                  type="button"
                  className={"chip " + (on ? "dangerOn" : "")}
                  aria-pressed={on}
                  onClick={() =>
                    setAreas(on ? areas.filter((a) => a !== area) : [...areas, area])
                  }
                >
                  {area}
                </button>
              )
            })}
          </div>
          <button type="button" className="primary" onClick={onRestDay}>
            Отдохнуть сегодня
          </button>
          <small>День отдыха не прервёт серию и не собьёт программу.</small>
        </div>
      ) : (
        <>
          <div className="stack" style={{ gap: 8 }}>
            <div className="between">
              <b>Порядок упражнений · {ids.length}</b>
              <button type="button" className="link" onClick={() => setAdding(true)}>
                <Plus size={15} />
                Добавить
              </button>
            </div>
            {ids.length > 0 ? (
              <div className="stack" ref={listRef} style={{ gap: 6 }}>
                {ids.map((id, i) => {
                  const name = exercise(id).name
                  return (
                    <div
                      key={id}
                      data-ex-id={id}
                      className={"dragRow" + (draggingId === id ? " isDragging" : "")}
                    >
                      <button
                        type="button"
                        className="dragHandle"
                        aria-label={"Перетащить · " + name}
                        onPointerDown={(e) => {
                          e.preventDefault()
                          e.currentTarget.setPointerCapture(e.pointerId)
                          setDraggingId(id)
                        }}
                        onPointerMove={(e) => handleDragMove(e, id)}
                        onPointerUp={() => setDraggingId(null)}
                        onPointerCancel={() => setDraggingId(null)}
                      >
                        <GripVertical size={18} />
                      </button>
                      <span className="grow dragTitle">
                        <b>
                          {i + 1}. {name}
                        </b>
                      </span>
                      <div className="dragActions">
                        <button
                          type="button"
                          className="circle small"
                          disabled={i === 0}
                          aria-label={"Выше · " + name}
                          onClick={() => moveId(id, i - 1)}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="circle small"
                          disabled={i === ids.length - 1}
                          aria-label={"Ниже · " + name}
                          onClick={() => moveId(id, i + 1)}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="circle small"
                          disabled={i === ids.length - 1}
                          aria-label={"Отложить в конец · " + name}
                          title="Перенести в конец"
                          onClick={() => moveId(id, ids.length - 1)}
                        >
                          <ArrowDownToLine size={14} />
                        </button>
                        <button
                          type="button"
                          className="circle small danger"
                          aria-label={"Убрать · " + name}
                          onClick={() => setIds(ids.filter((x) => x !== id))}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <small>Упражнения можно добавить сейчас или прямо во время тренировки.</small>
            )}
          </div>
          <button
            type="button"
            className="primary"
            onClick={() => onStart(effectivePlan, mode === "tired", minutes)}
          >
            <Play fill="currentColor" size={17} />
            {mode === "tired" ? "Начать облегчённую" : "Начать тренировку"}
          </button>
        </>
      )}

      {adding && (
        <Modal title="Добавить упражнение" close={() => setAdding(false)}>
          <Library
            data={data}
            exclude={ids}
            choose={(newId) => {
              setIds([...ids, newId])
              setAdding(false)
            }}
          />
        </Modal>
      )}
    </Modal>
  )
}

export function Workouts({
  templates,
  editTemplate,
  plans,
  data,
  today,
  go,
  start,
  draft,
  configured,
  lockedUntilCalibration,
  reschedulePlan,
  discardDraft,
  finishDraft,
  cloudConnected = false,
  openCoachModal,
  coachBusy,
}: HomeProps & {
  templates: Template[]
  editTemplate: (t: Template) => void
  discardDraft: () => void
  finishDraft: () => void
  cloudConnected?: boolean
}) {
  const [details, show] = useState<Plan>()
  const [early, confirm] = useState<Plan>()
  const [rescheduleTarget, setRescheduleTarget] = useState<Plan | null>(null)
  const [moveDate, setMoveDate] = useState(today)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const missed = !lockedUntilCalibration ? missedRecentPlan(data, today) : undefined
  const calState = configured ? calibrationStatus(data, today) : undefined
  const showCalPart1 = Boolean(configured && calState && !calState.part1Done)
  const showCalPart2 = Boolean(
    configured && calState && calState.part1Done && calState.part2Required && !calState.part2Done,
  )
  const showGeneratePlan = Boolean(
    configured && calState?.readyForPlan && !data.settings?.activeCycle && openCoachModal,
  )

  const personal = templates
    .filter((t) => !t.date && !t.key.startsWith("plan:"))
    .map((t) => {
      const template = resolveTemplate(templates, t.key, today)!
      return { template, plan: asPlan(template, data, today) }
    })

  const cards: typeof personal = []
  if (!lockedUntilCalibration) {
    const seen = new Set<string>()
    for (const p of plans) {
      const key = planKey(p)
      if (
        p.date < today ||
        isPaused(data.settings, p.date) ||
        data.history.some((w) => w.planned === p.date) ||
        !p.ids.length ||
        seen.has(key)
      )
        continue
      seen.add(key)
      const template = resolveTemplate(templates, key, p.date)
      cards.push({
        template: template ?? fromPlan(p, data),
        plan: template ? asPlan(template, data, p.date, p) : p,
      })
    }
  }

  const draftStats = draft ? total(draft) : undefined
  const draftElapsed = draft ? elapsedWorkoutMs(draft) : 0
  const draftRem = draft ? remainingWorkoutMs(draft) : 0

  return (
    <div className="workoutList">
      {/* Unfinished workout lives here in "Тренировка", not on Home */}
      {draft && (
        <article className="trainingCard activeDraftCard">
          <div className="between">
            <small className="eyebrow">
              {draft.pausedAt ? (
                <>
                  <Pause size={13} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
                  {draft.calibration
                    ? `Калибровка (часть ${draft.calibrationPart ?? (draft.repeat ? 2 : 1)}) на паузе`
                    : "На паузе"}
                </>
              ) : draft.calibration ? (
                `Идёт калибровка (часть ${draft.calibrationPart ?? (draft.repeat ? 2 : 1)})`
              ) : (
                "Идёт тренировка"
              )}
            </small>
            <span className="badge">
              <Clock size={12} /> {clock(draftElapsed)}
              {draftRem > 0 ? " · ост. " + clock(draftRem) : ""}
            </span>
          </div>
          <strong>{draft.title}</strong>
          <small>
            {draft.items[draft.current ?? 0]
              ? exercise(draft.items[draft.current ?? 0].id).name + " · "
              : ""}
            Записано подходов: {draftStats?.sets ?? 0}
          </small>
          {draft.autoPaused && (
            <small>
              Таймер был автоматически поставлен на паузу после перерыва — время сохранено точно.
            </small>
          )}
          <button className="primary" onClick={() => go("active")}>
            <Play fill="currentColor" size={17} />
            Продолжить тренировку
          </button>
          <div className="cardPair">
            {draftStats && draftStats.sets > 0 ? (
              <button onClick={finishDraft}>Завершить и сохранить</button>
            ) : (
              <button onClick={() => go("active")}>Открыть экран</button>
            )}
            <button className="danger" onClick={() => setConfirmDiscard(true)}>
              Отменить
            </button>
          </div>
        </article>
      )}

      {/* Missed recent scheduled workout: 1-tap move to today or pick another day */}
      {missed && !draft && (
        <article className="trainingCard missedCard">
          <div className="between">
            <small className="eyebrow">Пропущено · {dateLabel(missed.date, true)}</small>
            <CalendarClock size={18} />
          </div>
          <button className="planName" onClick={() => show(missed)}>
            <strong>{missed.title}</strong>
            <PlanFacts plan={missed} />
          </button>
          <small>Не теряйте тренировку — перенесите её на сегодня или другой удобный день.</small>
          <button
            className="primary"
            onClick={() => {
              const orig = missed.originalDate ?? missed.date
              reschedulePlan(orig, today)
              start({ ...missed, date: today, originalDate: orig })
            }}
          >
            Провести сегодня
          </button>
          <button
            className="secondary"
            onClick={() => {
              setMoveDate(today)
              setRescheduleTarget(missed)
            }}
          >
            Перенести на другой день
          </button>
        </article>
      )}

      {/* Pre-calibration Part 1 (Upper body) with 2-3 selectable exercise options per slot */}
      {showCalPart1 && !draft && (
        <CalibrationSelectorCard
          part={1}
          data={data}
          today={today}
          hasDraft={false}
          cloudConnected={cloudConnected}
          onStart={(plan) => start(plan)}
          onPreview={(plan) => show(plan)}
        />
      )}

      {/* Calibration Part 2 (Lower body & Core; strictly excludes avoided muscles) */}
      {showCalPart2 && !draft && (
        <CalibrationSelectorCard
          part={2}
          data={data}
          today={today}
          hasDraft={false}
          cloudConnected={cloudConnected}
          onStart={(plan) => start(plan)}
          onPreview={(plan) => show(plan)}
        />
      )}

      {/* Ready to generate Cycle 1 monthly plan after calibration completion */}
      {showGeneratePlan && !draft && openCoachModal && (
        <article className="trainingCard">
          <small className="eyebrow">Калибровка готова · Шаг 2</small>
          <strong>Сформировать персональный план на месяц</strong>
          <small>
            На основе ваших результатов калибровки соберём 4-недельную программу с весами и плавной
            прогрессией.
          </small>
          <button
            className="primary"
            disabled={coachBusy}
            onClick={() => openCoachModal("initial")}
          >
            {coachBusy ? "Формируем план…" : "Сформировать программу на месяц"}
          </button>
        </article>
      )}

      {!lockedUntilCalibration && (
        <div className="planBar between wrap">
          <h2>Личный план</h2>
          <button className="secondary" onClick={() => go(configured ? "plan" : "setup")}>
            <CalendarDays />
            {configured ? "План на месяц" : "Составить план"}
          </button>
        </div>
      )}

      {[...cards, ...personal].map(({ template, plan }, idx) => {
        const isPrimaryCard = !draft && !missed && !showCalPart1 && !showCalPart2 && idx === 0 && cards.length > 0
        return (
          <article key={template.key + "-" + plan.date} className="trainingCard">
            <div className="between">
              <div>
                <small className="dayStamp">
                  {plan.unscheduled
                    ? "Своя тренировка"
                    : (plan.originalDate
                        ? "Перенесено"
                        : plan.date === today
                          ? "Сегодня"
                          : plan.date === add(today, 1)
                            ? "Завтра"
                            : "По плану") +
                      " · " +
                      dateLabel(plan.date, true)}
                </small>
                <Glyphs ids={plan.ids} />
              </div>
              <button
                className={isPrimaryCard ? "circle launch" : "circle launchSoft"}
                disabled={!plan.ids.length}
                aria-label={"Начать · " + plan.title}
                onClick={() => (plan.date > today && !plan.unscheduled ? confirm(plan) : start(plan))}
              >
                <Play fill="currentColor" />
              </button>
            </div>
            <button className="planName" onClick={() => show(plan)}>
              <strong>{plan.title}</strong>
              <PlanFacts plan={plan} />
            </button>
            {plan.ids.length < template.items.length && (
              <small>Исключены недоступные упражнения. Проверьте профиль и инвентарь.</small>
            )}
            <div className="cardPair">
              <button onClick={() => editTemplate(template)}>
                <Pencil />
                Изменить
              </button>
              {!plan.unscheduled ? (
                <button
                  onClick={() => {
                    setMoveDate(plan.date === today ? add(today, 1) : today)
                    setRescheduleTarget(plan)
                  }}
                >
                  <CalendarClock size={16} />
                  Перенести
                </button>
              ) : (
                <button onClick={() => show(plan)}>Упражнения</button>
              )}
            </div>
          </article>
        )
      })}

      <article className="trainingCard">
        <div className="between">
          <Glyphs ids={[]} />
          <button
            className="circle launchSoft"
            aria-label="Начать свободную тренировку"
            onClick={() => start()}
          >
            <Play fill="currentColor" />
          </button>
        </div>
        <div className="planName">
          <small>Вне расписания</small>
          <strong>Свободная тренировка</strong>
          <small>Добавляйте упражнения по ходу занятия</small>
        </div>
        <div className="cardPair">
          <button onClick={() => go("library")}>
            <BookOpen />
            Гайды
          </button>
          <button onClick={() => editTemplate({ key: "", title: "", items: [] })}>
            <Plus />
            Свой шаблон
          </button>
        </div>
      </article>

      {details && <PlanDetails plan={details} data={data} close={() => show(undefined)} />}

      {early && (
        <Modal title="Провести сегодня?" close={() => confirm(undefined)}>
          <p>
            {early.title} запланирована на {dateLabel(early.date, true)}. Вы можете перенести её на
            сегодня или провести как дополнительную.
          </p>
          <button
            className="primary"
            onClick={() => {
              const orig = early.originalDate ?? early.date
              reschedulePlan(orig, today)
              confirm(undefined)
              start({ ...early, date: today, originalDate: orig })
            }}
          >
            Перенести и начать сегодня
          </button>
          <button
            className="secondary"
            onClick={() => {
              confirm(undefined)
              start({ ...early, unscheduled: true })
            }}
          >
            Провести вне плана
          </button>
        </Modal>
      )}

      {rescheduleTarget && (
        <Modal title="Перенести тренировку" close={() => setRescheduleTarget(null)}>
          <p>
            <b>{rescheduleTarget.title}</b> ({dateLabel(rescheduleTarget.date, true)}). Выберите новый
            день — тренировка сохранит упражнения и статус плановой.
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
            Другая дата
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
        </Modal>
      )}

      {confirmDiscard && (
        <Modal title="Удалить черновик?" close={() => setConfirmDiscard(false)}>
          <p>Незавершённая тренировка будет удалена без сохранения в историю.</p>
          <button
            className="primary"
            style={{ background: "var(--color-ember)", borderColor: "var(--color-ember)" }}
            onClick={() => {
              setConfirmDiscard(false)
              discardDraft()
            }}
          >
            Удалить черновик
          </button>
          <button className="secondary" onClick={() => setConfirmDiscard(false)}>
            Отмена
          </button>
        </Modal>
      )}
    </div>
  )
}

function Parameters({
  spec,
  data,
  save,
  close,
}: {
  spec: Prescription
  data: Data
  save: (s: Prescription) => void
  close: () => void
}) {
  const station = data.settings?.stations?.find(
    (s) => s.id === spec.stationId && s.exercise === spec.id,
  )
  const [sets, setSets] = useState(String(spec.sets)),
    [rest, setRest] = useState(String(spec.rest)),
    [reps, setReps] = useState(String(spec.reps ?? "")),
    [kg, setKg] = useState(String(spec.kg ?? "").replace(".", ","))
  const [error, setError] = useState("")
  return (
    <Modal title="Параметры" close={close}>
      <h3>{exercise(spec.id).name}</h3>
      <label>
        Подходы
        <input inputMode="numeric" value={sets} onChange={(e) => setSets(e.target.value)} />
      </label>
      <label>
        Повторения
        <input
          placeholder="По программе"
          inputMode="numeric"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
        />
      </label>
      <label>
        {weightLabel({ id: spec.id, loadMode: station?.loadMode ?? defaultLoadMode(spec.id) })}
        <input
          placeholder="По истории или первому подходу"
          inputMode="decimal"
          value={kg}
          onChange={(e) => setKg(e.target.value)}
        />
      </label>
      {bodyweight(spec.id) && <small>Без отягощения укажите 0 кг.</small>}
      <label>
        Отдых, с<input inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} />
      </label>
      {error && <small role="alert">{error}</small>}
      <button
        className="primary"
        onClick={() => {
          const item = {
            ...spec,
            sets: Number(sets),
            rest: Number(rest),
            reps: reps ? Number(reps) : undefined,
            kg: kg ? numberOf(kg) : undefined,
          }
          if (
            ![sets, rest, reps || "1"].every((v) => /^\d+$/.test(v)) ||
            (kg && !/^\d{1,4}([.,]\d{1,3})?$/.test(kg)) ||
            !templateSchema.safeParse({ key: "", title: "x", items: [item] }).success
          ) {
            setError(
              "Укажите 1–12 подходов, 1–999 повторений, отдых 0–900 с и допустимый вес до 1500 кг.",
            )
            return
          }
          save(item)
        }}
      >
        Применить
      </button>
    </Modal>
  )
}

export function TemplateEditor({
  errorMessage,
  initial,
  data,
  today,
  close,
  commit,
  remove,
  cloudConnected = false,
}: {
  errorMessage: string
  initial: Template
  data: Data
  today: string
  close: () => void
  commit: (t: Template) => void
  remove: () => void
  cloudConnected?: boolean
}) {
  const [title, rename] = useState(initial.title),
    [items, setItems] = useState(initial.items)
  const [picker, pick] = useState<number>(),
    [index, settings] = useState<number>(),
    [action, ask] = useState(""),
    [error, warn] = useState("")
  const update = (i: number, item: Prescription) => {
    const rows = [...items]
    rows[i] = item
    setItems(rows)
  }
  function move(i: number, to: number) {
    const rows = [...items]
    rows.splice(to, 0, ...rows.splice(i, 1))
    setItems(rows)
  }
  function save(once = false) {
    commit({
      key: initial.key || crypto.randomUUID(),
      title: title.trim(),
      items,
      date: once ? today : undefined,
    })
  }
  return (
    <Modal title={initial.key ? "Изменить тренировку" : "Своя тренировка"} close={close}>
      <input
        aria-label="Название"
        placeholder="Название"
        maxLength={60}
        value={title}
        onChange={(e) => rename(e.target.value)}
      />
      {items.map((x, i) => {
        const name = exercise(x.id).name
        return (
          <div className="editorRow" key={x.id}>
            <button
              className="exerciseRow"
              onClick={() => settings(i)}
              aria-label={"Параметры · " + name}
            >
              <Glyphs ids={[x.id]} />
              <span className="grow">
                <b>{name}</b>
                <small>
                  {x.sets} подх. · {x.reps ? x.reps + " повт." : "по программе"}
                  {x.kg !== undefined ? " · " + String(x.kg).replace(".", ",") + " кг" : ""} · {x.rest}{" "}
                  с
                </small>
              </span>
              <ChevronRight />
            </button>
            {!canUse(data, x.id) && <small className="danger">Недоступно по профилю</small>}
            <div className="between">
              <button disabled={!i} aria-label={"Раньше · " + name} onClick={() => move(i, i - 1)}>
                <ArrowUp />
              </button>
              <button
                disabled={i === items.length - 1}
                aria-label={"Позже · " + name}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </button>
              <button onClick={() => pick(i)}>
                <ArrowLeftRight />
                Заменить
              </button>
              <button
                className="danger"
                aria-label={"Удалить · " + name}
                onClick={() => setItems(items.filter((_, j) => i !== j))}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        )
      })}
      <button className="secondary" onClick={() => pick(items.length)}>
        <Plus />
        Упражнение
      </button>
      {(error || errorMessage) && <small role="alert">{error || errorMessage}</small>}
      <small>
        {cloudConnected
          ? "Шаблоны синхронизируются с вашим аккаунтом. Указанный вес станет вашей целью при обычной нагрузке."
          : "Шаблоны хранятся только в этом браузере. Указанный вес станет вашей целью при обычной нагрузке."}
      </small>
      <button
        className="primary"
        onClick={() => {
          if (!title.trim() || !items.length) return warn("Укажите название и добавьте упражнение.")
          if (items.some((x) => !canUse(data, x.id))) return warn("Замените недоступные упражнения.")
          if (initial.key) ask("save")
          else save()
        }}
      >
        Сохранить
      </button>
      {initial.key && !initial.key.startsWith("plan:") && (
        <button className="link danger" onClick={() => ask("delete")}>
          Удалить шаблон
        </button>
      )}
      {picker !== undefined && (
        <Modal title="Упражнения" close={() => pick(undefined)}>
          <Library
            data={data}
            exclude={items.map((x) => x.id)}
            choose={(id) => {
              const t = data.settings ? target(data.settings.profile) : { sets: 3, rest: 90 }
              update(picker, {
                id,
                sets: t.sets,
                rest: t.rest,
                stationId: data.settings?.defaultStations?.[id],
              })
              pick(undefined)
            }}
          />
        </Modal>
      )}
      {index !== undefined && (
        <Parameters
          data={data}
          spec={items[index]}
          close={() => settings(undefined)}
          save={(item) => {
            update(index, item)
            settings(undefined)
          }}
        />
      )}
      {action && (
        <Modal title={action === "delete" ? "Удалить шаблон?" : "Как сохранить?"} close={() => ask("")}>
          {errorMessage && <small role="alert">{errorMessage}</small>}
          {action === "delete" ? (
            <button className="secondary danger" onClick={remove}>
              Удалить
            </button>
          ) : (
            <>
              <button className="primary" onClick={() => save(true)}>
                Только сегодня
              </button>
              <button className="secondary" onClick={() => save()}>
                Изменить шаблон
              </button>
            </>
          )}
          <button className="link" onClick={() => ask("")}>
            Отмена
          </button>
        </Modal>
      )}
    </Modal>
  )
}
