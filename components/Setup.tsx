import { useState } from "react"
import { AlertTriangle, ArrowLeft, Check, ChevronRight } from "lucide-react"
import { exercise, gear, goals, groups, levels, muscles, type Muscle } from "@/lib/catalog"
import {
  add,
  parseMeasurement,
  dateLabel,
  profileSchema,
  starter,
  weekDays,
  type Data,
  type Profile,
} from "@/lib/model"
import {
  calibration,
  diagnoseConstraints,
  exampleWeek,
  formatChoice,
  splitDays,
  formats,
  generate,
} from "@/lib/program"
import { Details, Gear, Modal } from "./Shared"
import { Body } from "./Body"
import { clearSetupDraft, readSetupDraft, saveSetupDraft } from "@/lib/storage"

const toggle = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr.filter((v) => v !== x) : [...arr, x])
const legMuscles: Muscle[] = ["quads", "ham", "glutes", "calf"]
const homeGear = [0, 2, 14]
const steps = [
  "О вас",
  "Опыт",
  "Цель и приоритеты",
  "Расписание и формат",
  "Оборудование",
  "Исключения",
  "Первая неделя",
]
const levelDescriptions = [
  "До 6 месяцев регулярных тренировок или возврат после перерыва.",
  "От 6 месяцев до 2 лет уверенной работы с базовыми движениями.",
  "Более 2 лет системных силовых тренировок.",
]

function parseDecimal(raw: string): number | null {
  const clean = raw.trim().replace(",", ".")
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null
  const n = Number(clean)
  return Number.isFinite(n) ? n : null
}

