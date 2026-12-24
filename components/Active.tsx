import { useEffect, useRef, useState, type PointerEvent } from "react"
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  GripVertical,
  ListOrdered,
  MapPin,
  Pause,
  Play,
  Plus,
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
  remainingWorkoutMs,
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
  syncState = "local",
  retrySync,
}: {
  w: Workout
  data: Data
  save: (w?: Workout) => void
  saveStations: (stations: Station[], defaultStations?: Record<string, string>) => void
  finish: () => void
  back: () => void
  syncState?: "local" | "syncing" | "synced" | "pending" | "error"
  retrySync?: () => void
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
    [draggingIdx, setDraggingIdx] = useState<number | null>(null),
    orderListRef = useRef<HTMLDivElement>(null),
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

  function reorderItem(fromIndex: number, toIndex: number, keepOpen = false) {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= w.items.length) return
    const items = [...w.items]
    items.splice(toIndex, 0, ...items.splice(fromIndex, 1))
    const nextCurrent =
      idx === fromIndex
        ? toIndex
        : fromIndex < idx && toIndex >= idx
          ? idx - 1
          : fromIndex > idx && toIndex <= idx
            ? idx + 1
            : idx
    if (keepOpen) update({ items, current: nextCurrent })
    else navigate(nextCurrent, { items })
  }

  function postponeCurrent() {
    if (!m || w.items.length < 2) return
    const items = [...w.items]
    const [moved] = items.splice(idx, 1)
    items.push(moved)
    const nextIdx = Math.min(idx, items.length - 1)
    navigate(nextIdx, { items, restEnd: 0 })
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

  function editPendingActual(patch: Partial<RepSet>) {
    if (pending < 0 || !m) return
    edit({
      sets: m.sets.map((row, i) => (i === pending ? { ...row, ...patch } : row)),
    })
  }

  function input(i: number) {
    if (stopped || isPausedSession || !m.sets[i] || (!m.sets[i].done && (i !== pending || cooling)))
      return
    const { kg, reps } = m.sets[i]
    update({ entry: { id: m.id, index: i, kg, reps } })
  }

  function record(i: number, result: RepSet) {
    const original = m.sets[i]
    if (!original || stopped || isPausedSession || !validEntry(m, result)) return
    const at = Date.now()
    if (!original.done && (cooling || pending !== i || at - lock.current < 350)) return
    const sets = [...m.sets]
    const changed = original.kg !== result.kg || original.reps !== result.reps
    sets[i] = {
      ...result,
      done: true,
      ...(!original.done ? { durationMs: elapsedSetMs(w, at) } : {}),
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
    lock.current = at
    guard(true)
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
      const skippedExercises = m.sets.every((s) => !s.done)
        ? [...new Set([...(w.skippedExercises ?? []), m.id])]
        : w.skippedExercises
      if (next >= 0) navigate(next, skippedExercises ? { skippedExercises } : {})
      else {
        if (skippedExercises) update({ skippedExercises })
        open("end")
      }
      return
    }
    const sets = m.sets.filter((_, i) => i !== pending)
    edit({ sets, stable: false })
  }

  const workCount = m?.sets.filter((s) => !s.warmup).length ?? 0
  function resizeSets(n: number) {
    edit({ sets: resizeWorkingSets(m, n), stable: false })
  }

  const unfinished = (x: Movement) => !restricted(x) && x.sets.some((s) => !s.done)
  const after = w.items.findIndex((x, i) => i > idx && unfinished(x))
  const next = after >= 0 ? after : w.items.findIndex((x, i) => i < idx && unfinished(x))
  const complete = w.items.filter((x) => x.sets.length && x.sets.every((s) => s.done)).length
  const elapsed = elapsedWorkoutMs(w, now)
  const remaining = remainingWorkoutMs(w, now)
  const overtime = remaining < 0

  function changeRest(end: number) {
    update({ restEnd: end, setOffset: nextSetOffset(w, end) })
  }
  function togglePause() {
    const at = Date.now()
    tick(at)
    save(isPausedSession ? resumeWorkout(w, at) : pauseWorkout(w, at))
    open(isPausedSession ? "" : "controls")
  }

  function onOrderDragMove(ev: PointerEvent<HTMLButtonElement>, from: number) {
    if (draggingIdx !== from || !orderListRef.current) return
    const rows = Array.from(orderListRef.current.querySelectorAll<HTMLElement>("[data-order-idx]"))
    const hit = rows.find((el) => {
      const r = el.getBoundingClientRect()
      return ev.clientY >= r.top && ev.clientY <= r.bottom
    })
    if (hit) {
      const to = Number(hit.dataset.orderIdx)
      if (Number.isInteger(to) && to !== from) {
        reorderItem(from, to, true)
        setDraggingIdx(to)
      }
    }
  }

  const restFraction = cooling ? Math.min(1, rest / Math.max(1, m.target.rest * 1000)) : 0
  const restTime = clock(Math.ceil(Math.max(0, rest) / 1000) * 1000)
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
    <div className="stack active gymMode">
      <div className="between sessionTop">
        <button onClick={back} className="circle" aria-label="Свернуть">
          <ChevronDown />
        </button>
        <button className="dualTimerPill" aria-label="Таймеры тренировки" onClick={() => open("controls")}>
          <span>
            <small>Прошло</small>
            <b>{clock(elapsed)}</b>
          </span>
          <i aria-hidden />
          <span>
            <small>{overtime ? "Сверх плана" : "Осталось"}</small>
            <b className={overtime ? "overtime" : ""}>
              {overtime ? "+" + clock(-remaining) : clock(remaining)}
            </b>
          </span>
        </button>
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
          <button className="circle" aria-label="Управление" onClick={() => open("controls")}>
            <Ellipsis />
          </button>
        )}
      </div>

      {syncState !== "local" && (
        <div
          className={syncState === "error" ? "syncBanner error" : "between"}
          role="status"
          style={{ padding: "4px 10px", fontSize: 12, opacity: syncState === "synced" ? 0.72 : 1 }}
        >
          <span>
            {syncState === "synced"
              ? "Сохранено в облаке"
              : syncState === "syncing"
                ? "Сохраняем в облако…"
                : syncState === "pending"
                  ? "На устройстве · ожидает отправки"
                  : "Ошибка сохранения в облако"}
          </span>
          {syncState === "error" && retrySync && (
            <button type="button" className="link" style={{ minHeight: 28 }} onClick={retrySync}>
              Повторить
            </button>
          )}
        </div>
      )}

      {isPausedSession && popup !== "controls" && (
        <div className="noticeBox between" role="status">
          <span>
            {w.autoPaused
              ? "Автопауза после перерыва — время сохранено."
              : "Тренировка на паузе."}
          </span>
          <button className="link" onClick={togglePause}>
            Продолжить
          </button>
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
              {/* Focused Gym Hero: Exercise Image + Name + Step count */}
              <div className="gymHero">
                <button
                  className="gymVisual"
                  aria-label="Открыть технику и видео упражнения"
                  onClick={() => open("mentor")}
                >
                  <Illustration id={m.id} />
                </button>
                <div className="gymMeta grow">
                  <div className="between">
                    <span className="kicker">
                      Упражнение {idx + 1} из {w.items.length}
                    </span>
                    <button
                      className="circle small"
                      aria-label="Параметры упражнения"
                      onClick={() => open("settings")}
                    >
                      <Ellipsis size={16} />
                    </button>
                  </div>
                  <button className="gymTitleBtn" onClick={() => open("details")}>
                    <b>{e.name}</b>
                    <small>
                      {stationLabel || e.equipment.map((i) => gear[i]).join(" · ") || muscles[e.main]}
                    </small>
                  </button>
                </div>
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
                        stroke="#ffffff"
                        strokeLinecap="round"
                        transform="rotate(-90 110 110)"
                        strokeDasharray={100 * restFraction + " 100"}
                      />
                    </svg>
                    <span className="cue">Отдых</span>
                    <strong className="loadDigits" role="timer">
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
                <SetCard
                  m={m}
                  index={pending}
                  onEditActual={editPendingActual}
                  barbellKg={data.settings?.profile.barbellKg}
                  plateInventory={data.settings?.profile.plateInventory}
                />
              ) : (
                <div className="setCard exerciseTotal">
                  <span className="cue">Рабочие подходы выполнены</span>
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

              {/* Compact gym quick actions: postpone busy machine, reorder, replace, pain */}
              <div className="gymQuickBar">
                {w.items.length > 1 && idx < w.items.length - 1 && (
                  <button className="chip" onClick={postponeCurrent}>
                    <ArrowDownToLine size={14} />
                    Занят · позже
                  </button>
                )}
                <button className="chip" onClick={() => open("order")}>
                  <ListOrdered size={14} />
                  Порядок
                </button>
                {!stopped && (
                  <button className="chip" onClick={() => open("replace")}>
                    Заменить
                  </button>
                )}
                {!stopped && (
                  <button className="chip danger" onClick={() => open("pain")}>
                    <ShieldAlert size={14} />
                    Боль
                  </button>
                )}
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
        </div>
      </div>

      {/* Bottom one-handed gym dock */}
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
              {countdown}
            </button>
          ) : pendingSet ? (
            <>
              <button
                className="primary"
                aria-label={prepared ? "Выполнил " + score(pendingSet) : "Указать результат"}
                onClick={() => (prepared ? record(pending, pendingSet) : input(pending))}
              >
                {prepared ? (
                  <>
                    <Check />
                    Выполнил <span>{score(pendingSet)}</span>
                  </>
                ) : (
                  "Указать вес и повторы"
                )}
              </button>
              <div className="dockSecondary">
                {prepared ? (
                  <button className="link" onClick={() => input(pending)}>
                    Шкала выбора
                  </button>
                ) : (
                  <button className="link" onClick={skipPendingSet}>
                    Пропустить подход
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
              Завершить тренировку
              <Check />
            </button>
          ) : null)}

        <div className="sessionClock glass">
          <button
            className="circle"
            aria-label={isPausedSession ? "Продолжить занятие" : "Пауза занятия"}
            onClick={togglePause}
          >
            {isPausedSession ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
          </button>
          <button aria-label="Управление тренировкой" onClick={() => open("controls")}>
            {isPausedSession ? "Пауза" : clock(elapsed)}
          </button>
          <button
            className="link"
            style={{ paddingInline: 10 }}
            onClick={() => open("end")}
          >
            Завершить
          </button>
        </div>
      </div>

      {popup === "controls" && (
        <Modal title={isPausedSession ? "Занятие на паузе" : "Тренировка"} close={() => open("")}>
          <div className="numbers">
            <div>
              <strong>{clock(elapsed)}</strong>
              <small>Прошло</small>
            </div>
            <div>
              <strong>{overtime ? "+" + clock(-remaining) : clock(remaining)}</strong>
              <small>{overtime ? "Сверх плана" : "Осталось"}</small>
            </div>
          </div>
          {cooling && <small className="text-center">Осталось отдыха · {restTime}</small>}
          <button className="primary" onClick={togglePause}>
            {isPausedSession ? <Play /> : <Pause />}
            {isPausedSession ? "Продолжить занятие" : "Пауза занятия"}
          </button>
          <button className="secondary" onClick={back}>
            <ChevronDown />
            Свернуть в раздел «Тренировка»
          </button>
          <button className="secondary" onClick={() => open("add")}>
            <Plus />
            Добавить упражнение
          </button>
          <button className="secondary danger" onClick={() => open("end")}>
            Завершить и сохранить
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

      {popup === "settings" && m && (
        <Modal title="Параметры упражнения" close={() => open("")}>
          <button
            className="secondary"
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
            <MapPin size={16} />
            Станция · {stationLabel || "Общая"}
          </button>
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
                  value={m.kgStep ?? 2.5}
                  onChange={(ev) => edit({ kgStep: Number(ev.target.value) })}
                >
                  {[0.25, 0.5, 1, 1.25, 2, 2.5, 5, 10].map((n) => (
                    <option key={n} value={n}>
                      {String(n).replace(".", ",")}
                    </option>
                  ))}
                </select>
              </label>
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

      {popup === "details" && m && (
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

      {popup === "replace" && m && (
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

      {popup === "replaceCatalog" && m && (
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
        <Modal title="Порядок упражнений" close={() => open("")}>
          <small>Перетащите упражнение за ручку или выберите, к какому перейти сейчас.</small>
          <div className="stack" ref={orderListRef} style={{ gap: 8 }}>
            {w.items.map((x, i) => {
              const name = exercise(x.id).name
              return (
                <div
                  key={x.id + "-" + (x.stationId ?? i)}
                  data-order-idx={i}
                  className={
                    "dragRow" +
                    (i === idx ? " activeRow" : "") +
                    (draggingIdx === i ? " isDragging" : "")
                  }
                >
                  <button
                    type="button"
                    className="dragHandle"
                    aria-label={"Перетащить · " + name}
                    onPointerDown={(ev) => {
                      ev.preventDefault()
                      ev.currentTarget.setPointerCapture(ev.pointerId)
                      setDraggingIdx(i)
                    }}
                    onPointerMove={(ev) => onOrderDragMove(ev, i)}
                    onPointerUp={() => setDraggingIdx(null)}
                    onPointerCancel={() => setDraggingIdx(null)}
                  >
                    <GripVertical size={18} />
                  </button>
                  <button
                    type="button"
                    className="grow text-left"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => navigate(i)}
                  >
                    <span>
                      <b style={{ display: "block", fontSize: 14 }}>
                        {i + 1}. {name}
                      </b>
                      <small>
                        {x.sets.filter((s) => s.done).length}/{x.sets.length} подх.
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="circle small"
                    disabled={i === 0}
                    aria-label={"Выше · " + name}
                    onClick={() => reorderItem(i, i - 1, true)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="circle small"
                    disabled={i === w.items.length - 1}
                    aria-label={"Ниже · " + name}
                    onClick={() => reorderItem(i, i + 1, true)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
              )
            })}
          </div>
          <div className="between wrap" style={{ marginTop: 4 }}>
            <button className="secondary" onClick={() => open("add")}>
              <Plus size={16} />
              Добавить
            </button>
            <button
              className="link danger"
              onClick={() => open("remove")}
            >
              <Trash2 size={15} />
              Удалить текущее
            </button>
          </div>
        </Modal>
      )}

      {popup === "rest" && m && (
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
                const skippedExercises = [...new Set([...(w.skippedExercises ?? []), m.id])]
                navigate(Math.max(idx - 1, 0), {
                  items: w.items.filter((_, i) => i !== idx),
                  restEnd: 0,
                  skippedExercises,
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
