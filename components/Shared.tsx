import { useEffect, useRef, useState, type ReactNode } from "react"
import { X, ChevronRight, Search, Check, Plus, ArrowRightLeft } from "lucide-react"
import { catalog, exercise, groups, muscles, gear, levels, type Muscle } from "@/lib/catalog"
import { type Target, type Workout, type Data, dateLabel } from "@/lib/model"
import { allowed } from "@/lib/program"
import { last } from "@/lib/training"
import { Body } from "./Body"
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <div className="between">
          <h2>{title}</h2>
          <button className="circle" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Gear({ i }: { i: number }) {
  return (
    <span
      role="img"
      aria-label={gear[i]}
      className="gear"
      style={{ backgroundPosition: ((i % 4) * 100) / 3 + "% " + (Math.floor(i / 4) * 100) / 3 + "%" }}
    />
  )
}
export function ExRow({
  id,
  target,
  click,
  action,
  previous,
}: {
  id: string
  previous?: Workout
  target?: Target
  click: () => void
  action?: ReactNode
}) {
  const e = exercise(id)
  const prev = previous?.items.find((m) => m.id === id)
  return (
    <button className="item" onClick={click}>
      <Gear i={e.equipment[0]} />
      <span className="grow">
        <b>{e.name}</b>
        <small>
          {muscles[e.main]} ·{" "}
          {target
            ? target.sets + " × " + target.low + "–" + target.high + " повт."
            : e.equipment.map((i) => gear[i]).join(", ")}
        </small>
        {prev && !prev.pain && (
          <small>
            Ранее ·{" "}
            {prev.sets
              .filter((s) => s.done)
              .map((s) => s.kg + " кг × " + s.reps)
              .join(" / ")}
          </small>
        )}
      </span>
      {action ?? <ChevronRight />}
    </button>
  )
}
export function Details({
  id,
  close,
  data,
  target,
  choose,
}: {
  id: string
  close: () => void
  data: Data
  target?: Target
  choose?: (id: string) => void
}) {
  const [current, set] = useState(id),
    e = exercise(current),
    w = last(data.history, current)
  const p = data.settings?.profile
  const alt = catalog.filter(
    (a) =>
      !data.settings?.blocked?.includes(a.id) &&
      a.id !== current &&
      a.main === e.main &&
      (!p || allowed(a, p)),
  )
  return (
    <Modal title="Об упражнении" close={close}>
      <div key={current} className="stack">
        <div className="illustration">
          <Gear i={e.equipment[0]} />
          <Body selected={[e.main, ...e.secondary]} />
        </div>
        <div>
          <h2>{e.name}</h2>
          <small>
            {levels[e.level]} уровень · {e.equipment.map((i) => gear[i]).join(", ")}
          </small>
        </div>
        {target && (
          <div className="hint">
            {target.sets} × {target.low}–{target.high} повт. · Отдых {target.rest} с · Запас{" "}
            {target.rir} повт.
          </div>
        )}
        <p>
          Основная группа — {muscles[e.main].toLowerCase()}.
          {e.secondary.length > 0 &&
            " Также работают " + e.secondary.map((g) => muscles[g].toLowerCase()).join(", ") + "."}
        </p>
        <div>
          <b>Техника</b>
          <p>{e.technique}</p>
        </div>
        <div>
          <b>Частые ошибки</b>
          <p>{e.errors}</p>
        </div>
        {e.video && <video controls src={e.video} />}
        {w && (
          <div>
            <b>Последний раз · {dateLabel(w.date)}</b>
            <p>
              {w.items
                .find((m) => m.id === current)
                ?.sets.filter((s) => s.done)
                .map((s) => s.kg + " кг × " + s.reps)
                .join(" / ") || "Без подходов"}
            </p>
          </div>
        )}
        {choose && (
          <button className="primary" onClick={() => choose(current)}>
            <Plus />
            Добавить в тренировку
          </button>
        )}
        <div>
          <b>Альтернативы</b>
          {alt.length ? (
            alt.map((a) => (
              <ExRow key={a.id} id={a.id} click={() => set(a.id)} action={<ArrowRightLeft />} />
            ))
          ) : (
            <p>С текущим оборудованием и ограничениями замен нет.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}
export function Library({
  data,
  choose,
  exclude = [],
}: {
  data: Data
  choose?: (id: string) => void
  exclude?: string[]
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Muscle | "">(""),
    [detail, show] = useState(""),
    [mine, toggle] = useState(!!choose)
  const result = catalog.filter(
    (e) =>
      (!choose || !data.settings?.blocked?.includes(e.id)) &&
      (!filter || e.main === filter) &&
      (!mine || !data.settings || allowed(e, data.settings.profile)) &&
      [e.name, ...e.equipment.map((i) => gear[i])]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      !exclude.includes(e.id),
  )
  return (
    <div className="stack">
      <label className="search">
        <Search />
        <input
          aria-label="Поиск"
          placeholder="Название или оборудование"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="row wrap">
        <select
          aria-label="Мышцы"
          value={filter}
          onChange={(e) => setFilter(e.target.value as Muscle | "")}
        >
          <option value="">Все мышцы</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {muscles[g]}
            </option>
          ))}
        </select>
        <button className={"chip " + (mine ? "on" : "")} onClick={() => toggle(!mine)}>
          {mine && <Check />}Под мой профиль
        </button>
      </div>
      <div className="list">
        {result.map((e) => (
          <div key={e.id} className="row">
            <ExRow id={e.id} click={() => show(e.id)} />
            {choose && (
              <button aria-label={"Добавить " + e.name} className="circle" onClick={() => choose(e.id)}>
                <Plus />
              </button>
            )}
          </div>
        ))}
        {!result.length && <p>Ничего не найдено. Измените поиск или фильтры.</p>}
      </div>
      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          choose={
            choose
              ? (id) => {
                  if (!exclude.includes(id)) choose(id)
                  else show("")
                }
              : undefined
          }
        />
      )}
    </div>
  )
}
