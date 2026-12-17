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
  X,
  ShieldAlert,
} from "lucide-react"
import { bodyweight, exercise, muscles } from "@/lib/catalog"
import { clock, dateLabel, type Workout, type Movement, type RepSet, type Data } from "@/lib/model"
import { target } from "@/lib/program"
import {
  entryIssue,
  last,
  movement,
  newSet,
  pair,
  total,
  validEntry,
  weightLabel,
} from "@/lib/training"
import { alternatives, ExRow, Illustration, Details, Library, Modal } from "./Shared"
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
    currentSet = useRef<HTMLDivElement>(null)
  const m = w.items[idx],
    e = m && exercise(m.id),
    prev = m && last(data.history, m.id),
    prior = prev?.items.find((x) => x.id === m.id)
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
  const set = (i: number, part: Partial<RepSet>, rest?: number) => {
    const sets = m.sets.map((s, j) => {
      if (i === j) return { ...s, ...part }
      if (j === i + 1 && part.done && !s.done && !s.kg && !s.reps) return newSet(m.sets[i])
      return s
    })
    edit(
      { sets, stable: part.done !== undefined ? false : m.stable },
      rest !== undefined ? { restEnd: rest } : {},
    )
  }
  function mark(i: number, event: React.SyntheticEvent) {
    const at = Math.round(performance.timeOrigin + event.timeStamp)
    const s = m.sets[i]
    if (stopped || (!s.done && (i !== pending || rest > 0 || issue))) return
    tick(at)
    set(
      i,
      { done: !s.done },
      s.done || w.autoRest === false || !m.target.rest ? 0 : at + m.target.rest * 1000,
    )
  }
  function navigate(i: number, part: Partial<Workout> = {}) {
    update({ ...part, current: i })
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
        )
      : []
  const rest = w.restEnd - now
  const pending = m && !stopped ? m.sets.findIndex((s) => !s.done) : -1
  const issue = pending >= 0 ? entryIssue(m, m.sets[pending]) : ""
  useEffect(() => {
    currentSet.current?.scrollIntoView({ block: "nearest" })
  }, [pending, m?.id])
  const unfinished = (x: Movement) => !restricted(x) && x.sets.some((s) => !s.done)
  const after = w.items.findIndex((x, i) => i > idx && unfinished(x))
  const next = after >= 0 ? after : w.items.findIndex((x, i) => i < idx && unfinished(x))
  const finishedRest = w.restEnd > 0 && rest <= 0
  const complete = w.items.filter((x) => x.sets.length && x.sets.every((s) => s.done)).length
  return (
    <div className="stack active">
      <div className="sessionTop stack">
        <div className="between">
          <button onClick={back} className="circle" aria-label="Свернуть">
            <ChevronLeft />
          </button>
          <b className="time">{clock(now - w.started)}</b>
          <button className="chip on" onClick={() => open("end")}>
            Завершить
          </button>
        </div>
        <div className="between">
          <b>{w.title}</b>
          <small>
            {stats.sets} из {count} подходов
          </small>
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
            <small>Объём</small>
            <b>{stats.volume.toLocaleString("ru-RU")} кг</b>
          </div>
        </aside>
        <div className="stack">
          {!m && (
            <div className="empty panel">
              <h2>Свободная тренировка</h2>Добавьте первое упражнение из каталога.
            </div>
          )}
          {m && (
            <section className="panel content stack" key={m.id}>
              <div className="between">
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
              <div className="between wrap exerciseHeader">
                <button className="row text-left" onClick={() => open("details")}>
                  <Illustration id={m.id} />
                  <span className="grow">
                    <b className="text-lg">{e.name}</b>
                    <small>
                      {muscles[e.main]} · {m.target.low}–{m.target.high} повт. · Запас {m.target.rir}
                    </small>
                  </span>
                  <Info />
                </button>
                {!stopped && (
                  <button className="chip swap" onClick={() => open("replace")}>
                    Заменить
                  </button>
                )}
              </div>
              {!stopped &&
                (pair(m.id) && !m.perDumbbell ? (
                  <small>
                    В старой записи не указано, это вес одной гантели или пары. Числа сохранены без
                    пересчёта.
                  </small>
                ) : prior && (!m.perDumbbell || prior.perDumbbell) && !w.calibration ? (
                  <small>
                    {dateLabel(prev!.date)} ·{" "}
                    {prior.pain
                      ? "Ранее отмечена боль. Вернитесь к упражнению только после консультации со специалистом."
                      : prior.sets
                          .filter((s) => s.done)
                          .map((s) => s.kg + " кг × " + s.reps)
                          .join(" / ")}
                  </small>
                ) : (
                  <small>
                    {bodyweight(m.id)
                      ? "Для собственного веса укажите 0 кг."
                      : "Начните с комфортной нагрузки, без проверки максимума."}
                  </small>
                ))}
              {stopped ? (
                <p role="alert">
                  Упражнение остановлено из-за ограничения. Обратитесь к специалисту. Повышение веса
                  заблокировано.
                </p>
              ) : (
                <>
                  {m.id === "curl" && m.perDumbbell && (
                    <small>При выполнении по очереди укажите сумму повторений обеих рук.</small>
                  )}
                  <div className="sets">
                    {m.sets.map((s, i) => (
                      <div
                        ref={i === pending ? currentSet : undefined}
                        aria-current={i === pending ? "step" : undefined}
                        className={"set " + (s.done ? "checked" : i === pending ? "pending" : "")}
                        key={i}
                      >
                        <div className="between setTitle">
                          <b>
                            {i === pending ? "Сейчас · подход " : "Подход "}
                            {i + 1}
                            {s.done && " · засчитан"}
                          </b>
                          {s.done && (
                            <button
                              className="link"
                              aria-label={"Исправить подход " + (i + 1)}
                              onClick={(ev) => mark(i, ev)}
                            >
                              Исправить
                            </button>
                          )}
                          {i === pending && m.perDumbbell && validEntry(m, { ...s, reps: "1" }) && (
                            <span>2 × {s.kg} кг</span>
                          )}
                          <button
                            aria-label={"Удалить подход " + (i + 1)}
                            className="delete"
                            onClick={() => {
                              if (s.done) open("drop" + i)
                              else edit({ sets: m.sets.filter((_, j) => j !== i) })
                            }}
                          >
                            <X />
                          </button>
                        </div>
                        <div className="setrow">
                          {(["kg", "reps"] as const).map((k) => (
                            <label key={k}>
                              {k === "kg" ? weightLabel(m) : "Повторения"}
                              <input
                                id={k + i}
                                enterKeyHint={k === "kg" ? "next" : "done"}
                                onKeyDown={(ev) => {
                                  if (ev.key !== "Enter" || i !== pending) return
                                  if (k === "kg") document.getElementById("reps" + i)?.focus()
                                  else {
                                    ev.currentTarget.blur()
                                    mark(i, ev)
                                  }
                                }}
                                aria-label={
                                  (k === "kg" ? weightLabel(m) : "Повторения") + " · Подход " + (i + 1)
                                }
                                inputMode={k === "kg" ? "decimal" : "numeric"}
                                placeholder="—"
                                value={s[k]}
                                readOnly={s.done}
                                maxLength={k === "kg" ? 8 : 3}
                                onFocus={(ev) => ev.target.select()}
                                onChange={(ev) => set(i, { [k]: ev.target.value })}
                              />
                            </label>
                          ))}
                        </div>
                        {!s.done && i !== pending && (s.kg || s.reps) && !validEntry(m, s) && (
                          <small className="mt-2">{entryIssue(m, s)}</small>
                        )}
                        {s.done && (
                          <div className="row rating">
                            <select
                              aria-label={"Сложность " + (i + 1)}
                              value={s.effort}
                              onChange={(ev) => set(i, { effort: ev.target.value })}
                            >
                              <option value="">Сложность</option>
                              {["Легко", "Умеренно", "Тяжело"].map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                            <select
                              aria-label={"Запас " + (i + 1)}
                              value={s.rir}
                              onChange={(ev) => set(i, { rir: ev.target.value })}
                            >
                              <option value="">Запас повторов</option>
                              {[0, 1, 2, 3, 4, 5].map((n) => (
                                <option value={n} key={n}>
                                  {n}
                                  {n === 5 ? "+" : ""} в запасе
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="between wrap">
                    <button
                      className="chip"
                      onClick={() => edit({ stable: false, sets: [...m.sets, newSet(m.sets.at(-1))] })}
                    >
                      <Plus />
                      Подход
                    </button>
                    <button className="chip timerSetting" onClick={() => open("rest")}>
                      <Timer />
                      Отдых между подходами ·{" "}
                      {w.autoRest === false || !m.target.rest ? "выкл." : m.target.rest + " с"}
                    </button>
                  </div>
                  {m.sets.some((s) => s.done) && (
                    <label className="row">
                      <input
                        type="checkbox"
                        checked={m.stable}
                        onChange={(ev) => edit({ stable: ev.target.checked })}
                      />
                      Техника стабильна во всех подходах
                    </label>
                  )}
                  <button className="link danger" onClick={() => open("pain")}>
                    <ShieldAlert />
                    Боль · остановить упражнение
                  </button>
                </>
              )}
              {pending === -1 && next < 0 && idx < w.items.length - 1 && (
                <button className="primary" onClick={() => navigate(idx + 1)}>
                  Следующее упражнение
                  <ChevronRight />
                </button>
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
          {rest > 0 ? (
            <div className="rest">
              <small>Отдых между подходами</small>
              <progress
                aria-label="Осталось отдыха"
                max={Math.max(m.target.rest * 1000, rest)}
                value={rest}
              />
              <Timer />
              <b>{clock(Math.ceil(rest / 1000) * 1000)}</b>
              <button
                className="chip"
                onClick={() => update({ restEnd: Math.max(now, w.restEnd - 15000) })}
              >
                −15 с
              </button>
              <button className="chip" onClick={() => update({ restEnd: w.restEnd + 15000 })}>
                +15 с
              </button>
              <button className="link" onClick={() => update({ restEnd: 0 })}>
                Пропустить
              </button>
            </div>
          ) : (
            <>
              {finishedRest && <small role="status">Отдых завершён</small>}
              {pending >= 0 ? (
                <>
                  {issue && (
                    <small role="status" id="set-issue">
                      {issue}
                    </small>
                  )}
                  <button
                    className="primary"
                    aria-describedby={issue ? "set-issue" : undefined}
                    disabled={!!issue}
                    onClick={(ev) => mark(pending, ev)}
                  >
                    <Check />
                    Засчитать подход {pending + 1}
                  </button>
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
            </>
          )}
        </div>
      )}
      {popup === "details" && (
        <Details data={data} id={m.id} target={m.target} close={() => open("")} />
      )}
      {popup === "replace" && (
        <Modal title="Заменить упражнение" close={() => open("")}>
          <p>
            {muscles[e.main]} · {e.name}
          </p>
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
              key={a.id}
              click={() => {
                const items = [...w.items]
                const keep = m.sets.some((s) => s.done)
                if (keep) items[idx] = { ...m, sets: m.sets.filter((s) => s.done) }
                const to = keep ? idx + 1 : idx
                items.splice(to, keep ? 0 : 1, movement(data, a.id, m.target, w.calibration))
                navigate(to, { items })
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
            exclude={w.items.map((x) => x.id)}
            choose={(id) => {
              navigate(w.items.length, {
                items: [
                  ...w.items,
                  movement(data, id, target(data.settings!.profile, w.calibration), w.calibration),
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
              if (popup === "pain") edit({ pain: true }, { restEnd: 0 })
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