function MetricInput({
  id,
  label,
  unit,
  min,
  max,
  step,
  value,
  text,
  error,
  onText,
  onStep,
}: {
  id: string
  label: string
  unit: string
  min: number
  max: number
  step: number
  value: number
  text: string
  error?: string
  onText: (raw: string) => void
  onStep: (next: number) => void
}) {
  const sliderVal = Math.min(max, Math.max(min, value || min))
  return (
    <div className="metricControl">
      <div className="between">
        <label htmlFor={id} style={{ fontWeight: 600 }}>
          {label}
        </label>
        <div className="metricReadout">
          <strong>{value ? String(value).replace(".", ",") : "—"}</strong>
          <span>{unit}</span>
        </div>
      </div>
      <input
        type="range"
        aria-label={label + " — ползунок"}
        min={min}
        max={max}
        step={step}
        value={sliderVal}
        onChange={(e) => onStep(Number(e.target.value))}
      />
      <div className="stepperRow">
        <button
          type="button"
          className="circle"
          aria-label={"Уменьшить " + label.toLowerCase()}
          onClick={() => onStep(Math.max(min, Number(((value || min) - step).toFixed(1))))}
        >
          −
        </button>
        <input
          id={id}
          type="text"
          inputMode={step < 1 ? "decimal" : "numeric"}
          placeholder={min + "–" + max}
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
        <button
          type="button"
          className="circle"
          aria-label={"Увеличить " + label.toLowerCase()}
          onClick={() => onStep(Math.min(max, Number(((value || min) + step).toFixed(1))))}
        >
          +
        </button>
      </div>
      {error && (
        <span className="fieldError" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Setup({
  userId,
  data,
  profile,
  today,
  save,
  cancel,
}: {
  userId: string
  data: Data
  profile?: Profile
  today: string
  save: (p: Profile, mode: "gradual" | "dedicated", bodyFat?: number) => void
  cancel: () => void
}) {
  const configured = !!profile?.name && profileSchema.safeParse(profile).success
  const [initialDraft] = useState(() => readSetupDraft(userId))
  const [step, set] = useState(() => initialDraft?.step ?? 0)
  const [p, change] = useState<Profile>(
    () =>
      initialDraft?.profile ??
      (configured && profile ? profile : { ...starter(today), level: 0, start: today }),
  )
  const [rawFields, setRawFields] = useState(
    () =>
      initialDraft?.rawFields ?? {
        age: configured && profile?.age ? String(profile.age) : "",
        height: configured && profile?.height ? String(profile.height).replace(".", ",") : "",
        weight: configured && profile?.weight ? String(profile.weight).replace(".", ",") : "",
      },
  )
  const [dirty, setDirty] = useState(() => initialDraft !== null)
  const [confirmExit, setConfirmExit] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState("")
  const [detail, setDetail] = useState("")

  const persistDraft = (
    nextStep: number,
    nextProfile: Profile,
    nextRaw: { age: string; height: string; weight: string; bodyFat?: string },
    open = true,
  ) => {
    saveSetupDraft(userId, {
      step: nextStep,
      profile: nextProfile,
      rawFields: nextRaw,
      open,
    })
  }

  const choice = formatChoice(p, data)
  const split = splitDays(choice.style)
  const auto = !p.style || p.style === "auto"
  const fixes = diagnoseConstraints(p, data)
  const searchGear = (p.otherGear ?? "").trim().toLowerCase().replaceAll("ё", "е")
  const noLegsOn = legMuscles.every((m) => p.avoid.includes(m))

  const weekPreview =
    step === 6 && p.days.length
      ? generate({ ...p, start: today }, today, data).slice(0, p.days.length)
      : []
  const calPreview = step === 6 && p.days.length ? calibration(p, today, data) : undefined

  function edit(part: Partial<Profile>) {
    setDirty(true)
    change((prev) => {
      const nextProfile = { ...prev, ...part, ...("style" in part ? { splitStart: undefined } : {}) }
      persistDraft(step, nextProfile, rawFields, true)
      return nextProfile
    })
    setError("")
  }

  function setFat(value?: string) {
    const next = { ...rawFields, bodyFat: value }
    setDirty(true)
    setRawFields(next)
    persistDraft(step, p, next)
    setFieldErrors((prev) => ({ ...prev, bodyFat: "" }))
  }
  function updateMetric(key: "age" | "height" | "weight", raw: string) {
    const nextRaw = { ...rawFields, [key]: raw }
    setRawFields(nextRaw)
    setFieldErrors((prev) => ({ ...prev, [key]: "" }))
    setError("")
    setDirty(true)
    const n = parseDecimal(raw)
    const patch = key === "age" ? { age: n !== null && Number.isInteger(n) ? n : 0 } : { [key]: n ?? 0 }
    change((prev) => {
      const nextProfile = { ...prev, ...patch }
      persistDraft(step, nextProfile, nextRaw, true)
      return nextProfile
    })
  }

  function stepMetric(key: "age" | "height" | "weight", next: number) {
    const nextRaw = { ...rawFields, [key]: String(next).replace(".", ",") }
    setRawFields(nextRaw)
    setFieldErrors((prev) => ({ ...prev, [key]: "" }))
    setDirty(true)
    change((prev) => {
      const nextProfile = { ...prev, [key]: next }
      persistDraft(step, nextProfile, nextRaw, true)
      return nextProfile
    })
  }

  function moveStep(nextStep: number) {
    set(nextStep)
    setDirty(true)
    persistDraft(nextStep, p, rawFields, true)
    window.scrollTo(0, 0)
  }

  function requestExit() {
    if (!dirty) {
      cancel()
      return
    }
    setConfirmExit(true)
  }

  function validateStep0(): boolean {
    const errs: Record<string, string> = {}
    if (!p.name.trim()) errs.name = "Укажите имя — как к вам обращаться."
    else if (p.name.trim().length > 35) errs.name = "Не более 35 символов."

    const ageVal = parseDecimal(rawFields.age)
    if (ageVal === null || !Number.isInteger(ageVal) || ageVal < 10 || ageVal > 100) {
      errs.age = "Укажите целое число от 10 до 100 лет."
    }
    const heightVal = parseDecimal(rawFields.height)
    if (heightVal === null || heightVal < 80 || heightVal > 250) {
      errs.height = "Укажите рост от 80 до 250 см (можно с запятой или точкой)."
    }
    const weightVal = parseDecimal(rawFields.weight)
    if (weightVal === null || weightVal < 20 || weightVal > 400) {
      errs.weight = "Укажите вес от 20 до 400 кг (можно с запятой или точкой)."
    }
    if (
      rawFields.bodyFat !== undefined &&
      rawFields.bodyFat !== "?" &&
      parseMeasurement("bodyFat", rawFields.bodyFat) === undefined
    )
      errs.bodyFat = "Введите значение больше 0 и меньше 100, до двух знаков после запятой."
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  function next() {
    setError("")
    if (step === 0 && !validateStep0()) return
    if (step === 3 && !p.days.length) {
      setFieldErrors({ days: "Выберите хотя бы один тренировочный день." })
      return
    }
    if (step === 4 && !p.gear.length) {
      setFieldErrors({ gear: "Выберите хотя бы один вариант. Можно выбрать «Свой вес»." })
      return
    }
    if (step < 6) {
      moveStep(step + 1)
      return
    }
    finish("gradual")
  }

  function finish(mode: "gradual" | "dedicated") {
    const result = profileSchema.safeParse({
      ...p,
      name: p.name.trim(),
      buildView: p.age >= 19 ? p.buildView : undefined,
      start: today,
    })
    if (!result.success) {
      setError("Проверьте введённые данные на предыдущих шагах.")
      return
    }
    if (!generate(result.data, today, data).some((d) => d.ids.length)) {
      setError("Нет доступных упражнений. Измените оборудование или исключения.")
      return
    }
    save(result.data, mode, parseMeasurement("bodyFat", rawFields.bodyFat ?? ""))
  }

  function applyFix(fix: ReturnType<typeof diagnoseConstraints>[number]) {
    if (fix.action === "add_bodyweight" && !p.gear.includes(14)) {
      edit({ gear: [...p.gear, 14] })
    } else if (fix.action === "clear_avoid" && fix.muscle) {
      edit({ avoid: p.avoid.filter((m) => m !== fix.muscle) })
    } else if (fix.action === "switch_full") {
      edit({ style: "full" })
    } else if (fix.action === "add_day") {
      moveStep(3)
    } else if (fix.action === "unblock") {
      requestExit()
    }
  }

  const formatCard = (style: typeof choice.style) => {
    const recommended = style === choice.recommended,
      selected = auto ? recommended : p.style === style
    return (
      <button
        type="button"
        key={style}
        aria-label={formats[style][0]}
        aria-pressed={selected}
        className={"option formatChoice " + (selected ? "on" : "")}
        onClick={() => edit({ style })}
      >
        <span>
          {recommended && <strong>Рекомендуем</strong>}
          <b>{formats[style][0]}</b>
          <small>{recommended ? choice.reason : formats[style][1]}</small>
          <small>{exampleWeek(style, p, data, add(today, 0))}</small>
        </span>
        {selected && <Check />}
      </button>
    )
  }

  function body(key: "focus" | "avoid") {
    const select = (m: Muscle) => edit({ [key]: toggle(p[key], m) })
    return (
      <div className="stack">
        <Body zoom danger={key === "avoid"} selected={p[key]} toggle={select} />
        <div className="row wrap">
          {groups.map((m) => {
            const on = p[key].includes(m)
            return (
              <button
                type="button"
                aria-pressed={on}
                className={"chip " + (on ? (key === "avoid" ? "dangerOn" : "on") : "")}
                key={m}
                onClick={() => select(m)}
              >
                {muscles[m]}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="wizard">
      <aside className="wizardSteps">
        <h2>Моя программа</h2>
        <ol>
          {steps.map((label, i) => (
            <li key={label} aria-current={step === i ? "step" : undefined}>
              <span>{i < step ? <Check size={13} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </aside>

      <section className="panel content stack setup">
        <div className="between">
          <button
            type="button"
            aria-label="Назад"
            className="circle"
            onClick={() => {
              setError("")
              if (step) moveStep(step - 1)
              else requestExit()
            }}
          >
            <ArrowLeft />
          </button>
          <small>
            Шаг {step + 1} из {steps.length}
          </small>
          <button type="button" className="link" onClick={requestExit}>
            Отмена
          </button>
        </div>

        <progress aria-label="Настройка программы" value={step + 1} max={steps.length} />

        <div className="stack enter" key={step}>
          <h1>{steps[step]}</h1>

          {step === 0 && (
            <>
              <div className="stack" style={{ gap: 6 }}>
                <label>
                  Имя
                  <input
                    autoComplete="given-name"
                    maxLength={35}
                    aria-invalid={!!fieldErrors.name}
                    value={p.name}
                    placeholder="Как к вам обращаться?"
                    onChange={(e) => {
                      setFieldErrors((prev) => ({ ...prev, name: "" }))
                      edit({ name: e.target.value })
                    }}
                  />
                </label>
                {fieldErrors.name && (
                  <span className="fieldError" role="alert">
                    {fieldErrors.name}
                  </span>
                )}
              </div>

              <MetricInput
                id="setup-age"
                label="Возраст"
                unit="лет"
                min={10}
                max={100}
                step={1}
                value={p.age}
                text={rawFields.age}
                error={fieldErrors.age}
                onText={(v) => updateMetric("age", v)}
                onStep={(n) => stepMetric("age", n)}
              />
              <MetricInput
                id="setup-height"
                label="Рост"
                unit="см"
                min={80}
                max={250}
                step={1}
                value={p.height}
                text={rawFields.height}
                error={fieldErrors.height}
                onText={(v) => updateMetric("height", v)}
                onStep={(n) => stepMetric("height", n)}
              />
              <MetricInput
                id="setup-weight"
                label="Вес"
                unit="кг"
                min={20}
                max={400}
                step={0.5}
                value={p.weight}
                text={rawFields.weight}
                error={fieldErrors.weight}
                onText={(v) => updateMetric("weight", v)}
                onStep={(n) => stepMetric("weight", n)}
              />
              <fieldset className="optionalFields">
                <legend>Пол · необязательно</legend>
                <div className="optionTabs">
                  {(
                    [
                      ["male", "Мужской"],
                      ["female", "Женский"],
                      [undefined, "Не указывать"],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={p.sex === v}
                      onClick={() => edit({ sex: v })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small>
                  Только для расчёта энергии у взрослых после подтверждения. План от этого не зависит.
                </small>
              </fieldset>
              <fieldset className="optionalFields">
                <legend>Знаете свой процент жира?</legend>
                <div className="optionTabs">
                  {["Указать значение", "Не знаю", "Пропустить"].map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={
                        rawFields.bodyFat === undefined
                          ? i === 2
                          : rawFields.bodyFat === "?"
                            ? i === 1
                            : i === 0
                      }
                      onClick={() =>
                        setFat(
                          i === 0
                            ? rawFields.bodyFat === "?"
                              ? ""
                              : (rawFields.bodyFat ?? "")
                            : i === 1
                              ? "?"
                              : undefined,
                        )
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {rawFields.bodyFat !== undefined && rawFields.bodyFat !== "?" && (
                  <>
                    <label>
                      Процент жира, %
                      <input
                        inputMode="decimal"
                        value={rawFields.bodyFat}
                        maxLength={6}
                        onChange={(e) => setFat(e.target.value)}
                        aria-invalid={!!fieldErrors.bodyFat}
                      />
                    </label>
                    {fieldErrors.bodyFat && <small role="alert">{fieldErrors.bodyFat}</small>}
                    <small>
                      Известное значение сохранится в сегодняшних замерах. Пропуск сохранит прежние
                      данные.
                    </small>
                  </>
                )}
              </fieldset>
              {p.age >= 19 && p.age <= 100 && (
                <details className="buildGuide">
                  <summary>Телосложение · по желанию</summary>
                  <small>
                    Можно выбрать похожий вариант для профиля. По силуэту нельзя измерить процент жира.
                    Выбор не влияет на программу.
                  </small>
                  {(["m", "f"] as const).map((row) => (
                    <div key={row}>
                      <b>{row === "m" ? "Мужские варианты" : "Женские варианты"}</b>
                      <div className="silhouettes">
                        {([1, 2, 3] as const).map((n, i) => {
                          const v = (row + n) as Profile["buildView"]
                          return (
                            <button
                              type="button"
                              key={n}
                              aria-label={(row === "m" ? "Мужской" : "Женский") + " вариант " + n}
                              aria-pressed={p.buildView === v}
                              onClick={() => edit({ buildView: v })}
                            >
                              <span
                                style={{
                                  backgroundPosition:
                                    [12, 50, 88][i] + "% " + (row === "m" ? 0 : 100) + "%",
                                }}
                              />
                              {"АБВ"[i]}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  <button type="button" className="link" onClick={() => edit({ buildView: undefined })}>
                    Оставить без выбора
                  </button>
                </details>
              )}
            </>
          )}

          {step === 1 &&
            levels.map((label, i) => (
              <button
                type="button"
                key={label}
                aria-label={label}
                aria-pressed={p.level === i}
                className={"option formatChoice " + (p.level === i ? "on" : "")}
                onClick={() => edit({ level: i })}
              >
                <span>
                  <b>{label}</b>
                  <small>{levelDescriptions[i]}</small>
                </span>
                {p.level === i && <Check />}
              </button>
            ))}

          {step === 2 && (
            <>
              {goals.map((label, i) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={p.goal === i}
                  className={"option " + (p.goal === i ? "on" : "")}
                  onClick={() => edit({ goal: i })}
                >
                  {label}
                  {p.goal === i && <Check />}
                </button>
              ))}
              {p.goal === 5 && (
                <small>
                  Для снижения веса предложим умеренный объём с запасом сил. Изменение веса зависит и от
                  питания, и от общей активности.
                </small>
              )}
              <div className="noticeBox">
                <div className="between wrap">
                  <b>Приоритетные мышцы</b>
                  {p.focus.length > 0 && (
                    <button type="button" className="link" onClick={() => edit({ focus: [] })}>
                      Равномерно
                    </button>
                  )}
                </div>
                <small>
                  Доступно для любой цели. Выбранные группы поставим в начало дня.{" "}
                  {p.focus.length
                    ? "Выбрано: " + p.focus.map((m) => muscles[m]).join(", ") + "."
                    : "Сейчас распределение равномерное."}
                </small>
                {body("focus")}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="between">
                <h3>Дни недели</h3>
                <span className="badge">{p.days.length} в нед.</span>
              </div>
              <div className="days">
                {weekDays.map((day, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-pressed={p.days.includes(i)}
                    className={"chip " + (p.days.includes(i) ? "on" : "")}
                    onClick={() => {
                      setFieldErrors((prev) => ({ ...prev, days: "" }))
                      edit({ days: toggle(p.days, i).sort((a, b) => a - b) })
                    }}
                  >
                    {day}
                  </button>
                ))}
              </div>
              {fieldErrors.days && (
                <span className="fieldError" role="alert">
                  {fieldErrors.days}
                </span>
              )}

              <div className="metricControl">
                <div className="between">
                  <h3>Длительность</h3>
                  <div className="metricReadout">
                    <strong>{p.minutes}</strong>
                    <span>мин</span>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Длительность тренировки"
                  min={20}
                  max={120}
                  step={5}
                  value={p.minutes}
                  onChange={(e) => edit({ minutes: Number(e.target.value) })}
                />
                <div className="row wrap">
                  {[20, 30, 45, 60, 75, 90].map((v) => (
                    <button
                      type="button"
                      key={v}
                      className={"chip " + (p.minutes === v ? "on" : "")}
                      onClick={() => edit({ minutes: v })}
                    >
                      {v} мин
                    </button>
                  ))}
                </div>
              </div>

              <h3>Формат программы</h3>
              <button
                type="button"
                role="switch"
                aria-checked={auto}
                className="formatSwitch"
                onClick={() => edit({ style: auto ? choice.recommended : "auto" })}
              >
                Автоматический подбор
                <span />
              </button>
              {formatCard(choice.recommended)}
              {(Object.keys(formats) as (keyof typeof formats)[])
                .filter((v): v is typeof choice.style => v !== "auto" && v !== choice.recommended)
                .map(formatCard)}
            </>
          )}

          {step === 4 && (
            <>
              <div className="row wrap">
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setFieldErrors((prev) => ({ ...prev, gear: "" }))
                    edit({ gear: gear.map((_, i) => i) })
                  }}
                >
                  Весь зал
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setFieldErrors((prev) => ({ ...prev, gear: "" }))
                    edit({ gear: homeGear })
                  }}
                >
                  Дома
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setFieldErrors((prev) => ({ ...prev, gear: "" }))
                    edit({ gear: [14] })
                  }}
                >
                  Только свой вес
                </button>
                <button type="button" className="link" onClick={() => edit({ gear: [] })}>
                  Очистить
                </button>
              </div>
              <small aria-live="polite">
                Выбрано {p.gear.length} из {gear.length}
              </small>
              {fieldErrors.gear && (
                <span className="fieldError" role="alert">
                  {fieldErrors.gear}
                </span>
              )}
              <details className="extraGear">
                <summary>Не нашли свой тренажёр?</summary>
                <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                  <label>
                    Другое оборудование
                    <input
                      maxLength={160}
                      value={p.otherGear ?? ""}
                      placeholder="Например, блочный тренажёр"
                      onChange={(ev) => edit({ otherGear: ev.target.value })}
                    />
                  </label>
                  <small>
                    Название сохранится в профиле. В план попадут только отмеченные варианты из
                    каталога.
                  </small>
                  <div className="row wrap">
                    {searchGear.length >= 2 &&
                      gear.map(
                        (g, i) =>
                          g.toLowerCase().replaceAll("ё", "е").includes(searchGear) && (
                            <button
                              type="button"
                              key={g}
                              disabled={p.gear.includes(i)}
                              className="chip"
                              onClick={() => edit({ gear: [...p.gear, i] })}
                            >
                              {p.gear.includes(i) ? "Выбрано" : "Добавить"} · {g}
                            </button>
                          ),
                      )}
                  </div>
                </div>
              </details>
              <div className="geargrid">
                {gear.map((label, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-pressed={p.gear.includes(i)}
                    aria-label={label}
                    className={p.gear.includes(i) ? "picked" : ""}
                    onClick={() => {
                      setFieldErrors((prev) => ({ ...prev, gear: "" }))
                      edit({ gear: toggle(p.gear, i) })
                    }}
                  >
                    <Gear i={i} />
                    <span>{label}</span>
                    {p.gear.includes(i) && <Check />}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div className="between wrap">
                <small>
                  Если ограничений нет, просто нажмите «Далее». Исключённые группы не появятся в плане и
                  заменах как целевые. Упражнения, где они работают дополнительно, тоже убираются.
                </small>
                <button
                  type="button"
                  aria-pressed={noLegsOn}
                  className={"chip " + (noLegsOn ? "dangerOn" : "")}
                  onClick={() =>
                    edit({
                      avoid: noLegsOn
                        ? p.avoid.filter((m) => !legMuscles.includes(m))
                        : Array.from(new Set([...p.avoid, ...legMuscles])),
                    })
                  }
                >
                  {noLegsOn ? "Вернуть ноги" : "Временно без ног"}
                </button>
              </div>
              {body("avoid")}
              <label>
                Заметка об ограничениях (необязательно)
                <textarea
                  maxLength={600}
                  value={p.limitations}
                  placeholder="Например, щадящий режим после перерыва"
                  onChange={(e) => edit({ limitations: e.target.value })}
                />
              </label>
              <small>
                Заметка включает щадящий режим (меньше подходов и больше запас). Для исключения групп
                мышц используйте карту выше.
              </small>
              {fixes.length > 0 && (
                <div className="alertBox" role="status">
                  <div className="row" style={{ gap: 6 }}>
                    <AlertTriangle size={16} />
                    <b>Обнаружено ограничение расписания</b>
                  </div>
                  {fixes.map((fix, idx) => (
                    <div key={idx} className="between wrap">
                      <span>{fix.message}</span>
                      <button type="button" className="outline" onClick={() => applyFix(fix)}>
                        {fix.label}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 6 && (
            <>
              <div className="noticeBox">
                <b>
                  {goals[p.goal]} · {formats[choice.style][0]}
                </b>
                <small>
                  {weekDays.filter((_, i) => p.days.includes(i)).join(", ")} · {p.minutes} мин ·{" "}
                  {p.focus.length
                    ? "Приоритет: " + p.focus.map((m) => muscles[m]).join(", ")
                    : "Равномерно"}
                  {p.avoid.length ? " · Исключено: " + p.avoid.map((m) => muscles[m]).join(", ") : ""}
                </small>
              </div>

              {fixes.length > 0 && (
                <div className="alertBox" role="status">
                  {fixes.map((fix, idx) => (
                    <div key={idx} className="between wrap">
                      <span>{fix.message}</span>
                      <button type="button" className="outline" onClick={() => applyFix(fix)}>
                        {fix.label}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {split.length > 1 && (
                <div className="stack">
                  <label>
                    Последняя тренировка
                    <select
                      value={
                        p.splitStart === undefined
                          ? ""
                          : (p.splitStart + split.length - 1) % split.length
                      }
                      onChange={(e) =>
                        edit({
                          splitStart:
                            e.target.value === ""
                              ? undefined
                              : (Number(e.target.value) + 1) % split.length,
                        })
                      }
                    >
                      <option value="">Начинаю заново</option>
                      {split.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Начать сплит с
                    <select
                      value={(p.splitStart ?? 0) % split.length}
                      onChange={(e) => edit({ splitStart: Number(e.target.value) })}
                    >
                      {split.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <div className="weekPreview">
                {weekPreview.map((day) => (
                  <div className="previewDay" key={day.date}>
                    <div className="between">
                      <b>
                        {dateLabel(day.date, true)} · {day.title}
                      </b>
                      <span className="badge">{day.ids.length ? day.minutes + " мин" : "Отдых"}</span>
                    </div>
                    {day.ids.length ? (
                      <div className="stack" style={{ gap: 4 }}>
                        {day.ids.map((id) => {
                          const ex = exercise(id)
                          return (
                            <button
                              type="button"
                              key={id}
                              className="between"
                              style={{ padding: "4px 0", textAlign: "left" }}
                              onClick={() => setDetail(id)}
                            >
                              <span>
                                <b style={{ fontSize: 13 }}>{ex.name}</b>
                                <small>
                                  {muscles[ex.main]}
                                  {ex.secondary.length
                                    ? " · доп.: " +
                                      ex.secondary.map((g) => muscles[g].toLowerCase()).join(", ")
                                    : ""}
                                </small>
                              </span>
                              <ChevronRight size={15} />
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <small>День восстановления — подходящие группы заняты или исключены.</small>
                    )}
                  </div>
                ))}
              </div>
              <small>
                Рекомендуем отдельную калибровку. Запишите несколько комфортных подходов с запасом,
                чтобы определить стартовые веса. Проверять максимум не нужно. Можно также вводить вес
                при первом выполнении каждого упражнения.
              </small>
            </>
          )}
        </div>

        {error && <p role="alert">{error}</p>}

        {step < 6 ? (
          <button type="button" className="primary wizardNext" onClick={next}>
            Далее
            <ChevronRight />
          </button>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {calPreview && calPreview.ids.length > 0 && (
              <button type="button" className="primary wizardNext" onClick={() => finish("dedicated")}>
                Пройти калибровочную тренировку
              </button>
            )}
            <button type="button" className="secondary wizardNext" onClick={() => finish("gradual")}>
              Определить веса во время тренировок
            </button>
          </div>
        )}
      </section>

      {detail && <Details id={detail} data={data} close={() => setDetail("")} />}
      {confirmExit && (
        <Modal title="Незавершённая настройка" close={() => setConfirmExit(false)}>
          <p>
            {configured
              ? "Новый план ещё не сохранён. Текущий план остаётся действующим."
              : "Вы ещё не сохранили план. Черновик можно оставить на этом устройстве или сбросить."}
          </p>
          <button type="button" className="primary" onClick={() => setConfirmExit(false)}>
            Продолжить настройку
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              persistDraft(step, p, rawFields, false)
              setConfirmExit(false)
              cancel()
            }}
          >
            Выйти и сохранить черновик
          </button>
          <button
            type="button"
            className="outline danger"
            onClick={() => {
              clearSetupDraft(userId)
              setConfirmExit(false)
              cancel()
            }}
          >
            Сбросить черновик
          </button>
        </Modal>
      )}
    </div>
  )
}
