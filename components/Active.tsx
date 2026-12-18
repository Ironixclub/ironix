import { Mentor } from "./Mentor"
import { MessageCircleQuestion } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Plus,
  Timer,
  Trash2,
  Ellipsis,
  ShieldAlert,
} from "lucide-react"
import { SetCard, SetTable, ResultSheet, Feedback, score } from "./SetPanel"
import { bodyweight, exercise, muscles } from "@/lib/catalog"
import { clock, type Workout, type Movement, type RepSet, type Data } from "@/lib/model"
import { recoveryReason, target } from "@/lib/program"
import {
  working,
  resizeWorkingSets,
  goalFor,
  workingBase,
  lightMovement,
  movement,
  newSet,
  total,
  validEntry,
} from "@/lib/training"
import {
  VolumeInfo,
  swapReason,
  alternatives,
  ExRow,
  Illustration,
  Details,
  Library,
  Modal,
} from "./Shared"
export function Active({
  w,
  data,
  save,
  finish,
  back,
}: {
  w: Workout
  data: Data
  save: (w?: Workout) => void
  finish: () => void
  back: () => void
}) {
  const idx = Math.min(w.current ?? 0, Math.max(0, w.items.length - 1))
  const [popup, open] = useState(""),
    [now, tick] = useState(() => Date.now()),
    frame = useRef<HTMLDivElement>(null),
    lock = useRef(-Infinity)
  const m = w.items[idx],
    e = m && exercise(m.id)
  const recovery = recoveryReason(data, w.date)
  const extraTarget = target(data.settings!.profile, w.calibration || !!recovery)
  const stats = total(w),
    count = w.items.reduce((n, x) => n + x.sets.length, 0)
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
    update({ entry: undefined, ...part, current: i })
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
  const rest = w.restEnd - now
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
  function input(i: number) {
    if (stopped || !m.sets[i] || (!m.sets[i].done && (i !== pending || cooling))) return
    const { kg, reps } = m.sets[i]
    update({ entry: { id: m.id, index: i, kg, reps } })
  }
  function record(i: number, result: RepSet) {
    const original = m.sets[i]
    if (!original || stopped || !validEntry(m, result)) return
    if (!original.done && (cooling || pending !== i || performance.now() - lock.current < 350)) return
    const sets = [...m.sets]
    const changed = original.kg !== result.kg || original.reps !== result.reps
    sets[i] = { ...result, done: true, ...(original.done && changed ? { rir: "", effort: "" } : {}) }
    const output = { sets, stable: original.done && !changed ? m.stable : false }
    if (original.done) {
      edit(output, { entry: undefined })
      return
    }
    lock.current = performance.now()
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
      restEnd: seconds ? at + seconds * 1000 : 0,
      entry: undefined,
      resting: { id: m.id, index: i },
    })
  }
  const workCount = m?.sets.filter((s) => !s.warmup).length ?? 0
  function resizeSets(n: number) {
    edit({ sets: resizeWorkingSets(m, n), stable: false })
  }
  useEffect(() => {
    frame.current?.querySelector(".workspace")?.scrollTo(0, 0)
  }, [pending, m?.id, cooling])
  useEffect(() => {
    const viewport = window.visualViewport
    const root = frame.current
    if (!viewport || !root) return
    const fit = () => {
      if (viewport.scale !== 1) return
      root.style.setProperty("--visible-height", viewport.height + "px")
      const input = document.activeElement
      if (input instanceof HTMLInputElement && root.contains(input))
        input.scrollIntoView({ block: "nearest" })
    }
    fit()
    viewport.addEventListener("resize", fit)
    return () => viewport.removeEventListener("resize", fit)
  }, [])
  const unfinished = (x: Movement) => !restricted(x) && x.sets.some((s) => !s.done)
  const after = w.items.findIndex((x, i) => i > idx && unfinished(x))
  const next = after >= 0 ? after : w.items.findIndex((x, i) => i < idx && unfinished(x))

  const complete = w.items.filter((x) => x.sets.length && x.sets.every((s) => s.done)).length
  return (
    <div ref={frame} className="stack active">
      <div className="sessionTop stack">
        <div className="between">
          <button onClick={back} className="circle" aria-label="Свернуть">
            <ChevronLeft />
          </button>
          <b className="time">{clock(now - w.started)}</b>
          <button className="chip" onClick={() => open("end")}>
            Завершить
          </button>
        </div>
        <progress aria-label="Выполненные подходы" max={count || 1} value={stats.sets} />
      </div>
      <div className="workspace">
        <aside className="queue panel content">
          <div className="between">
            <h2>Упражнения</h2>
            <small>
              {complete} / {w.items.length}
            </small>
          </div>
          {w.items.map((item, i) => (
            <button
              key={item.id}
              className="item"
              aria-current={idx === i ? "step" : undefined}
              onClick={() => navigate(i)}
            >
              <Illustration id={item.id} />
              <span className="grow">
                <b>{exercise(item.id).name}</b>
                <small>
                  {item.pain
                    ? "Остановлено"
                    : item.sets.filter((x) => x.done).length + " из " + item.sets.length + " подх."}
                </small>
              </span>
              {idx === i && <ChevronRight />}
            </button>
          ))}
          <div className="between sessionVolume">
            <small>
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
              <h2>Свободная тренировка</h2>Добавьте первое упражнение из каталога.
            </div>
          )}
          {m && (
            <section className="coach" key={m.id}>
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
                  Упражнение {idx + 1} из {w.items.length}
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
              <div className="coachHeader">
                <button className="row text-left" onClick={() => open("details")}>
                  <Illustration id={m.id} />
                  <span>
                    <b>{e.name}</b>
                    <small>
                      {muscles[e.main]} · Запас {m.target.rir} <Info size={14} />
                    </small>
                  </span>
                </button>
                <button
                  className="circle askMentor"
                  aria-label="Наставник"
                  title="Наставник"
                  onClick={() => open("mentor")}
                >
                  <MessageCircleQuestion size={19} />
                </button>
                <button
                  className="circle"
                  aria-label="Параметры упражнения"
                  onClick={() => open("settings")}
                >
                  <Ellipsis />
                </button>
              </div>
              <div className="between coachLinks">
                {!stopped && (
                  <>
                    <button className="link" onClick={() => open("replace")}>
                      Заменить
                    </button>
                    <button className="link danger" onClick={() => open("pain")}>
                      <ShieldAlert />
                      Боль · остановить упражнение
                    </button>
                  </>
                )}
              </div>
              {stopped ? (
                <p role="alert">
                  Упражнение остановлено из-за ограничения. Повышение веса заблокировано.
                </p>
              ) : cooling ? (
                <div className="setCard resting">
                  <span className="cue">Отдых между подходами</span>
                  <strong className="loadDigits" role="timer">
                    {clock(Math.ceil(rest / 1000) * 1000)}
                  </strong>
                  <div className="row">
                    <button
                      className="chip"
                      onClick={() => update({ restEnd: Math.max(Date.now(), w.restEnd - 15000) })}
                    >
                      −15 с
                    </button>
                    <button className="chip" onClick={() => update({ restEnd: w.restEnd + 15000 })}>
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
                    <button className="link" onClick={() => input(previousIndex)}>
                      Изменить · {score(previous)}
                    </button>
                  )}
                </div>
              ) : pendingSet ? (
                <SetCard m={m} index={pending} edit={() => input(pending)} />
              ) : (
                <div className="setCard exerciseTotal">
                  <span className="cue">Рабочие подходы</span>
                  <strong className="loadDigits">
                    {m.sets.filter(working).length}
                    <em>из {workCount}</em>
                  </strong>
                  <span>Объём · {total({ ...w, items: [m] }).volume.toLocaleString("ru-RU")} кг</span>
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
              <SetTable m={m} index={pending} edit={input} />
              {!stopped && m.sets.some(working) && (
                <label className="row stableCheck">
                  <input
                    type="checkbox"
                    checked={m.stable}
                    onChange={(ev) => edit({ stable: ev.target.checked })}
                  />
                  Техника стабильна во всех подходах
                </label>
              )}
            </section>
          )}
          <div className="row wrap">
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
          <button className="link mx-auto" onClick={() => open("cancel")}>
            Отменить тренировку
          </button>
        </div>
      </div>
      {m && (
        <div className="sessionDock">
          {cooling ? (
            <button
              className="primary"
              onClick={() => {
                lock.current = -Infinity
                update({ restEnd: 0 })
              }}
            >
              Пропустить
            </button>
          ) : pendingSet ? (
            <>
              <button
                className="primary"
                onClick={() => (prepared ? record(pending, pendingSet) : input(pending))}
              >
                {prepared ? (
                  <>
                    <Check />
                    Выполнил {score(pendingSet)}
                  </>
                ) : (
                  "Указать результат"
                )}
              </button>
              {prepared && (
                <button className="link" onClick={() => input(pending)}>
                  Другой результат
                </button>
              )}
            </>
          ) : next >= 0 ? (
            <button className="primary" onClick={() => navigate(next)}>
              К следующему упражнению
              <ChevronRight />
            </button>
          ) : stats.sets > 0 ? (
            <button className="primary" onClick={() => open("end")}>
              К итогам тренировки
              <Check />
            </button>
          ) : null}
        </div>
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
                  value={m.kgStep ?? 1}
                  onChange={(e) => edit({ kgStep: Number(e.target.value) })}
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
        <Mentor key={m.id} id={m.id} m={m} settings={data.settings} close={() => open("")} />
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
        </Modal>
      )}
      {popup === "add" && (
        <Modal title="Добавить упражнение" close={() => open("")}>
          <Library
            data={data}
            light={w.light}
            exclude={w.items.map((x) => x.id)}
            choose={(id) => {
              navigate(w.items.length, {
                items: [
                  ...w.items,
                  (w.light ? lightMovement : movement)(data, id, extraTarget, w.calibration),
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
              key={x.id}
              onClick={() => {
                update({ current: i })
              }}
            >
              {i + 1}. {exercise(x.id).name}
              <span>
                {x.sets.filter((s) => s.done).length}/{x.sets.length}
              </span>
            </button>
          ))}
          <div className="between">
            <button className="chip" disabled={!idx} onClick={() => reorder(idx - 1)}>
              <ArrowUp />
              Выше
            </button>
            <button
              className="chip"
              disabled={idx === w.items.length - 1}
              onClick={() => reorder(idx + 1)}
            >
              <ArrowDown />
              Ниже
            </button>
            <button
              className="circle danger"
              aria-label="Удалить упражнение"
              onClick={() => open("remove")}
            >
              <Trash2 />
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
