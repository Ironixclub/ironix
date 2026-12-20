import { useRef, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Camera,
  Utensils,
  Trash2,
  PenLine,
  SlidersHorizontal,
} from "lucide-react"
import { goals } from "@/lib/catalog"
import { add, local, pad, type Settings } from "@/lib/model"
import {
  adult,
  categories,
  decimal,
  labels,
  mealIdentity,
  mealSchema,
  mealsFor,
  metrics,
  nutrients,
  removeMeal,
  serving,
  totalsFor,
  unit,
  type Meal,
  type MealRecord,
  type Metric,
  type Nutrients,
} from "@/lib/nutrition"
import { Modal } from "./Shared"
import { FoodPhoto } from "./FoodPhoto"
import type { Estimate } from "@/lib/assistance"
import { Energy } from "./Account"

const fmt = (v?: number) =>
  v === undefined ? "—" : v.toLocaleString("ru-RU", { maximumFractionDigits: 2 })
const text = (v?: number) => (v === undefined ? "" : String(+v.toFixed(3)).replace(".", ","))
const label = (k: Metric) => labels[k] + ", " + unit(k)
function portion(m: Meal) {
  return fmt(m.amount) + (m.unit === "g" ? " г" : " порц.")
}
function summary(v: Nutrients) {
  return (
    metrics
      .filter((k) => v[k] !== undefined)
      .map((k) => (k === "kcal" ? "" : labels[k][0] + " ") + fmt(v[k]) + " " + unit(k))
      .join(" · ") || "Без данных о составе"
  )
}
type Props = {
  date: string
  select: (date: string) => void
  settings: Settings
  rows: MealRecord[]
  today: string
  save: (row: MealRecord) => void
  setGoals: (goals: Nutrients) => void
}
export function Nutrition({ date, select, settings, rows, today, save, setGoals }: Props) {
  const p = settings.profile,
    personal = adult(p.age) && !!p.name
  const targets = personal ? settings.nutritionGoals : undefined
  const [editor, open] = useState<Meal | { copy: Meal } | "new" | "manual" | "photo" | Estimate>()
  const [prefs, show] = useState(false)
  const yesterday = add(date, -1)
  const recent = rows
    .filter((m): m is Meal => !("deleted" in m) && m.date <= date)
    .sort(
      (a, b) =>
        Number(b.date === yesterday) - Number(a.date === yesterday) ||
        b.date.localeCompare(a.date) ||
        b.time.localeCompare(a.time),
    )
  const list = mealsFor(rows, date)
  const { result, incomplete } = totalsFor(list)
  const dated = local(date).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(today.slice(0, 4) !== date.slice(0, 4) ? { year: "numeric" } : {}),
  })
  return (
    <div className="diary">
      <div className="between diaryTitle">
        <h1>Питание</h1>
        {personal && (
          <button className="chip" onClick={() => show(true)}>
            <SlidersHorizontal size={17} />
            Ориентиры
          </button>
        )}
      </div>
      <div className="diaryColumns">
        <div className="stack">
          <section className="panel content stack dayIntake">
            <div className="between foodDays">
              <button
                className="circle"
                aria-label="Предыдущий день"
                onClick={() => select(add(date, -1))}
              >
                <ChevronLeft />
              </button>
              <div>
                {date !== today && (
                  <button className="link" onClick={() => select(today)}>
                    Сегодня
                  </button>
                )}
                <label>
                  {date === today ? "Сегодня, " : ""}
                  {dated}
                  <ChevronDown size={16} />
                  <input
                    aria-label="Дата дневника"
                    type="date"
                    value={date}
                    onChange={(e) => {
                      if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) select(e.target.value)
                    }}
                  />
                </label>
              </div>
              <button
                className="circle"
                aria-label="Следующий день"
                onClick={() => select(add(date, 1))}
              >
                <ChevronRight />
              </button>
            </div>
            <div className="intakeTotal" aria-live="polite">
              <small>Записано за день</small>
              <strong>{fmt(result.kcal)}</strong> ккал
              {targets?.kcal !== undefined && <small>Ваш ориентир · {fmt(targets.kcal)} ккал</small>}
            </div>
            <div className="macroRow">
              {metrics.slice(1).map((k) => (
                <div key={k}>
                  <small>{labels[k]}</small>
                  <b>{fmt(result[k])} г</b>
                  {targets?.[k] !== undefined && <small>цель {fmt(targets[k])} г</small>}
                </div>
              ))}
            </div>
            {incomplete.size > 0 && <small>Итог неполный. Учтены только указанные значения.</small>}
            <button className="primary" onClick={() => open("new")}>
              <Plus size={19} />
              Добавить еду
            </button>
          </section>
          {p.name && (
            <div className="foodContext">
              <small>Цель тренировок · {goals[p.goal]}</small>
              {p.goal === 5 && (
                <small>Тренировки не вычитаются из дневника. Дефицит автоматически не задаётся.</small>
              )}
            </div>
          )}
        </div>
        <section className="foodList">
          <div className="between">
            <h2>Приёмы пищи</h2>
            <small>{list.length || ""}</small>
          </div>
          {!list.length ? (
            <div className="foodEmpty">
              <Utensils size={27} />
              <p>За этот день пока нет записей</p>
              <small>Можно записать только название и порцию.</small>
            </div>
          ) : (
            list.map((m) => (
              <button key={m.id} className="mealLine" onClick={() => open(m)}>
                <span>
                  <small>
                    {m.time}
                    {m.category && " · " + m.category}
                    {m.estimate && " · Оценка по фото"}
                  </small>
                  <b>{m.name}</b>
                  <small>
                    {portion(m)} · {summary(serving(m))}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))
          )}
        </section>
      </div>
      {editor === "new" ? (
        <Modal title="Добавить еду" close={() => open(undefined)}>
          <button className="option" onClick={() => open("photo")}>
            <Camera />
            Сфотографировать или выбрать фото
            <ChevronRight />
          </button>
          <button className="option" onClick={() => open("manual")}>
            <PenLine />
            Ввести вручную
            <ChevronRight />
          </button>
          {recent.length > 0 && (
            <details open>
              <summary>Повторить блюдо</summary>
              {recent.slice(0, 30).map((m) => (
                <button key={m.id} className="mealLine" onClick={() => open({ copy: m })}>
                  <span>
                    <b>{m.name}</b>
                    <small>
                      {m.date === yesterday ? "За предыдущий день" : m.date} · {portion(m)}
                    </small>
                  </span>
                  <Plus size={20} />
                </button>
              ))}
            </details>
          )}
        </Modal>
      ) : editor === "photo" ? (
        <FoodPhoto close={() => open(undefined)} manual={() => open("manual")} accept={open} />
      ) : (
        editor && (
          <MealForm
            repeat={typeof editor === "object" && "copy" in editor}
            original={
              typeof editor === "object"
                ? "id" in editor
                  ? editor
                  : "copy" in editor
                    ? editor.copy
                    : undefined
                : undefined
            }
            estimate={typeof editor === "object" && "status" in editor ? editor : undefined}
            date={date}
            close={() => open(undefined)}
            save={(m) => {
              save(m)
              if ("date" in m) select(m.date)
              open(undefined)
            }}
          />
        )
      )}
      {prefs && personal && (
        <GoalForm
          settings={settings}
          close={() => show(false)}
          save={(values) => {
            setGoals(values)
            show(false)
          }}
        />
      )}
    </div>
  )
}

