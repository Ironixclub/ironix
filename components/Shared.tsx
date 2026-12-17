import { useEffect, useRef, useState, type ReactNode } from "react"
import { X, ChevronRight, Search, Check, Plus, ArrowRightLeft } from "lucide-react"
import { catalog, exercise, groups, muscles, gear, levels, type Muscle } from "@/lib/catalog"
import { type Target, type Workout, type Data, dateLabel } from "@/lib/model"
import { allowed } from "@/lib/program"
import { last } from "@/lib/training"
import atlas from "@/lib/illustrations.json"
import { countExercises } from "@/lib/model"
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
      aria-label={title}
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
export function Illustration({ id }: { id: string }) {
  const index = (atlas as Record<string, number>)[id]
  if (index === undefined) return <Gear i={exercise(id).equipment[0]} />
  return (
    <span
      className="pose"
      aria-hidden="true"
      style={{ backgroundPosition: (index % 6) * 20 + "% " + (Math.floor(index / 6) * 100) / 6 + "%" }}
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
      <Illustration id={id} />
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
function scrollToTitle(node: HTMLDivElement | null) {
  node?.closest("dialog")?.scrollTo(0, 0)
}
export function alternatives(data: Data, current: string, exclude: string[]) {
  const p = data.settings?.profile,
    e = exercise(current)
  return catalog.filter(
    (a) =>
      !data.settings?.blocked?.includes(a.id) &&
      a.id !== current &&
      !exclude.includes(a.id) &&
      a.main === e.main &&
      (!p || allowed(a, p)),
  )
}
export function Details({
  id,
  close,
  data,
  target,
  choose,
  exclude = [],
}: {
  id: string
  close: () => void
  data: Data
  target?: Target
  exclude?: string[]
  choose?: (id: string) => void
}) {
  const [current, set] = useState(id),
    e = exercise(current),
    w = last(data.history, current)
  const alt = alternatives(data, current, exclude)
  return (
    <Modal title="Об упражнении" close={close}>
      <div key={current} className="stack" ref={scrollToTitle}>
        <div className="illustration">
          <Illustration id={current} />
          <Body selected={[e.main]} secondary={e.secondary} />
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
        <small>Иллюстрация для поиска упражнения. Технику уточните у тренера.</small>
        <details className="technique">
          <summary>Техника и частые ошибки</summary>
          <p>Контролируйте движение, избегайте рывков и задержки дыхания. При боли остановитесь.</p>
          <a
            href="https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/weight-training/art-20045842"
            target="_blank"
            rel="noreferrer"
          >
            Общие принципы · Mayo Clinic ↗
          </a>
          <a
            href="https://www.acefitness.org/resources/everyone/exercise-library/"
            target="_blank"
            rel="noreferrer"
          >
            Библиотека упражнений · ACE ↗
          </a>
        </details>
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
    [equipment, equip] = useState(""),
    [mine, toggle] = useState(!!choose)
  const normalize = (text: string) => text.toLowerCase().replaceAll("ё", "е").trim()
  const words = normalize(query).split(/\s+/)
  const result = catalog.filter(
    (e) =>
      (!(choose || mine) || !data.settings?.blocked?.includes(e.id)) &&
      (!choose || ![e.main, ...e.secondary].some((g) => data.settings?.profile.avoid.includes(g))) &&
      (equipment === "" || e.equipment.includes(Number(equipment))) &&
      (!filter || e.main === filter) &&
      (!mine || !data.settings || allowed(e, data.settings.profile)) &&
      words.every((word) =>
        normalize([e.name, muscles[e.main], ...e.equipment.map((i) => gear[i])].join(" ")).includes(
          word,
        ),
      ) &&
      !exclude.includes(e.id),
  )
  return (
    <div className={choose ? "stack chooser" : "library"}>
      <aside className={choose ? "stack" : "panel content stack filters"}>
        <label className="search">
          <Search />
          <input
            aria-label="Поиск"
            type="search"
            placeholder="Упражнение, мышца, инвентарь"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="filterFields">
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
          <select aria-label="Инвентарь" value={equipment} onChange={(e) => equip(e.target.value)}>
            <option value="">Весь инвентарь</option>
            {gear.map((g, i) => (
              <option key={g} value={i}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <div className="between">
          <button
            aria-pressed={mine}
            className={"chip " + (mine ? "on" : "")}
            onClick={() => toggle(!mine)}
          >
            {mine && <Check />}Под мой профиль
          </button>
          {(query || filter || equipment || mine !== !!choose) && (
            <button
              className="link"
              onClick={() => {
                setFilter("")
                equip("")
                setQuery("")
                toggle(!!choose)
              }}
            >
              Сбросить
            </button>
          )}
        </div>
        {!choose && (
          <details
            className="mapFilter"
            open={typeof window !== "undefined" && window.innerWidth > 800}
          >
            <summary>Выбрать на карте</summary>
            <Body selected={filter ? [filter] : []} toggle={(m) => setFilter(m === filter ? "" : m)} />
            <small className="text-center">
              {filter ? muscles[filter] : "Выберите основную группу мышц"}
            </small>
          </details>
        )}
      </aside>
      <div className={choose ? "list" : "list panel content"}>
        <div className="between listTitle">
          <h2 aria-live="polite">{countExercises(result.length)}</h2>
          <small>{filter ? muscles[filter] : "Все мышцы"}</small>
        </div>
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
        <Details id={detail} data={data} close={() => show("")} choose={choose} exclude={exclude} />
      )}
    </div>
  )
}
