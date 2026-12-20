import { useEffect, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ChevronDown,
  Info,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Timer,
  Trash2,
  Undo2,
} from "lucide-react"
import { Mentor } from "./Mentor"
import { SetCard, SetTable, ResultSheet, Feedback, score } from "./SetPanel"
import { bodyweight, exercise, muscles, gear } from "@/lib/catalog"
import {
  clock,
  type Data,
  type LoadMode,
  type Movement,
  type RepSet,
  type Station,
  type Workout,
} from "@/lib/model"
import { recoveryReason, target } from "@/lib/program"
import {
  defaultLoadMode,
  effectiveLoadMode,
  elapsedWorkoutMs,
  elapsedSetMs,
  nextSetOffset,
  goalFor,
  lightMovement,
  loadModeLabels,
  movement,
  newSet,
  pauseWorkout,
  resizeWorkingSets,
  resolveStationLabel,
  resumeWorkout,
  switchMovementStation,
  total,
  undoCompletedSet,
  validEntry,
  working,
  workingBase,
} from "@/lib/training"
import {
  Details,
  ExRow,
  Illustration,
  Library,
  Modal,
  VolumeInfo,
  alternatives,
  swapReason,
} from "./Shared"

export function Active({
  w,
  data,
  save,
  saveStations,
  finish,
  back,
}: {
  w: Workout
  data: Data
  save: (w?: Workout) => void
  saveStations: (stations: Station[], defaultStations?: Record<string, string>) => void
  finish: () => void
  back: () => void
}) {
  const idx = Math.min(w.current ?? 0, Math.max(0, w.items.length - 1))
  const [guardRest, guard] = useState(false)
  useEffect(() => {
    if (!guardRest) return
    const timer = setTimeout(() => guard(false), 350)
    return () => clearTimeout(timer)
  }, [guardRest])
  const [popup, open] = useState(""),
    [now, tick] = useState(() => Date.now()),
    [newStationLabel, setNewStationLabel] = useState(""),
    [newStationMode, setNewStationMode] = useState<LoadMode>("total"),
    [newStationStep, setNewStationStep] = useState("2.5"),
    [renameValue, setRenameValue] = useState(""),
    frame = useRef<HTMLDivElement>(null),
    lock = useRef(-Infinity)

  const m = w.items[idx],
    e = m && exercise(m.id)
  const recovery = recoveryReason(data, w.date)
  const extraTarget = data.settings
    ? target(data.settings.profile, w.calibration || !!recovery)
    : { sets: 3, low: 8, high: 12, rest: 90, rir: 2 }
  const stats = total(w),
    count = w.items.reduce((n, x) => n + x.sets.length, 0)
  const isPausedSession = w.pausedAt !== undefined

  useEffect(() => {
    const refresh = () => tick(Date.now())
    const timer = setInterval(refresh, 500)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])

  const update = (part: Partial<Workout>) => save({ ...w, ...part })
  const edit = (part: Partial<Movement>, other: Partial<Workout> = {}) =>
    update({ items: w.items.map((x, i) => (i === idx ? { ...m, ...part } : x)), ...other })

  function navigate(i: number, part: Partial<Workout> = {}) {
    update({
      entry: undefined,
      stopwatch: undefined,
      setOffset: i === idx && !part.items ? w.setOffset : nextSetOffset(w, part.restEnd ?? w.restEnd),
      ...part,
      current: i,
    })
    open("")
    document.querySelector(".workspace")?.scrollTo(0, 0)
    window.scrollTo(0, 0)
  }

  function reorder(to: number) {
    const items = [...w.items]
    items.splice(to, 0, ...items.splice(idx, 1))
    navigate(to, { items })
  }

  function restricted(x: Movement) {
    const ex = exercise(x.id)
    return (
      x.pain ||
      data.settings?.blocked?.includes(x.id) ||
      [ex.main, ...ex.secondary].some((g) => data.settings?.profile.avoid.includes(g))
    )
  }

  const stopped = m && restricted(m)
  const swaps =
    popup === "replace"
      ? alternatives(
          data,
          m.id,
          w.items.map((x) => x.id),
          w.light,
        )
      : []

  const rest = isPausedSession ? (w.restPausedMs ?? 0) : w.restEnd - now
  const pending = m && !stopped ? m.sets.findIndex((s) => !s.done) : -1
  const entry = w.entry?.id === m?.id ? w.entry : undefined
  const selected = entry?.index ?? -1
  const value =
    entry && m?.sets[selected]
      ? {
          ...m.sets[selected],
          kg: entry.kg,
          reps: entry.reps,
          rir: entry.rir ?? m.sets[selected].rir,
          effort: entry.effort ?? m.sets[selected].effort,
        }
      : undefined
  const pendingSet = m?.sets[pending]
  const prepared = pendingSet && validEntry(m, pendingSet)
  const cooling = rest > 0 && !!m && !stopped
  const recent = w.resting?.id === m?.id ? w.resting?.index : undefined
  const previousIndex =
    recent !== undefined && m?.sets[recent]?.done
      ? recent
      : (m?.sets.findLastIndex((s) => s.done) ?? -1)
  const previous = cooling && w.resting && recent === undefined ? undefined : m?.sets[previousIndex]
  const workNumber = (i: number) => m.sets.slice(0, i + 1).filter((s) => !s.warmup).length
  const stationLabel = m ? resolveStationLabel(data, m) : ""
  const stationsForMove = m ? (data.settings?.stations ?? []).filter((s) => s.exercise === m.id) : []

  function input(i: number) {
    if (stopped || isPausedSession || !m.sets[i] || (!m.sets[i].done && (i !== pending || cooling)))
      return
    const { kg, reps } = m.sets[i]
    update({ entry: { id: m.id, index: i, kg, reps } })
  }

  function record(i: number, result: RepSet) {
    const original = m.sets[i]
    if (!original || stopped || isPausedSession || !validEntry(m, result)) return
    if (!original.done && (cooling || pending !== i || performance.now() - lock.current < 350)) return
    const sets = [...m.sets]
    const changed = original.kg !== result.kg || original.reps !== result.reps
    sets[i] = {
      ...result,
      done: true,
      ...(!original.done ? { durationMs: elapsedSetMs(w, Date.now()) } : {}),
      ...(original.done && changed ? { rir: "", effort: "" } : {}),
    }
    const output = { sets, stable: original.done && !changed ? m.stable : false }
    if (original.done) {
      if (changed && !original.warmup) {
        const following = sets.findIndex((s, j) => j > i && !s.done && !s.warmup)
        if (following >= 0) {
          const next = sets[following],
            g = goalFor(m, next)
          if (g?.kg === undefined && next.kg === original.kg && next.reps === original.reps) {
            sets[following] = { ...next, kg: result.kg, reps: result.reps }
          }
        }
      }
      edit(output, { entry: undefined })
      return
    }
    lock.current = performance.now()
    guard(true)
    // Bring the timer (or the next set) back into reach after scrolling to the input.
    window.scrollTo(0, 0)
    const following = sets.findIndex((s, j) => j > i && !s.done && !s.warmup)
    if (!original.warmup && following >= 0) {
      const next = sets[following],
        g = goalFor(m, next)
      if (!next.kg && (!next.reps || next.reps === String(g?.reps)) && g?.kg === undefined) {
        const base = workingBase({ ...m, sets }, sets[i])
        sets[following] = {
          ...next,
          kg:
            base === undefined
              ? ""
              : base === Number(result.kg.replace(",", "."))
                ? result.kg
                : String(base),
          reps: result.reps,
        }
      }
    }
    const at = Date.now()
    tick(at)
    const seconds = w.autoRest === false ? 0 : m.target.rest
    edit(output, {
      setOffset: elapsedWorkoutMs(w, at) + seconds * 1000,
      stopwatch: undefined,
      restEnd: seconds ? at + seconds * 1000 : 0,
      entry: undefined,
      resting: { id: m.id, index: i },
    })
  }

  function undoLast() {
    if (previousIndex < 0 || !m?.sets[previousIndex]?.done) return
    const updated = undoCompletedSet(m, previousIndex)
    edit(
      { sets: updated.sets, stable: updated.stable },
      { restEnd: 0, resting: undefined, setOffset: elapsedWorkoutMs(w), stopwatch: undefined },
    )
  }

  function skipPendingSet() {
    if (pending < 0) return
    if (m.sets.every((s) => !s.done) || m.sets.filter((s) => !s.done).length === 1) {
      if (next >= 0) navigate(next)
      else open("end")
      return
    }
    const sets = m.sets.filter((_, i) => i !== pending)
    edit({ sets, stable: false })
  }

  const workCount = m?.sets.filter((s) => !s.warmup).length ?? 0
  function resizeSets(n: number) {
    edit({ sets: resizeWorkingSets(m, n), stable: false })
  }

  useEffect(() => {
    const viewport = window.visualViewport
    const root = frame.current
    if (!viewport || !root) return
    const fit = () => {
      if (viewport.scale !== 1) return
      root.style.setProperty("--visible-height", viewport.height + "px")
      root.style.setProperty(
        "--keyboard",
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px",
      )
      root.style.setProperty("--visual-top", viewport.offsetTop + "px")
      const el = document.activeElement
      if (el instanceof HTMLInputElement && root.contains(el)) el.scrollIntoView({ block: "nearest" })
    }
    fit()
    viewport.addEventListener("resize", fit)
    viewport.addEventListener("scroll", fit)
    return () => {
      viewport.removeEventListener("resize", fit)
      viewport.removeEventListener("scroll", fit)
    }
  }, [])

  const unfinished = (x: Movement) => !restricted(x) && x.sets.some((s) => !s.done)
  const after = w.items.findIndex((x, i) => i > idx && unfinished(x))
  const next = after >= 0 ? after : w.items.findIndex((x, i) => i < idx && unfinished(x))
  const complete = w.items.filter((x) => x.sets.length && x.sets.every((s) => s.done)).length
  const elapsed = elapsedWorkoutMs(w, now)
  const swStart = w.stopwatch?.offset
  const swCurrent =
    (w.stopwatch?.elapsed ?? 0) + (swStart !== undefined ? Math.max(0, elapsed - swStart) : 0)
  function changeRest(end: number) {
    update({ restEnd: end, setOffset: nextSetOffset(w, end) })
  }
  function togglePause() {
    const at = Date.now()
    tick(at)
    save(isPausedSession ? resumeWorkout(w, at) : pauseWorkout(w, at))
    open(isPausedSession ? "" : "controls")
  }

  const restFraction = cooling ? Math.min(1, rest / Math.max(1, m.target.rest * 1000)) : 0
  const restTime = clock(Math.ceil(Math.max(0, rest) / 1000) * 1000)
  const restDigits = useRef<HTMLElement>(null)
  const [showMiniRest, setShowMiniRest] = useState(false)
  useEffect(() => {
    const digits = restDigits.current
    if (!cooling || !digits || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(
      ([entry]) => setShowMiniRest(entry.intersectionRatio < 0.8),
      { threshold: 0.8, rootMargin: "0px 0px -96px 0px" },
    )
    observer.observe(digits)
    return () => observer.disconnect()
  }, [cooling])

  const countdown = cooling ? (
    <span className="miniRest" role="timer" aria-label={"Осталось отдыха " + restTime}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" opacity=".25" />
        <circle cx="12" cy="12" r="10" pathLength="100" strokeDasharray={100 * restFraction + " 100"} />
      </svg>
      {restTime}
    </span>
  ) : undefined
  const finishInDock = !isPausedSession && !cooling && !pendingSet && next < 0 && stats.sets > 0 && !!m

  return (
    <div ref={frame} className="stack active">
      <div className="between sessionTop">
        <button onClick={back} className="circle" aria-label="Свернуть">
          <ChevronDown />
        </button>
        {m && (
          <button className="link" onClick={() => open("order")}>
            Упражнение {idx + 1} из {w.items.length}
          </button>
        )}
        {m ? (
          <button
            className="circle techniqueButton"
            aria-label="Инструкция"
            title="Техника"
            onClick={() => open("mentor")}
          >
            ?
          </button>
        ) : (
          <b>Тренировка</b>
        )}
      </div>
      {isPausedSession && popup !== "controls" && (
        <div className="noticeBox" role="status">
          Занятие на паузе
        </div>
      )}

      <div className="workspace" inert={isPausedSession}>
        <aside className="queue panel content">
          <div className="between">
            <h2>Упражнения</h2>
            <small>
              {complete} / {w.items.length}
            </small>
          </div>
          {w.items.map((item, i) => (
            <button
              key={item.id + "-" + (item.stationId ?? i)}
              className="item"
              aria-current={idx === i ? "step" : undefined}
              onClick={() => navigate(i)}
            >
              <Illustration id={item.id} />
              <span className="grow">
                <b>{exercise(item.id).name}</b>
                <small>
                  {item.stationLabel ? resolveStationLabel(data, item) + " · " : ""}
                  {item.pain
                    ? "Остановлено"
                    : item.sets.filter((x) => x.done).length + " из " + item.sets.length + " подх."}
                </small>
              </span>
              {idx === i && <ChevronRight size={16} />}
            </button>
          ))}
          <div className="between sessionVolume">
            <small className="row" style={{ gap: 4 }}>
              Объём
              <VolumeInfo />
            </small>
            <b>{stats.volume.toLocaleString("ru-RU")} кг</b>
          </div>
        </aside>

        <div className="stack">
          {w.light && <small>Облегчённый день · сохраняйте запас, без прибавки.</small>}

          {!m && (
            <div className="empty panel">
              <h2>Свободная тренировка</h2>
              <p>Добавьте первое упражнение из каталога.</p>
              <button className="primary" onClick={() => open("add")}>
                <Plus />
                Добавить упражнение
              </button>
            </div>
          )}

          {m && (
            <section className="coach" key={m.id + "-" + (m.stationId ?? idx)}>
              <div className="coachHeader">
                <button
                  className="exerciseVisual"
                  aria-label="Увеличить иллюстрацию и посмотреть оборудование"
                  onClick={() => open("mentor")}
                >
                  <Illustration id={m.id} />
                </button>
                <button className="row text-left" onClick={() => open("details")}>
                  <span className="grow">
                    <b>{e.name}</b>
                    <small>
                      {e.equipment.map((i) => gear[i]).join(" · ") || muscles[e.main]} · запас{" "}
                      {m.target.rir} <Info size={13} />
                    </small>
                  </span>
                </button>
                <button
                  className="circle"
                  aria-label="Параметры упражнения"
                  onClick={() => open("settings")}
                >
                  <Ellipsis />
                </button>
              </div>

              <div className="stationRow">
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setNewStationMode(
                      effectiveLoadMode(m) === "unknown"
                        ? defaultLoadMode(m.id)
                        : (effectiveLoadMode(m) as LoadMode),
                    )
                    setNewStationStep(String(m.kgStep ?? 2.5))
                    setRenameValue(stationLabel)
                    open("station")
                  }}
                >
                  <MapPin size={14} />
                  {stationLabel ? stationLabel : "Общая станция"}
                </button>

                {!finishInDock && (
                  <button className="link" onClick={() => open("end")}>
                    Завершить
                  </button>
                )}
              </div>

              {stopped ? (
                <div className="alertBox" role="alert">
                  Упражнение остановлено из-за ограничения. Повышение веса заблокировано.
                </div>
              ) : cooling ? (
                <div className="setCard resting" inert={isPausedSession}>
                  <div className="restDisc">
                    <svg viewBox="0 0 220 220" aria-hidden="true">
                      <circle cx="110" cy="110" r="99" stroke="var(--ix-edge)" />
                      <circle
                        cx="110"
                        cy="110"
                        r="99"
                        pathLength="100"
                        stroke="var(--ix-accent)"
                        strokeLinecap="round"
                        transform="rotate(-90 110 110)"
                        strokeDasharray={100 * restFraction + " 100"}
                      />
                    </svg>
                    <span className="cue">Отдых между подходами</span>
                    <strong className="loadDigits" role="timer" ref={restDigits}>
                      {restTime}
                    </strong>
                  </div>
                  <div className="row">
                    <button
                      className="chip"
                      onClick={() => changeRest(Math.max(Date.now(), w.restEnd - 15000))}
                    >
                      −15 с
                    </button>
                    <button className="chip" onClick={() => changeRest(w.restEnd + 15000)}>
                      +15 с
                    </button>
                  </div>
                  <small>
                    {pendingSet
                      ? "Далее · " +
                        (pendingSet.warmup ? "Разминка" : "Подход " + workNumber(pending)) +
                        (prepared ? " · " + score(pendingSet) : " · укажите вес")
                      : next >= 0
                        ? "Далее · " + exercise(w.items[next].id).name
                        : "Упражнение завершено"}
                  </small>
                  {previous?.done && (
                    <div className="row wrap" style={{ justifyContent: "center" }}>
                      <button className="outline" onClick={() => input(previousIndex)}>
                        Исправить · {score(previous)}
                      </button>
                      <button className="link danger" onClick={undoLast}>
                        <Undo2 size={15} />
                        Отменить
                      </button>
                    </div>
                  )}
                </div>
              ) : pendingSet ? (
                <SetCard m={m} index={pending} />
              ) : (
                <div className="setCard exerciseTotal">
                  <span className="cue">Рабочие подходы</span>
                  <strong className="loadDigits">
                    {m.sets.filter(working).length}
                    <em>из {workCount}</em>
                  </strong>
                  <span>Объём · {total({ ...w, items: [m] }).volume.toLocaleString("ru-RU")} кг</span>
                  {previous?.done && (
                    <div className="row wrap" style={{ justifyContent: "center" }}>
                      <button className="outline" onClick={() => input(previousIndex)}>
                        Исправить последний
                      </button>
                      <button className="link danger" onClick={undoLast}>
                        <Undo2 size={15} />
                        Отменить
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!stopped && previous?.done && !previous.warmup && (cooling || !pendingSet) && (
                <>
                  <small>Как прошёл подход {workNumber(previousIndex)}?</small>
                  <Feedback
                    s={previous}
                    index={workNumber(previousIndex) - 1}
                    change={(patch) =>
                      edit({
                        sets: m.sets.map((s, i) => (i === previousIndex ? { ...s, ...patch } : s)),
                      })
                    }
                  />
                </>
              )}

              {!stopped && (
                <div className="coachLinks">
                  {!cooling && pendingSet && (
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="chip"
                        aria-label="Секундомер подхода"
                        onClick={() => {
                          update({
                            stopwatch:
                              swStart === undefined
                                ? { elapsed: swCurrent, offset: elapsedWorkoutMs(w) }
                                : { elapsed: swCurrent },
                          })
                        }}
                      >
                        <Timer size={14} />
                        {swCurrent > 0 || swStart !== undefined ? clock(swCurrent) : "Секундомер"}
                      </button>
                      {swCurrent > 0 && (
                        <button
                          type="button"
                          className="circle small"
                          aria-label="Сбросить секундомер"
                          onClick={() => {
                            update({ stopwatch: undefined })
                          }}
                        >
                          <RotateCcw size={13} />
                        </button>
                      )}
                    </div>
                  )}

                  <button className="link" onClick={() => open("replace")}>
                    Заменить
                  </button>
                  <button className="link danger" onClick={() => open("pain")}>
                    <ShieldAlert size={15} />
                    Боль · остановить
                  </button>
                </div>
              )}

              <div className="between exerciseNav">
                <button
                  className="circle"
                  disabled={!idx}
                  onClick={() => navigate(idx - 1)}
                  aria-label="Предыдущее упражнение"
                >
                  <ChevronLeft />
                </button>
                <button className="link" onClick={() => open("order")}>
                  Сменить упражнение
                </button>
                <button
                  aria-label="Следующее упражнение"
                  className="circle"
                  disabled={idx === w.items.length - 1}
                  onClick={() => navigate(idx + 1)}
                >
                  <ChevronRight />
                </button>
              </div>

              <SetTable m={m} index={pending} edit={input} />

              {!stopped && m.sets.some(working) && (
                <label className="row stableCheck">
                  <input
                    type="checkbox"
                    checked={m.stable}
                    onChange={(ev) => edit({ stable: ev.target.checked })}
                  />
                  <span>Техника стабильна во всех подходах</span>
                </label>
              )}
            </section>
          )}

          <div className="row wrap sessionTools">
            {m && (
              <button className="secondary grow" onClick={() => open("order")}>
                Список и порядок
              </button>
            )}
            <button className="secondary grow" onClick={() => open("add")}>
              <Plus />
              Добавить упражнение
            </button>
          </div>
          <button className="link" style={{ alignSelf: "center" }} onClick={() => open("cancel")}>
            Отменить тренировку
          </button>
        </div>
      </div>

      <div className="sessionDock">
        {m &&
          !isPausedSession &&
          (cooling ? (
            <button
              className="primary"
              aria-label="Пропустить отдых"
              disabled={guardRest}
              onClick={() => {
                lock.current = -Infinity
                window.scrollTo(0, 0)
                changeRest(0)
              }}
            >
              Пропустить отдых
              {showMiniRest && countdown}
            </button>
          ) : pendingSet ? (
            <>
              <button
                className="primary"
                aria-label={prepared ? "Выполнил " + score(pendingSet) : undefined}
                onClick={() => (prepared ? record(pending, pendingSet) : input(pending))}
              >
                {prepared ? (
                  <>
                    <Check />
                    Выполнил <span>{score(pendingSet)}</span>
                  </>
                ) : (
                  "Указать результат"
                )}
              </button>
              <div className="dockSecondary">
                {prepared ? (
                  <button className="link" onClick={() => input(pending)}>
                    Другой результат
                  </button>
                ) : (
                  <button className="link" onClick={skipPendingSet}>
                    Пропустить замер
                  </button>
                )}
                {previous?.done && (
                  <button className="link" onClick={undoLast}>
                    Отменить прошлый
                  </button>
                )}
              </div>
            </>
          ) : next >= 0 ? (
            <button className="primary" onClick={() => navigate(next)}>
              Следующее: {exercise(w.items[next].id).name}
              <ChevronRight />
            </button>
          ) : finishInDock ? (
            <button className="primary" onClick={() => open("end")}>
              Завершить
              <Check />
            </button>
          ) : null)}
        <div className="sessionClock glass">
          <button
            className="circle"
            aria-label={
              popup === "controls" ? "Таймер" : isPausedSession ? "Продолжить занятие" : "Пауза занятия"
            }
            onClick={togglePause}
          >
            {isPausedSession ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
          </button>
          <button aria-label="Управление тренировкой" onClick={() => open("controls")}>
            {clock(elapsed)}
          </button>
          <button className="circle" aria-label="Действия" onClick={() => open("controls")}>
            <Ellipsis />
          </button>
        </div>
        <small>
          {isPausedSession
            ? "Пауза"
            : cooling
              ? "Отдых · " + restTime
              : pendingSet
                ? "Время подхода · " + clock(elapsedSetMs(w, now))
                : w.title}
        </small>
      </div>
      {popup === "controls" && (
        <Modal title={isPausedSession ? "Занятие на паузе" : "Тренировка"} close={() => open("")}>
          <div className="controlsTime">{clock(elapsed)}</div>
          {cooling && <small className="text-center">Осталось отдыха · {restTime}</small>}
          <button className="primary" onClick={togglePause}>
            {isPausedSession ? <Play /> : <Pause />}
            {isPausedSession ? "Продолжить занятие" : "Пауза занятия"}
          </button>
          <button className="secondary" onClick={back}>
            <ChevronDown />
            Свернуть
          </button>
          <button className="secondary danger" onClick={() => open("end")}>
            Завершить тренировку
          </button>
          <button className="link danger" onClick={() => open("cancel")}>
            Отменить тренировку
          </button>
        </Modal>
      )}

      {entry && value && !stopped && (
        <ResultSheet
          m={m}
          index={selected}
          value={value}
          change={(patch) => update({ entry: { ...entry, ...patch } })}
          close={() => update({ entry: undefined })}
          submit={() => record(selected, value)}
          remove={() => {
            update({ entry: undefined })
            open("drop" + selected)
          }}
        />
      )}

      {popup === "station" && m && (
        <Modal title="Станция и учёт веса" close={() => open("")}>
          <small>
            Разные тренажёры с разными шкалами хранят разную историю. Смена станции не переносит вес
            молча.
          </small>
          <button
            className={"option " + (!m.stationId ? "on" : "")}
            onClick={() => {
              const res = switchMovementStation(data, w, idx, { stationId: undefined })
              navigate(res.nextIndex, { items: res.items, restEnd: 0 })
            }}
          >
            Общая станция (по умолчанию)
          </button>
          {stationsForMove.map((st) => (
            <button
              key={st.id}
              className={"option " + (m.stationId === st.id ? "on" : "")}
              onClick={() => {
                const res = switchMovementStation(data, w, idx, { stationId: st.id })
                navigate(res.nextIndex, { items: res.items, restEnd: 0 })
              }}
            >
              <span>
                <b>{st.label}</b>
                <small>
                  {st.loadMode
                    ? loadModeLabels[st.loadMode]
                    : loadModeLabels[defaultLoadMode(st.exercise)]}
                  {st.kgStep ? " · шаг " + String(st.kgStep).replace(".", ",") + " кг" : ""}
                </small>
              </span>
              {m.stationId === st.id && <Check />}
            </button>
          ))}

          {m.stationId && (
            <div
              className="stack"
              style={{ gap: 6, borderTop: "1px solid var(--color-hairline)", paddingTop: 10 }}
            >
              <label>
                Переименовать текущую станцию
                <input
                  maxLength={60}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                />
              </label>
              <button
                className="outline"
                disabled={!renameValue.trim()}
                onClick={() => {
                  const nextStations = (data.settings?.stations ?? []).map((st) =>
                    st.id === m.stationId ? { ...st, label: renameValue.trim() } : st,
                  )
                  saveStations(nextStations)
                  edit({ stationLabel: renameValue.trim() })
                  open("")
                }}
              >
                Сохранить новое название
              </button>
            </div>
          )}

          <div
            className="stack"
            style={{ gap: 8, borderTop: "1px solid var(--color-hairline)", paddingTop: 10 }}
          >
            <h3>Добавить станцию</h3>
            <label>
              Номер или название (например, Тренажёр №4)
              <input
                maxLength={60}
                value={newStationLabel}
                placeholder="Тренажёр №4"
                onChange={(e) => setNewStationLabel(e.target.value)}
              />
            </label>
            <label>
              Способ учёта веса
              <select
                value={newStationMode}
                onChange={(e) => setNewStationMode(e.target.value as LoadMode)}
              >
                {(Object.keys(loadModeLabels) as LoadMode[]).map((k) => (
                  <option key={k} value={k}>
                    {loadModeLabels[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Шаг веса, кг
              <select value={newStationStep} onChange={(e) => setNewStationStep(e.target.value)}>
                {[0.5, 1, 1.25, 2, 2.5, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {String(n).replace(".", ",")}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={!newStationLabel.trim()}
              onClick={() => {
                const id = "st-" + Date.now().toString(36)
                const created: Station = {
                  id,
                  exercise: m.id,
                  label: newStationLabel.trim(),
                  loadMode: newStationMode,
                  kgStep: Number(newStationStep),
                }
                const nextStations = [...(data.settings?.stations ?? []), created]
                saveStations(nextStations)
                const res = switchMovementStation(
                  {
                    ...data,
                    settings: data.settings ? { ...data.settings, stations: nextStations } : undefined,
                  },
                  w,
                  idx,
                  {
                    stationId: id,
                    stationLabel: created.label,
                    loadMode: created.loadMode,
                    kgStep: created.kgStep,
                  },
                )
                setNewStationLabel("")
                navigate(res.nextIndex, { items: res.items, restEnd: 0 })
              }}
            >
              Создать и переключиться
            </button>
          </div>
        </Modal>
      )}

      {popup === "settings" && (
        <Modal title="Параметры упражнения" close={() => open("")}>
          {!stopped && (
            <>
              <div className="between">
                <b>Рабочих подходов сегодня</b>
                <span>{workCount}</span>
              </div>
              <div className="row wrap">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    className={"chip " + (n === workCount ? "on" : "")}
                    disabled={n < m.sets.filter(working).length}
                    onClick={() => resizeSets(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button
                className="secondary"
                onClick={() => {
                  resizeSets(workCount + 1)
                  open("")
                }}
              >
                Добавить рабочий подход
              </button>
              <button
                className="secondary"
                onClick={() => {
                  const sets = [...m.sets]
                  sets.splice(pending < 0 ? sets.length : pending, 0, {
                    ...newSet(undefined, bodyweight(m.id) ? 0 : undefined),
                    warmup: true,
                    reps: String(m.target.low),
                  })
                  edit({ sets })
                  open("")
                }}
              >
                Добавить разминку
              </button>
              <label className="between">
                Шаг веса, кг
                <select
                  style={{ width: 120 }}
                  value={m.kgStep ?? 1}
                  onChange={(ev) => edit({ kgStep: Number(ev.target.value) })}
                >
                  {[0.25, 0.5, 1, 1.25, 2, 2.5, 5, 10].map((n) => (
                    <option key={n} value={n}>
                      {String(n).replace(".", ",")}
                    </option>
                  ))}
                </select>
              </label>
              {pendingSet && (
                <button
                  className="link"
                  onClick={() => {
                    const j = m.sets.findLastIndex((s) => !s.done)
                    edit({ sets: m.sets.filter((_, i) => i !== j), stable: false })
                    open("")
                  }}
                >
                  Удалить незавершённый подход
                </button>
              )}
            </>
          )}
          <button className="secondary" onClick={() => open("rest")}>
            <Timer />
            Отдых между подходами ·{" "}
            {w.autoRest === false || !m.target.rest ? "выкл." : m.target.rest + " с"}
          </button>
          <small>
            {w.title} · записано {stats.sets} из {count}
          </small>
        </Modal>
      )}

      {popup === "mentor" && m && (
        <Mentor
          key={m.id}
          id={m.id}
          m={m}
          settings={data.settings}
          station={stationLabel}
          countdown={countdown}
          alternatives={alternatives(
            data,
            m.id,
            w.items.map((x) => x.id),
            w.light,
          ).map((x) => x.name)}
          close={() => open("")}
        />
      )}

      {popup === "details" && (
        <Details
          movement={m}
          light={w.light}
          exclude={w.items.map((x) => x.id)}
          data={data}
          id={m.id}
          target={m.target}
          close={() => open("")}
        />
      )}

      {popup === "replace" && (
        <Modal title="Заменить упражнение" close={() => open("")}>
          <p>Только сегодня · {e.name}</p>
          {m.sets.some((s) => s.done) ? (
            <small>
              Записанные подходы останутся у исходного упражнения. Замена появится сразу после него.
            </small>
          ) : (
            <small>Незаписанные значения будут очищены.</small>
          )}
          {swaps.map((a) => (
            <ExRow
              id={a.id}
              note={swapReason(m.id, a.id)}
              key={a.id}
              click={() => {
                const items = [...w.items]
                const keep = m.sets.some((s) => s.done)
                if (keep) items[idx] = { ...m, sets: m.sets.filter((s) => s.done) }
                const to = keep ? idx + 1 : idx
                items.splice(to, keep ? 0 : 1, movement(data, a.id, m.target, w.calibration))
                navigate(to, { items, restEnd: 0 })
              }}
            />
          ))}
          {!swaps.length && (
            <p>Для этой группы нет других упражнений с вашим оборудованием и ограничениями.</p>
          )}
          <button className="outline" onClick={() => open("replaceCatalog")}>
            Открыть каталог с картой мышц
          </button>
        </Modal>
      )}

      {popup === "replaceCatalog" && (
        <Modal title="Выбрать замену" close={() => open("")}>
          <Library
            data={data}
            light={w.light}
            exclude={w.items.map((x) => x.id)}
            choose={(newId) => {
              const items = [...w.items]
              const keep = m.sets.some((s) => s.done)
              if (keep) items[idx] = { ...m, sets: m.sets.filter((s) => s.done) }
              const to = keep ? idx + 1 : idx
              items.splice(
                to,
                keep ? 0 : 1,
                (w.light ? lightMovement : movement)(data, newId, m.target, w.calibration),
              )
              navigate(to, { items, restEnd: 0 })
            }}
          />
        </Modal>
      )}

      {popup === "add" && (
        <Modal title="Добавить упражнение" close={() => open("")}>
          <Library
            data={data}
            light={w.light}
            exclude={w.items.map((x) => x.id)}
            choose={(newId) => {
              navigate(w.items.length, {
                items: [
                  ...w.items,
                  (w.light ? lightMovement : movement)(data, newId, extraTarget, w.calibration),
                ],
              })
            }}
          />
        </Modal>
      )}

      {popup === "order" && (
        <Modal title="Упражнения" close={() => open("")}>
          {w.items.map((x, i) => (
            <button
              className={"option " + (i === idx ? "on" : "")}
              key={x.id + "-" + (x.stationId ?? i)}
              onClick={() => update({ current: i })}
            >
              <span>
                {i + 1}. {exercise(x.id).name}
                {x.stationLabel ? " · " + resolveStationLabel(data, x) : ""}
              </span>
              <span>
                {x.sets.filter((s) => s.done).length}/{x.sets.length}
              </span>
            </button>
          ))}
          <div className="between">
            <button className="chip" disabled={!idx} onClick={() => reorder(idx - 1)}>
              <ArrowUp size={15} />
              Выше
            </button>
            <button
              className="chip"
              disabled={idx === w.items.length - 1}
              onClick={() => reorder(idx + 1)}
            >
              <ArrowDown size={15} />
              Ниже
            </button>
            <button
              className="circle danger"
              aria-label="Удалить упражнение"
              onClick={() => open("remove")}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <button className="primary" onClick={() => navigate(idx)}>
            К упражнению
          </button>
        </Modal>
      )}

      {popup === "rest" && (
        <Modal title="Отдых между подходами" close={() => open("")}>
          <small>
            Длительность задаётся для текущего упражнения. Автозапуск можно отключить до конца занятия.
          </small>
          <div className="row wrap">
            {[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map((n) => (
              <button
                key={n}
                className={"chip " + (n === (w.autoRest === false ? 0 : m.target.rest) ? "on" : "")}
                onClick={() => {
                  update({
                    autoRest: !!n,
                    items: w.items.map((item, i) =>
                      i === idx && n ? { ...m, target: { ...m.target, rest: n } } : item,
                    ),
                    setOffset: rest > 0 ? elapsedWorkoutMs(w) + n * 1000 : w.setOffset,
                    restEnd: n && rest > 0 ? Date.now() + n * 1000 : 0,
                  })
                  open("")
                }}
              >
                {n ? n + " с" : "Отключить автозапуск"}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {popup === "end" && (
        <Modal title="Завершить тренировку?" close={() => open("")}>
          <p>
            Выполнено подходов — {stats.sets} из {count}.{" "}
            {stats.sets
              ? "В отчёт войдут только отмеченные подходы."
              : "Для сохранения отметьте хотя бы один подход."}
          </p>
          {!!stats.sets && (
            <button className="primary" onClick={finish}>
              Сохранить тренировку
            </button>
          )}
          <button className="secondary" onClick={() => open("")}>
            Продолжить
          </button>
        </Modal>
      )}

      {(popup === "remove" || popup === "cancel" || popup.startsWith("drop") || popup === "pain") && (
        <Modal
          close={() => open("")}
          title={
            popup === "pain"
              ? "Остановить из-за боли?"
              : popup === "remove"
                ? "Удалить упражнение?"
                : popup === "cancel"
                  ? "Удалить черновик?"
                  : "Удалить подход?"
          }
        >
          <p>
            {popup === "pain"
              ? "Прекратите упражнение и обратитесь к специалисту. Упражнение будет исключено из программы до снятия ограничения в профиле."
              : "Действие нельзя отменить."}
          </p>
          <button
            className="primary"
            style={
              popup === "pain"
                ? { background: "var(--color-ember)", borderColor: "var(--color-ember)" }
                : undefined
            }
            onClick={() => {
              if (popup === "cancel") {
                save(undefined)
                back()
                return
              }
              if (popup === "remove") {
                navigate(Math.max(idx - 1, 0), {
                  items: w.items.filter((_, i) => i !== idx),
                  restEnd: 0,
                })
              }
              if (popup.startsWith("drop"))
                edit(
                  { stable: false, sets: m.sets.filter((_, i) => i !== Number(popup.slice(4))) },
                  { restEnd: 0 },
                )
              if (popup === "pain")
                edit({ pain: true }, { restEnd: 0, entry: undefined, resting: undefined })
              open("")
            }}
          >
            {popup === "pain" ? "Остановить" : "Удалить"}
          </button>
        </Modal>
      )}
    </div>
  )
}
