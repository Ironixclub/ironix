import { ModelReview } from "./ModelReview"
import { MentorBody } from "./Mentor"
import type { Movement } from "@/lib/model"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { X, ChevronRight, Search, Check, Plus, ArrowRightLeft } from "lucide-react"
import { goals, catalog, exercise, groups, muscles, gear, levels, type Muscle } from "@/lib/catalog"
import { type Target, type Workout, type Data, dateLabel, countExercises } from "@/lib/model"
import { allowed, secondaryExcluded } from "@/lib/program"
import { baseline, pair, working, last } from "@/lib/training"
import gearArt from "@/lib/gear-art.json"
import details from "@/lib/movement-detail.json"
import atlas from "@/lib/illustrations.json"
import { Body } from "./Body"
export function VolumeInfo() {
  const [opened, set] = useState(false)
  return (
    <>
      <button className="volumeHelp" aria-label="Как считается объём" onClick={() => set(true)}>
        ⓘ
      </button>
      {opened && (
        <Modal title="Объём" close={() => set(false)}>
          <p>
            Суммируем записанный вес каждого подхода, умноженный на повторения. Для парных гантелей
            берём вес одной. Например, 15 кг × 8 = 120 кг.
          </p>
          <p>
            Разминка входит в объём и повторы, но не в рабочие рекорды. Массу тела не прибавляем. Старые
            записи не пересчитываем.
          </p>
          <small>Показатель журнала не измеряет затраты калорий.</small>
        </Modal>
      )}
    </>
  )
}
export function Modal({
  title,
  accessory,
  close,
  children,
}: {
  title: string
  accessory?: ReactNode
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
        <div className={accessory ? "between pinnedHeading" : "between"}>
          <h2>{title}</h2>
          {accessory}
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
  const [image, index] = gearArt[String(i) as keyof typeof gearArt]
  const cell = Number(index),
    columns = 4,
    rows = image === "gear" ? 4 : 5
  return (
    <span
      role="img"
      aria-label={gear[i]}
      className="gear"
      style={{
        backgroundImage: "url(/" + image + ".webp)",
        backgroundSize: columns * 100 + "% " + rows * 100 + "%",
        backgroundPosition:
          ((cell % columns) * 100) / (columns - 1) +
          "% " +
          (Math.floor(cell / columns) * 100) / (rows - 1) +
          "%",
      }}
    />
  )
}
export function Illustration({ id }: { id: string }) {
  const detail = (details as Record<string, number>)[id]
  if (detail !== undefined)
    return (
      <span
        className="pose detailPose"
        aria-hidden="true"
        style={{ backgroundPosition: (detail % 5) * 25 + "% " + Math.floor(detail / 5) * 100 + "%" }}
      />
    )
  const index = (atlas as Record<string, number>)[id]
  const extra = index >= 42
  const cell = extra ? index - 42 : index
  return (
    <span
      className={extra ? "pose extraPose" : "pose"}
      aria-hidden="true"
      style={{
        backgroundPosition:
          (cell % 6) * 20 + "% " + (Math.floor(cell / 6) * 100) / (extra ? 5 : 6) + "%",
      }}
    />
  )
}
export function ExRow({
  id,
  target,
  click,
  action,
  previous,
  note,
  stationLabel,
}: {
  id: string
  note?: string
  stationLabel?: string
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
          {muscles[e.main]}
          {stationLabel ? " · " + stationLabel : ""} ·{" "}
          {note ??
            (target
              ? target.sets + " × " + target.low + "–" + target.high + " повт."
              : e.equipment.map((i) => gear[i]).join(", "))}
        </small>
        {e.secondary.length > 0 && !target && !note && (
          <small>
            Вторичная нагрузка: {e.secondary.map((g) => muscles[g].toLowerCase()).join(", ")}
          </small>
        )}
        {prev && !prev.pain && (
          <small>
            Ранее ·{" "}
            {prev.sets
              .filter((s) => s.done && !s.warmup)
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
const patterns = [
  [
    "bench",
    "dbbench",
    "floor",
    "push",
    "machine",
    "smith-machine-bench-press",
    "incline-bench-press",
    "incline-dumbbell-press",
    "plate-loaded-incline-chest-press",
  ],
  ["fly", "pec-deck", "cable-fly-low-to-high"],
  ["press", "shoulder-press-machine"],
  ["lateral", "machine-lateral-raise", "cable-lateral-raise"],
  ["face", "reverse-pec-deck"],
  ["row", "dbrow", "chest-supported-dumbbell-row", "chest-supported-t-bar-row"],
  ["pulldown", "pull", "machine-high-row"],
  ["legs", "smith", "squat", "goblet", "air", "hack-squat"],
  ["rdl", "hinge"],
  ["legcurl", "seated-leg-curl", "standing-leg-curl-machine"],
  ["curl", "barcurl", "resist", "hammer", "machine-preacher-curl", "cable-curl"],
  ["kick", "machine-triceps-extension", "rope", "cable-overhead-triceps-extension"],
  ["crunch", "machine-abdominal-crunch", "cable-crunch"],
  ["calves", "dbcalf", "standing-calf-raise-machine"],
  ["abduction", "hip-abduction-machine"],
]
const similar = (a: string, b: string) => patterns.some((ids) => ids.includes(a) && ids.includes(b))
export function swapReason(id: string, other: string) {
  return (
    (similar(id, other) ? "Похожее движение" : "Та же основная группа") +
    " · " +
    exercise(other)
      .equipment.map((i) => gear[i])
      .join(", ")
  )
}
export function alternatives(data: Data, current: string, exclude: string[], light = false) {
  const p = data.settings?.profile,
    e = exercise(current)
  return catalog
    .filter(
      (a) =>
        !data.settings?.blocked?.includes(a.id) &&
        a.id !== current &&
        !exclude.includes(a.id) &&
        a.main === e.main &&
        (!light || a.level === 0) &&
        (!p || allowed(a, p)),
    )
    .sort(
      (a, b) => Number(similar(current, b.id)) - Number(similar(current, a.id)) || a.level - b.level,
    )
}
export function Details({
  movement,
  planTitle,
  id,
  close,
  data,
  target,
  choose,
  light,
  exclude = [],
}: {
  movement?: Movement
  planTitle?: string
  light?: boolean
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
  const profile = data.settings?.profile
  const base = baseline(data, current)
  const entry = base?.items.find((x) => x.id === current)
  const calibrated =
    base?.calibration &&
    entry &&
    !entry.pain &&
    (!pair(current) || entry.perDumbbell) &&
    entry.sets.some(working)
  const alt = alternatives(data, current, exclude, light)
  return (
    <Modal title="Об упражнении" close={close}>
      <div key={current} className="stack" ref={scrollToTitle}>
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
        {planTitle && current === id && profile && (
          <details className="technique">
            <summary>Почему это упражнение?</summary>
            <p>
              «{planTitle}» · {goals[profile.goal]}. {muscles[e.main]} —{" "}
              {profile.focus.includes(e.main) ? "ваш приоритет" : "одна из групп дня"}. Уровень
              упражнения подходит для вашего опыта. В профиле есть нужный инвентарь.
            </p>
            <p>
              {calibrated
                ? "Есть рабочие результаты калибровки для стартового веса."
                : entry && !entry.pain && (!pair(current) || entry.perDumbbell)
                  ? "Есть предыдущие рабочие подходы для сравнения."
                  : "Совместимого рабочего веса пока нет."}
            </p>
          </details>
        )}
        <p>
          Основная группа — {muscles[e.main].toLowerCase()}.
          {e.secondary.length > 0 &&
            " Вторичная нагрузка — " +
              e.secondary.map((g) => muscles[g].toLowerCase()).join(", ") +
              "."}
        </p>
        {profile && secondaryExcluded(current, profile.avoid).length > 0 && (
          <div className="alertBox" role="status">
            Затрагивает исключённую группу:{" "}
            {secondaryExcluded(current, profile.avoid)
              .map((g) => muscles[g].toLowerCase())
              .join(", ")}
            .
          </div>
        )}
        <MentorBody
          key={current}
          id={current}
          settings={data.settings}
          m={id === current ? movement : undefined}
          alternatives={alt.map((x) => x.name)}
        />
        <details>
          <summary>Мышцы на карте</summary>
          <Body selected={[e.main]} secondary={e.secondary} />
        </details>
        {w && (
          <div>
            <b>Последний раз · {dateLabel(w.date)}</b>
            <p>
              {w.items
                .find((m) => m.id === current)
                ?.sets.filter((s) => s.done && !s.warmup)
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
export type LibraryState = { query: string; filter: Muscle | ""; equipment: string; mine: boolean }
export function Library({
  initial,
  remember,
  light,
  data,
  choose,
  exclude = [],
}: {
  initial?: LibraryState
  remember?: (value: LibraryState) => void
  data: Data
  light?: boolean
  choose?: (id: string) => void
  exclude?: string[]
}) {
  const [query, setQuery] = useState(initial?.query ?? ""),
    [filter, setFilter] = useState<Muscle | "">(initial?.filter ?? ""),
    [detail, show] = useState(""),
    [equipment, equip] = useState(initial?.equipment ?? ""),
    [mine, toggle] = useState(initial?.mine ?? !!choose)
  useEffect(() => {
    remember?.({ query, filter, equipment, mine })
  }, [query, filter, equipment, mine, remember])
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .replaceAll("ё", "е")
      .replace(/[-–—/.,()]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  const words = normalize(query).split(" ").filter(Boolean)
  const result = catalog.filter(
    (e) =>
      (!light || e.level === 0) &&
      (!(choose || mine) || !data.settings?.blocked?.includes(e.id)) &&
      (!choose || ![e.main, ...e.secondary].some((g) => data.settings?.profile.avoid.includes(g))) &&
      (equipment === "" || e.equipment.includes(Number(equipment))) &&
      (!filter || e.main === filter) &&
      (!mine || !data.settings || allowed(e, data.settings.profile)) &&
      words.every((word) =>
        normalize(
          [
            e.name,
            e.id,
            muscles[e.main],
            ...e.secondary.map((g) => muscles[g]),
            ...e.equipment.map((i) => gear[i]),
          ].join(" "),
        ).includes(word),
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
            placeholder="Поиск упражнений"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {!choose && process.env.NEXT_PUBLIC_EQUIPMENT_REVIEW === "1" && <ModelReview />}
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
        <details
          className="mapFilter"
          open={!choose && typeof window !== "undefined" && window.innerWidth > 800}
        >
          <summary>Карта мышц</summary>
          <Body
            zoom
            selected={filter ? [filter] : []}
            toggle={(m) => setFilter(m === filter ? "" : m)}
          />
          <small className="text-center">
            {filter ? muscles[filter] : "Выберите основную группу мышц"}
          </small>
        </details>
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
        {!result.length && (
          <div className="stack" style={{ gap: 8 }}>
            <p>
              Ничего не найдено.
              {mine ? " Фильтр «Под мой профиль» скрывает упражнения вне вашего оборудования, уровня или с ограничениями." : " Измените поиск или фильтры."}
            </p>
            {mine && !choose && (
              <button type="button" className="secondary self-start" onClick={() => toggle(false)}>
                Показать весь каталог
              </button>
            )}
          </div>
        )}
      </div>
      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          choose={choose}
          light={light}
          exclude={exclude}
        />
      )}
    </div>
  )
}
