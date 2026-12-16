import { useState } from "react"
import { ArrowLeft, Check, ChevronRight } from "lucide-react"
import { gear, goals, groups, levels, muscles, type Muscle } from "@/lib/catalog"
import { profileSchema, weekDays, type Profile, starter } from "@/lib/model"
import { calibration, generate } from "@/lib/program"
import { type Data, dateLabel, countExercises } from "@/lib/model"
import { Gear } from "./Shared"
import { Body } from "./Body"
const toggle = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr.filter((v) => v !== x) : [...arr, x])
const steps = [
  "О вас",
  "Опыт тренировок",
  "Ваша цель",
  "Расписание",
  "Приоритетные мышцы",
  "Оборудование",
  "Ограничения",
]
export function Setup({
  data,
  profile,
  today,
  save,
  cancel,
}: {
  data: Data
  profile?: Profile
  today: string
  save: (p: Profile) => void
  cancel: () => void
}) {
  const [step, set] = useState(0),
    [p, change] = useState<Profile>(profile?.name ? profile : { ...starter(today), level: 0 }),
    [error, show] = useState("")
  const first = !profile?.name || data.settings?.needsCalibration
  const preview =
    step === 6 && p.days.length
      ? first
        ? calibration(p, today, data)
        : generate(
            { ...p, start: today, focus: p.focus.filter((g) => !p.avoid.includes(g)) },
            today,
            data,
          ).find((d) => d.ids.length)
      : undefined
  function edit(part: Partial<Profile>) {
    change({ ...p, ...part })
    show("")
  }
  function next() {
    if (
      !step &&
      !profileSchema.pick({ name: true, age: true, weight: true, height: true }).safeParse(p).success
    )
      return show("Укажите имя, возраст от 10 до 100 лет, рост 80–250 см и вес 20–400 кг.")
    if (step === 3 && !p.days.length) return show("Выберите хотя бы один день.")
    if (step === 5 && !p.gear.length)
      return show("Выберите хотя бы один вариант из каталога. Можно выбрать «Свой вес».")
    if (step < 6) {
      set(step + 1)
      window.scrollTo(0, 0)
      return
    }
    const result = profileSchema.safeParse({
      ...p,
      focus: p.focus.filter((g) => !p.avoid.includes(g)),
      start: today,
    })
    if (!result.success) return show("Проверьте введённые данные.")
    if (!generate(result.data, today, data).some((d) => d.ids.length))
      return show("Нет доступных упражнений. Вернитесь к выбору оборудования.")
    save(result.data)
  }
  function options(values: string[], field: "level" | "goal") {
    return values.map((label, i) => (
      <button
        key={i}
        aria-pressed={p[field] === i}
        className={"option " + (p[field] === i ? "on" : "")}
        onClick={() => edit({ [field]: i })}
      >
        {label}
        {p[field] === i && <Check />}
      </button>
    ))
  }
  function body(key: "focus" | "avoid") {
    const select = (m: Muscle) => edit({ [key]: toggle(p[key], m) })
    return (
      <>
        <div className="bodyPick">
          <Body selected={p[key]} toggle={select} />
          <div className="row wrap">
            {groups.map((m) => (
              <button
                aria-pressed={p[key].includes(m)}
                className={"chip " + (p[key].includes(m) ? "on" : "")}
                key={m}
                onClick={() => select(m)}
              >
                {muscles[m]}
              </button>
            ))}
          </div>
        </div>
      </>
    )
  }
  return (
    <div className="wizard">
      <aside className="wizardSteps">
        <h2>Моя программа</h2>
        <ol>
          {steps.map((label, i) => (
            <li key={label} aria-current={step === i ? "step" : undefined}>
              <span>{i < step ? <Check size={15} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </aside>
      <section className="panel content stack setup">
        <div className="between">
          <button
            aria-label="Назад"
            className="circle"
            onClick={() => {
              show("")
              if (step) set(step - 1)
              else cancel()
            }}
          >
            <ArrowLeft />
          </button>
          <small>Шаг {step + 1} из 7</small>
          <button className="link" onClick={cancel}>
            Отмена
          </button>
        </div>
        <progress aria-label="Настройка программы" value={step + 1} max={7} />
        <div className="stack enter" key={step}>
          <h1>{steps[step]}</h1>
          {step === 0 && (
            <>
              <label>
                Имя
                <input
                  autoComplete="given-name"
                  maxLength={35}
                  value={p.name}
                  placeholder="Как к вам обращаться?"
                  onChange={(e) => edit({ name: e.target.value })}
                />
              </label>
              {(["age", "height", "weight"] as const).map((k, i) => (
                <label key={k}>
                  {["Возраст, лет", "Рост, см", "Вес, кг"][i]}
                  <input
                    type="number"
                    step="any"
                    inputMode={i ? "decimal" : "numeric"}
                    value={p[k] || ""}
                    onChange={(e) => edit({ [k]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </>
          )}
          {step === 1 && options(levels, "level")}
          {step === 2 && (
            <>
              {options(goals, "goal")}
              <label>
                Тип тренировки
                <select
                  aria-label="Тип тренировки"
                  className="w-full mt-2"
                  value={p.style ?? "auto"}
                  onChange={(ev) => edit({ style: ev.target.value as Profile["style"] })}
                >
                  <option value="auto">По расписанию и цели</option>
                  <option value="full">Всё тело</option>
                  <option value="split">Чередовать верх и низ тела</option>
                </select>
              </label>
              <small>
                При одном занятии в неделю план охватывает всё тело. Доступные упражнения зависят от
                инвентаря и ограничений.
              </small>
            </>
          )}
          {step === 3 && (
            <>
              <h3>Тренировок в неделю · {p.days.length}</h3>
              <p>Отметьте удобные дни</p>
              <div className="days">
                {weekDays.map((day, i) => (
                  <button
                    key={i}
                    className={"chip " + (p.days.includes(i) ? "on" : "")}
                    onClick={() => edit({ days: toggle(p.days, i) })}
                  >
                    {day}
                  </button>
                ))}
              </div>
              <h3>Время на тренировку</h3>
              <div className="row wrap">
                {[20, 30, 45, 60, 75, 90].map((v) => (
                  <button
                    key={v}
                    className={"chip " + (p.minutes === v ? "on" : "")}
                    onClick={() => edit({ minutes: v })}
                  >
                    {v} мин
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 4 && (
            <>
              <p>Можно оставить равномерную нагрузку или выбрать приоритеты на карте.</p>
              <button
                className={"option " + (!p.focus.length ? "on" : "")}
                aria-pressed={!p.focus.length}
                onClick={() => edit({ focus: [] })}
              >
                Равномерно{!p.focus.length && <Check />}
              </button>
              {body("focus")}
            </>
          )}
          {step === 5 && (
            <>
              <div className="row wrap">
                <button className="chip" onClick={() => edit({ gear: gear.map((_, i) => i) })}>
                  Весь зал
                </button>
                <button className="chip" onClick={() => edit({ gear: [14] })}>
                  Только свой вес
                </button>
                <button className="link" onClick={() => edit({ gear: [] })}>
                  Очистить
                </button>
              </div>
              <small aria-live="polite">
                Выбрано {p.gear.length} из {gear.length}
              </small>
              <label>
                Другое оборудование
                <input
                  maxLength={160}
                  value={p.otherGear ?? ""}
                  placeholder="Чего нет в каталоге?"
                  onChange={(ev) => edit({ otherGear: ev.target.value })}
                />
              </label>
              <small>
                Сохраним название в профиле. В план попадут только отмеченные варианты из каталога.
              </small>
              <div className="geargrid">
                {gear.map((label, i) => (
                  <button
                    key={i}
                    aria-pressed={p.gear.includes(i)}
                    aria-label={label}
                    className={p.gear.includes(i) ? "picked" : ""}
                    onClick={() => edit({ gear: toggle(p.gear, i) })}
                  >
                    <Gear i={i} />
                    {label}
                    {p.gear.includes(i) && <Check />}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 6 && (
            <>
              <p>
                При боли остановитесь. При травме или противопоказаниях согласуйте нагрузку со
                специалистом.
              </p>
              <div className="row">
                <h3>Суставы</h3>
                <button
                  className={"chip " + (p.elbow ? "on" : "")}
                  aria-pressed={!!p.elbow}
                  aria-describedby="elbow-note"
                  onClick={() => edit({ elbow: !p.elbow })}
                >
                  {p.elbow && <Check />}Локоть
                </button>
              </div>
              <small id="elbow-note">
                Отметка о локте сохраняется в профиле. Она не исключает упражнения из плана и не меняет
                нагрузку.
              </small>
              <h3>Какие мышцы исключить из плана?</h3>
              {body("avoid")}
              <label>
                Заметка об ограничениях (необязательно)
                <textarea
                  maxLength={600}
                  value={p.limitations}
                  onChange={(e) => edit({ limitations: e.target.value })}
                />
              </label>
              <small>
                Заметка включает щадящий режим. Текст автоматически не интерпретируется. Для исключения
                упражнений используйте карту.
              </small>
            </>
          )}
        </div>
        {preview && (
          <div className="hint">
            <small>
              {first
                ? "Знакомство с нагрузкой"
                : "Первая тренировка · " + dateLabel(preview.date, true)}
            </small>
            <h3 className="mt-2">
              {preview.title} · {countExercises(preview.ids.length)} · {preview.minutes} мин
            </h3>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary wizardNext" onClick={next}>
          {step < 6 ? "Далее" : first ? "Перейти к калибровке" : "Сохранить план"}
          <ChevronRight />
        </button>
      </section>
    </div>
  )
}
