import { useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react"
import { bodyweight, exercise } from "@/lib/catalog"
import { add, dateLabel, type Data, type Plan, type Prescription } from "@/lib/model"
import { isPaused, allowed, target } from "@/lib/program"
import { templateSchema, type Template } from "@/lib/storage"
import { defaultLoadMode, numberOf, weightLabel } from "@/lib/training"
import { Illustration, Library, Modal, Details } from "./Shared"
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
export function Workouts({
  templates,
  editTemplate,
  plans,
  data,
  today,
  go,
  start,
  configured,
}: HomeProps & { templates: Template[]; editTemplate: (t: Template) => void }) {
  const [details, show] = useState<Plan>()
  const [early, confirm] = useState<Plan>()
  const personal = templates
    .filter((t) => !t.date && !t.key.startsWith("plan:"))
    .map((t) => {
      const template = resolveTemplate(templates, t.key, today)!
      return { template, plan: asPlan(template, data, today) }
    })
  const cards: typeof personal = []
  const seen = new Set<string>()
  for (const p of [...plans.filter((p) => p.date >= today), ...plans.filter((p) => p.date < today)]) {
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
  return (
    <div className="workoutList">
      <div className="planBar between wrap">
        <h2>Личный план</h2>
        <button className="secondary" onClick={() => go(configured ? "plan" : "setup")}>
          <CalendarDays />
          {configured ? "План" : "Составить план"}
        </button>
      </div>
      {[...cards, ...personal].map(({ template, plan }) => (
        <article key={template.key} className="trainingCard">
          <div className="between">
            <div>
              <small className="dayStamp">
                {plan.unscheduled
                  ? "Своя тренировка"
                  : (plan.date === today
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
              className="circle launch"
              disabled={!plan.ids.length}
              aria-label={"Начать · " + plan.title}
              onClick={() => (plan.date > today ? confirm(plan) : start(plan))}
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
            <button onClick={() => show(plan)}>Упражнения</button>
          </div>
        </article>
      ))}
      <article className="trainingCard">
        <div className="between">
          <Glyphs ids={[]} />
          <button
            className="circle launch"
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
            Каталог
          </button>
        </div>
      </article>
      <button className="secondary" onClick={() => editTemplate({ key: "", title: "", items: [] })}>
        <Plus />
        Своя тренировка
      </button>
      {details && <PlanDetails plan={details} data={data} close={() => show(undefined)} />}
      {early && (
        <Modal title="Выполнить сегодня?" close={() => confirm(undefined)}>
          <p>
            {early.title} · {dateLabel(early.date, true)}. Это будет дополнительная тренировка. Занятие
            в расписании останется на своей дате.
          </p>
          <button
            className="primary"
            onClick={() => {
              confirm(undefined)
              start({ ...early, unscheduled: true })
            }}
          >
            Начать вне плана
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
}: {
  errorMessage: string
  initial: Template
  data: Data
  today: string
  close: () => void
  commit: (t: Template) => void
  remove: () => void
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
        Шаблоны хранятся только в этом браузере. Указанный вес станет вашей целью при обычной нагрузке.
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
