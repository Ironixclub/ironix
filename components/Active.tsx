import { useEffect, useState } from "react"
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
import { last, movement, newSet, total, valid } from "@/lib/training"
import { Illustration, Details, Library, Modal } from "./Shared"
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
    [error, warn] = useState("")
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
    warn("")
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
  function mark(i: number, at: number) {
    const s = m.sets[i]
    if (!s.done && !valid(s)) {
      const weightOk = valid({ ...s, reps: "1" })
      document.getElementById((weightOk ? "reps" : "kg") + i)?.focus()
      return warn("Укажите вес от 0 до 1500 кг и от 1 до 999 повторений.")
    }
    tick(at)
    set(i, { done: !s.done }, s.done || !m.target.rest ? 0 : at + m.target.rest * 1000)
  }
  function navigate(i: number, part: Partial<Workout> = {}) {
    warn("")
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
  const rest = w.restEnd - now
  const pending = m && !m.pain ? m.sets.findIndex((s) => !s.done) : -1
  const unfinished = (x: Movement) => !x.pain && x.sets.some((s) => !s.done)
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
              {prior ? (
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
              )}
              {m.pain ? (
                <p role="alert">
                  Упражнение остановлено из-за боли. Обратитесь к специалисту. Повышение веса
                  заблокировано.
                </p>
              ) : (
                <>
                  <div className="sets">
                    <div className="setrow">
                      <span>№</span>
                      <span>кг</span>
                      <span>Повторы</span>
                      <span>Готово</span>
                    </div>
                    {m.sets.map((s, i) => (
                      <div
                        className={"set " + (s.done ? "checked" : i === pending ? "pending" : "")}
                        key={i}
                      >
                        <div className="setrow">
                          <b>{i + 1}</b>
                          {(["kg", "reps"] as const).map((k) => (
                            <input
                              key={k}
                              id={k + i}
                              enterKeyHint={k === "kg" ? "next" : "done"}
                              onKeyDown={(ev) => {
                                if (ev.key !== "Enter" || s.done) return
                                if (k === "kg") document.getElementById("reps" + i)?.focus()
                                else {
                                  ev.currentTarget.blur()
                                  mark(i, Date.now())
                                }
                              }}
                              aria-label={(k === "kg" ? "Вес " : "Повторы ") + (i + 1)}
                              inputMode={k === "kg" ? "decimal" : "numeric"}
                              placeholder="—"
                              value={s[k]}
                              readOnly={s.done}
                              maxLength={k === "kg" ? 8 : 3}
                              onFocus={(ev) => ev.target.select()}
                              onChange={(ev) => set(i, { [k]: ev.target.value })}
                            />
                          ))}
                          <button
                            className="mark"
                            aria-label={"Готово " + (i + 1)}
                            aria-pressed={s.done}
                            onClick={() => mark(i, Date.now())}
                          >
                            <Check />
                          </button>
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
                  {error && <p role="alert">{error}</p>}
                  <div className="between wrap">
                    <button
                      className="chip"
                      onClick={() => edit({ stable: false, sets: [...m.sets, newSet(m.sets.at(-1))] })}
                    >
                      <Plus />
                      Подход
                    </button>
                    <button className="chip" onClick={() => open("rest")}>
                      <Timer />
                      Отдых {m.target.rest} с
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
                <button className="primary" onClick={() => mark(pending, Date.now())}>
                  <Check />
                  Засчитать подход {pending + 1}
                </button>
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
      {popup === "add" && (
        <Modal title="Добавить упражнение" close={() => open("")}>
          <Library
            data={data}
            exclude={w.items.map((x) => x.id)}
            choose={(id) => {
              navigate(w.items.length, {
                items: [...w.items, movement(data, id, target(data.settings!.profile))],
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
                warn("")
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
          <div className="row wrap">
            {[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map((n) => (
              <button
                key={n}
                className={"chip " + (n === m.target.rest ? "on" : "")}
                onClick={() => {
                  edit(
                    { target: { ...m.target, rest: n } },
                    rest > 0 ? { restEnd: n ? Date.now() + n * 1000 : 0 } : {},
                  )
                  open("")
                }}
              >
                {n ? n + " с" : "Выкл."}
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