function GoalForm({
  settings,
  close,
  save,
}: {
  settings: Settings
  close: () => void
  save: Props["setGoals"]
}) {
  const [error, warn] = useState("")
  return (
    <Modal title="Личные ориентиры" close={close}>
      <p>
        Впишите свои значения на день. Все поля необязательны. Чтобы убрать ориентир, очистите поле.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget),
            values: Nutrients = {}
          for (const k of metrics) {
            const n = decimal(String(fields.get(k)))
            if (n !== undefined) {
              if (!Number.isFinite(n) || n <= 0)
                return warn("Укажите положительное число или оставьте поле пустым.")
              values[k] = n
            }
          }
          if (!nutrients.safeParse(values).success)
            return warn("Проверьте величины и единицы измерения.")
          save(values)
        }}
      >
        <div className="measureGrid">
          {metrics.map((k) => (
            <label key={k}>
              {label(k)}
              <input
                inputMode="decimal"
                name={k}
                defaultValue={text(settings.nutritionGoals?.[k])}
                placeholder="—"
              />
            </label>
          ))}
        </div>
        {error && <small role="alert">{error}</small>}
        <button className="primary">Сохранить ориентиры</button>
      </form>
      <Energy profile={settings.profile} />
    </Modal>
  )
}

// Each value retains the unrounded amount and mass at its last explicit edit.
type Reading = { raw: string; base: number; value?: number }
function readings(m?: Meal) {
  return Object.fromEntries(
    metrics.map((k) => [
      k,
      { raw: text(m?.values[k]), base: m?.per100 ? 100 : (m?.amount ?? 1), value: m?.values[k] },
    ]),
  ) as Record<Metric, Reading>
}
function MealForm({
  repeat,
  original,
  estimate,
  date,
  close,
  save,
}: {
  repeat?: boolean
  original?: Meal
  estimate?: Estimate
  date: string
  close: () => void
  save: Props["save"]
}) {
  const lock = useRef(false)
  const fromPhoto = !!estimate || original?.estimate
  const initialAmount = original?.amount ?? estimate?.grams ?? 1
  const initialUnit = original?.unit ?? (estimate?.grams ? "g" : "portion")
  const [amount, setAmount] = useState(text(initialAmount))
  const [mode, choose] = useState<Meal["unit"]>(initialUnit)
  const [parts, update] = useState(() =>
    (original?.ingredients ?? estimate?.items ?? []).map((i) => ({
      name: i.name,
      raw: text(i.grams ?? undefined),
      value: i.grams ?? undefined,
      base: initialAmount,
    })),
  )
  const [per100, basis] = useState(original?.per100 ?? false)
  const [values, set] = useState(() =>
    estimate
      ? readingsForPortion(
          Object.fromEntries(metrics.filter((k) => estimate[k] !== null).map((k) => [k, estimate[k]])),
          initialAmount,
        )
      : readings(original),
  )
  const [error, warn] = useState(""),
    [confirm, ask] = useState(false)
  const [time] = useState(() => {
    const d = new Date()
    return pad(d.getHours()) + ":" + pad(d.getMinutes())
  })
  const size = decimal(amount) ?? NaN
  const validSize = size > 0 && size <= 50000
  const base = per100 ? 100 : size
  const current: Nutrients = {}
  for (const k of metrics) {
    const r = values[k]
    if (r.value !== undefined) current[k] = validSize ? r.value * (base / r.base) : r.value
  }
  const total = serving({ amount: size, per100, values: current })
  function grams(i: (typeof parts)[number]) {
    return i.value === undefined ? undefined : validSize ? i.value * (size / i.base) : i.value
  }
  function rebase(n: number) {
    update(parts.map((i) => ({ ...i, value: grams(i), raw: text(grams(i)), base: n })))
    setAmount(String(n))
    set(readingsForPortion(total, n))
  }
  function saveForm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (lock.current) return
    const f = new FormData(e.currentTarget)
    if (!String(f.get("name")).trim()) return warn("Введите название блюда.")
    if (!validSize) return warn("Укажите порцию больше нуля, до 50 000. До трёх знаков после запятой.")
    if (!nutrients.safeParse(current).success || !nutrients.safeParse(total).success)
      return warn(
        "Проверьте КБЖУ. Укажите неотрицательные числа до трёх знаков после запятой или оставьте поля пустыми.",
      )
    const parsed = mealSchema.safeParse({
      ...mealIdentity(repeat ? undefined : original),
      date: f.get("date"),
      time: f.get("time"),
      name: f.get("name"),
      category: f.get("category") || undefined,
      unit: mode,
      amount: size,
      per100,
      values: current,
      ingredients: parts.map((i) => ({ name: i.name, grams: grams(i) })),
      estimate: !!fromPhoto,
    })
    if (!parsed.success) return warn("Проверьте дату, время и состав блюда.")
    lock.current = true
    save(parsed.data)
  }
  return (
    <Modal
      title={
        repeat
          ? "Повторить блюдо"
          : original
            ? "Изменить запись"
            : estimate
              ? "Проверьте оценку"
              : "Записать еду"
      }
      close={close}
    >
      <form
        className="mealForm"
        onSubmit={saveForm}
        onChange={() => {
          warn("")
          ask(false)
        }}
      >
        {fromPhoto && (
          <small>Это примерная оценка. Масло, соусы и размер порции могут изменить результат.</small>
        )}
        {estimate?.unknown.length ? (
          <small>Неясные компоненты · {estimate.unknown.join(", ")}</small>
        ) : null}
        {estimate?.question && <b>{estimate.question}</b>}
        <label>
          Название блюда
          <input
            name="name"
            maxLength={100}
            defaultValue={original?.name ?? estimate?.name ?? ""}
            placeholder="Например, гречка с курицей"
          />
        </label>
        <div className="measureGrid">
          <label>
            {mode === "g" ? "Масса, г" : "Количество"}
            <input
              aria-label="Размер порции"
              value={amount}
              inputMode="decimal"
              maxLength={10}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            Единица
            <select
              value={mode}
              onChange={(e) => {
                const next = e.target.value as Meal["unit"]
                if (!validSize) return warn("Сначала укажите порцию.")
                choose(next)
                const newSize = next === "g" ? 100 : 1
                rebase(newSize)
                basis(false)
              }}
            >
              <option value="portion">Порции</option>
              <option value="g">Граммы</option>
            </select>
          </label>
        </div>
        {fromPhoto && mode === initialUnit && (
          <div className="portionChoices">
            {[0.5, 1, 1.5, 2].map((f) => (
              <button
                className="chip"
                type="button"
                key={f}
                onClick={() => setAmount(text(initialAmount * f))}
              >
                {text(f)}×
              </button>
            ))}
          </div>
        )}
        <div className="mealBasis">
          <button type="button" aria-pressed={!per100} onClick={() => basis(false)}>
            На всю порцию
          </button>
          <button
            type="button"
            aria-pressed={per100}
            onClick={() => {
              if (mode !== "g") {
                if (!validSize) return warn("Сначала укажите порцию.")
                choose("g")
                rebase(100)
              }
              basis(true)
            }}
          >
            На 100 г
          </button>
        </div>
        <div className="measureGrid">
          {metrics.map((k) => (
            <label key={k}>
              {label(k)}
              <input
                inputMode="decimal"
                maxLength={12}
                placeholder="Не знаю"
                value={
                  values[k].base === base || !Number.isFinite(current[k])
                    ? values[k].raw
                    : text(current[k])
                }
                onChange={(e) => {
                  const raw = e.target.value
                  set({ ...values, [k]: { raw, base: validSize ? base : 1, value: decimal(raw) } })
                }}
                disabled={!validSize}
              />
            </label>
          ))}
        </div>
        <small>
          {validSize && nutrients.safeParse(total).success && Object.keys(total).length > 0 ? (
            <b>За порцию · {summary(total)}</b>
          ) : (
            "Неизвестные значения оставьте пустыми."
          )}{" "}
          При изменении порции КБЖУ пересчитаются пропорционально.
        </small>
        {fromPhoto && (
          <div className="stack">
            <b>Состав порции</b>
            {parts.map((i, index) => (
              <div className="ingredientRow" key={index}>
                <input
                  aria-label={"Компонент " + (index + 1)}
                  placeholder="Название"
                  value={i.name}
                  maxLength={70}
                  onChange={(e) =>
                    update(parts.map((p) => (p === i ? { ...i, name: e.target.value } : p)))
                  }
                />
                <input
                  aria-label={"Граммы компонента " + (index + 1)}
                  inputMode="decimal"
                  disabled={!validSize}
                  placeholder="г"
                  value={i.base === size || !Number.isFinite(grams(i)) ? i.raw : text(grams(i))}
                  onChange={(e) =>
                    update(
                      parts.map((p) =>
                        p === i
                          ? { ...i, raw: e.target.value, base: size, value: decimal(e.target.value) }
                          : p,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  aria-label={"Убрать компонент " + (index + 1)}
                  onClick={() => update(parts.filter((p) => p !== i))}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
            {parts.length < 24 && (
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  update([
                    ...parts,
                    { name: "", raw: "", base: validSize ? size : 1, value: undefined },
                  ])
                }
              >
                <Plus size={17} />
                Добавить компонент
              </button>
            )}
            <small>
              После изменения состава проверьте КБЖУ вручную. Автоматический пересчёт действует только
              при изменении размера порции.
            </small>
          </div>
        )}
        <div className="measureGrid">
          <label>
            Дата
            <input type="date" name="date" defaultValue={repeat ? date : (original?.date ?? date)} />
          </label>
          <label>
            Время
            <input type="time" name="time" defaultValue={repeat ? time : (original?.time ?? time)} />
          </label>
        </div>
        <label>
          Приём пищи
          <select name="category" defaultValue={original?.category ?? ""}>
            <option value="">Без категории</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {error && <small role="alert">{error}</small>}
        {!confirm && (
          <button className="primary">
            {original && !repeat ? "Сохранить изменения" : "Сохранить еду"}
          </button>
        )}
        {!repeat &&
          original &&
          (confirm ? (
            <>
              <b>Удалить запись из дневника?</b>
              <div className="row">
                <button className="secondary grow" type="button" onClick={() => ask(false)}>
                  Отмена
                </button>
                <button
                  className="secondary danger grow"
                  type="button"
                  onClick={() => {
                    if (!lock.current) {
                      lock.current = true
                      save(removeMeal(original, Date.now()))
                    }
                  }}
                >
                  Да, удалить
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="link danger" onClick={() => ask(true)}>
              <Trash2 size={16} />
              Удалить запись
            </button>
          ))}
      </form>
    </Modal>
  )
}
function readingsForPortion(values: Nutrients, base: number) {
  return Object.fromEntries(
    metrics.map((k) => [k, { raw: text(values[k]), base, value: values[k] }]),
  ) as Record<Metric, Reading>
}
