import { useState } from "react"
import { AlertTriangle, ArrowLeft, Check, ChevronRight } from "lucide-react"
import { catalog, gear, goals, groups, levels, muscles, type Muscle } from "@/lib/catalog"
import {
  add,
  localTimezone,
  parseMeasurement,
  profileSchema,
  starter,
  weekDays,
  type Data,
  type Profile,
} from "@/lib/model"
import {
  diagnoseConstraints,
  exampleWeek,
  formatChoice,
  splitDays,
  formats,
  generate,
} from "@/lib/program"
import { Gear, Modal } from "./Shared"
import { Body } from "./Body"
import { clearSetupDraft, readSetupDraft, saveSetupDraft } from "@/lib/storage"

const toggle = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr.filter((v) => v !== x) : [...arr, x])
const legMuscles: Muscle[] = ["quads", "ham", "glutes", "calf"]
const homeGear = [0, 2, 14]
const steps = [
  "О вас",
  "Рост и вес",
  "Телосложение",
  "Опыт и цель",
  "Мышечные группы",
  "Расписание",
  "Формат программы",
  "Оборудование",
  "Ограничения",
]
const levelDescriptions = [
  "До 6 месяцев регулярных тренировок или возврат после перерыва.",
  "От 6 месяцев до 2 лет уверенной работы с базовыми движениями.",
  "Более 2 лет системных силовых тренировок.",
]
const buildHints: Record<"m" | "f", { label: string; approx: string }[]> = {
  m: [
    { label: "Рельефный", approx: "ориентир ~10–14%" },
    { label: "Средний", approx: "ориентир ~15–22%" },
    { label: "Плотнее", approx: "ориентир ~23%+" },
  ],
  f: [
    { label: "Рельефный", approx: "ориентир ~18–22%" },
    { label: "Средний", approx: "ориентир ~23–30%" },
    { label: "Плотнее", approx: "ориентир ~31%+" },
  ],
}

function parseDecimal(raw: string): number | null {
  const clean = raw.trim().replace(",", ".")
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null
  const n = Number(clean)
  return Number.isFinite(n) ? n : null
}

function SmartMetricInput({
  id,
  label,
  unit,
  sliderMin,
  sliderMax,
  hardMin,
  hardMax,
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
  sliderMin: number
  sliderMax: number
  hardMin: number
  hardMax: number
  step: number
  value: number
  text: string
  error?: string
  onText: (raw: string) => void
  onStep: (next: number) => void
}) {
  const [wide, setWide] = useState(() => !!value && (value < sliderMin || value > sliderMax))
  const curMin = wide ? hardMin : sliderMin
  const curMax = wide ? hardMax : sliderMax
  const sliderVal = Math.min(curMax, Math.max(curMin, value || Math.round((curMin + curMax) / 2)))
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
      <div className="stepperRow">
        <button
          type="button"
          className="circle"
          aria-label={"Уменьшить " + label.toLowerCase()}
          onClick={() => onStep(Math.max(hardMin, Number(((value || sliderVal) - step).toFixed(1))))}
        >
          −
        </button>
        <input
          id={id}
          type="text"
          inputMode={step < 1 ? "decimal" : "numeric"}
          placeholder={sliderMin + "–" + sliderMax}
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
        <button
          type="button"
          className="circle"
          aria-label={"Увеличить " + label.toLowerCase()}
          onClick={() => onStep(Math.min(hardMax, Number(((value || sliderVal) + step).toFixed(1))))}
        >
          +
        </button>
      </div>
      <input
        type="range"
        aria-label={label + " — ползунок"}
        min={curMin}
        max={curMax}
        step={step}
        value={sliderVal}
        onChange={(e) => onStep(Number(e.target.value))}
      />
      <div className="between">
        <small>
          {curMin}–{curMax} {unit}
        </small>
        <button type="button" className="link" style={{ minHeight: 32 }} onClick={() => setWide(!wide)}>
          {wide ? `Обычный диапазон (${sliderMin}–${sliderMax})` : "Другое значение"}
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
  onDraftChange,
}: {
  userId: string
  data: Data
  profile?: Profile
  today: string
  save: (p: Profile, mode: "gradual" | "dedicated", bodyFat?: number) => void
  cancel: () => void
  onDraftChange?: () => void
}) {
  const configured = !!profile?.name && profileSchema.safeParse(profile).success
  const [initialDraft] = useState(() => readSetupDraft(userId))
  const [step, set] = useState(() => Math.min(steps.length - 1, initialDraft?.step ?? 0))
  const [p, change] = useState<Profile>(
    () =>
      initialDraft?.profile ??
      (configured && profile
        ? profile
        : { ...starter(today), level: 0, days: [], minutes: 60, start: today }),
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
  const [exSearch, setExSearch] = useState("")
  const [figureGroup, setFigureGroup] = useState<"m" | "f">(
    () => (p.sex === "female" || p.buildView?.startsWith("f") ? "f" : "m"),
  )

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
    onDraftChange?.()
  }

  const choice = formatChoice(p, data)
  const split = splitDays(choice.style)
  const auto = !p.style || p.style === "auto"
  const fixes = diagnoseConstraints(p, data)
  const searchGear = (p.otherGear ?? "").trim().toLowerCase().replaceAll("ё", "е")
  const noLegsOn = legMuscles.every((m) => p.avoid.includes(m))
  const allFocusOn = groups.every((m) => p.focus.includes(m))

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
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  function validateStep1(): boolean {
    const errs: Record<string, string> = {}
    const heightVal = parseDecimal(rawFields.height)
    if (heightVal === null || heightVal < 80 || heightVal > 250) {
      errs.height = "Укажите рост от 80 до 250 см."
    }
    const weightVal = parseDecimal(rawFields.weight)
    if (weightVal === null || weightVal < 20 || weightVal > 400) {
      errs.weight = "Укажите вес от 20 до 400 кг."
    }
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  function validateStep2(): boolean {
    if (
      rawFields.bodyFat &&
      rawFields.bodyFat !== "?" &&
      parseMeasurement("bodyFat", rawFields.bodyFat) === undefined
    ) {
      setFieldErrors({ bodyFat: "Введите число больше 0 и меньше 100 (до 2 знаков после запятой)." })
      return false
    }
    setFieldErrors({})
    return true
  }

  function next() {
    setError("")
    if (step === 0) {
      if (!validateStep0()) return
      if (p.sex === "female") setFigureGroup("f")
      else if (p.sex === "male") setFigureGroup("m")
    }
    if (step === 1 && !validateStep1()) return
    if (step === 2 && !validateStep2()) return
    if (step === 5 && !p.days.length) {
      setFieldErrors({ days: "Выберите хотя бы один тренировочный день." })
      return
    }
    if (step === 7 && !p.gear.length) {
      setFieldErrors({ gear: "Выберите хотя бы один вариант. Можно выбрать «Свой вес»." })
      return
    }
    if (step < steps.length - 1) {
      moveStep(step + 1)
      return
    }
    finish()
  }

  function finish(skipRestrictions = false) {
    const finalProfile = skipRestrictions ? { ...p, avoid: [], limitations: "" } : p
    const result = profileSchema.safeParse({
      ...finalProfile,
      name: finalProfile.name.trim(),
      buildView: finalProfile.age >= 19 ? finalProfile.buildView : undefined,
      timezone: finalProfile.timezone ?? localTimezone(),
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
    const mode = configured && !data.settings?.needsCalibration ? "gradual" : "dedicated"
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
      moveStep(5)
    } else if (fix.action === "unblock") {
      requestExit()
    }
  }

  const formatCard = (style: typeof choice.style) => {
    const recommended = style === choice.recommended,
      selected = auto ? recommended : p.style === style
    const preview = p.days.length ? exampleWeek(style, p, data, add(today, 0)) : ""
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
          <small>{formats[style][1]}</small>
          {preview && <small>{preview}</small>}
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
        <h2>Настройка</h2>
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

              <div className="metricControl">
                <div className="between">
                  <label htmlFor="setup-age" style={{ fontWeight: 600 }}>
                    Возраст
                  </label>
                  <div className="metricReadout">
                    <strong>{p.age || "—"}</strong>
                    <span>лет</span>
                  </div>
                </div>
                <div className="stepperRow">
                  <button
                    type="button"
                    className="circle"
                    aria-label="Уменьшить возраст"
                    onClick={() => stepMetric("age", Math.max(10, (p.age || 25) - 1))}
                  >
                    −
                  </button>
                  <input
                    id="setup-age"
                    type="text"
                    inputMode="numeric"
                    placeholder="Например, 28"
                    value={rawFields.age}
                    onChange={(e) => updateMetric("age", e.target.value)}
                  />
                  <button
                    type="button"
                    className="circle"
                    aria-label="Увеличить возраст"
                    onClick={() => stepMetric("age", Math.min(100, (p.age || 25) + 1))}
                  >
                    +
                  </button>
                </div>
                {fieldErrors.age && (
                  <span className="fieldError" role="alert">
                    {fieldErrors.age}
                  </span>
                )}
              </div>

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
              </fieldset>
            </>
          )}

          {step === 1 && (
            <>
              <SmartMetricInput
                id="setup-height"
                label="Рост"
                unit="см"
                sliderMin={150}
                sliderMax={200}
                hardMin={80}
                hardMax={250}
                step={1}
                value={p.height}
                text={rawFields.height}
                error={fieldErrors.height}
                onText={(v) => updateMetric("height", v)}
                onStep={(n) => stepMetric("height", n)}
              />
              <SmartMetricInput
                id="setup-weight"
                label="Вес"
                unit="кг"
                sliderMin={45}
                sliderMax={120}
                hardMin={20}
                hardMax={400}
                step={0.5}
                value={p.weight}
                text={rawFields.weight}
                error={fieldErrors.weight}
                onText={(v) => updateMetric("weight", v)}
                onStep={(n) => stepMetric("weight", n)}
              />
            </>
          )}

          {step === 2 && (
            <>
              {p.age >= 19 && p.age <= 100 ? (
                <>
                  <small>
                    Выберите похожий силуэт для ориентира. Визуальная оценка приблизительна и не заменяет
                    точное измерение.
                  </small>
                  <div className="switcher">
                    {(
                      [
                        ["m", "Мужские"],
                        ["f", "Женские"],
                      ] as const
                    ).map(([g, label]) => (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={figureGroup === g}
                        onClick={() => setFigureGroup(g)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="silhouettes">
                    {([1, 2, 3] as const).map((n, i) => {
                      const v = (figureGroup + n) as Profile["buildView"]
                      const info = buildHints[figureGroup][i]
                      return (
                        <button
                          type="button"
                          key={v}
                          aria-label={info.label + ", " + info.approx}
                          aria-pressed={p.buildView === v}
                          onClick={() => edit({ buildView: p.buildView === v ? undefined : v })}
                        >
                          <span
                            style={{
                              backgroundPosition:
                                [12, 50, 88][i] + "% " + (figureGroup === "m" ? 0 : 100) + "%",
                            }}
                          />
                          <b style={{ margin: "4px 0 2px", fontSize: 13 }}>{info.label}</b>
                          <small style={{ fontSize: 11 }}>{info.approx}</small>
                        </button>
                      )
                    })}
                  </div>
                  <details className="technique">
                    <summary>Знаю точный процент жира</summary>
                    <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                      <label>
                        Процент жира, %
                        <input
                          inputMode="decimal"
                          placeholder="Например, 18"
                          value={rawFields.bodyFat && rawFields.bodyFat !== "?" ? rawFields.bodyFat : ""}
                          maxLength={6}
                          onChange={(e) => setFat(e.target.value)}
                          aria-invalid={!!fieldErrors.bodyFat}
                        />
                      </label>
                      {fieldErrors.bodyFat && (
                        <span className="fieldError" role="alert">
                          {fieldErrors.bodyFat}
                        </span>
                      )}
                    </div>
                  </details>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      edit({ buildView: undefined })
                      setFat(undefined)
                      moveStep(3)
                    }}
                  >
                    Не знаю / пропустить
                  </button>
                </>
              ) : (
                <div className="noticeBox">
                  <b>Оценка состава тела доступна с 19 лет</b>
                  <small>Этот шаг необязателен и не влияет на расчёт вашей программы тренировок.</small>
                </div>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <h3>Уровень подготовки</h3>
              {levels.map((label, i) => (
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
              <h3 style={{ marginTop: 6 }}>Основная цель</h3>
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
                  Для снижения веса подберём умеренный объём с запасом сил. Дефицит калорий
                  автоматически не задаётся.
                </small>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <div className="between wrap">
                <small>
                  Отметьте группы, на которых хотите сделать акцент, или выберите все сразу.
                </small>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className={"chip " + (allFocusOn ? "on" : "")}
                    aria-pressed={allFocusOn}
                    onClick={() => edit({ focus: allFocusOn ? [] : [...groups] })}
                  >
                    {allFocusOn ? "Сбросить всё" : "Выбрать всё"}
                  </button>
                  {p.focus.length > 0 && !allFocusOn && (
                    <button type="button" className="link" onClick={() => edit({ focus: [] })}>
                      Равномерно
                    </button>
                  )}
                </div>
              </div>
              {body("focus")}
            </>
          )}

          {step === 5 && (
            <>
              <div className="between">
                <h3>Дни тренировок</h3>
                <span className="badge">{p.days.length} в нед.</span>
              </div>
              <small>Выберите дни недели, когда планируете тренироваться.</small>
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

              <div className="metricControl" style={{ marginTop: 6 }}>
                <div className="between">
                  <h3>Стандартная длительность</h3>
                  <div className="metricReadout">
                    <strong>{p.minutes}</strong>
                    <span>мин</span>
                  </div>
                </div>
                <small>Перед любой тренировкой длительность можно быстро изменить под ваш день.</small>
                <div className="row wrap">
                  {[30, 45, 60, 75, 90].map((v) => (
                    <button
                      type="button"
                      key={v}
                      aria-pressed={p.minutes === v}
                      className={"chip " + (p.minutes === v ? "on" : "")}
                      onClick={() => edit({ minutes: v })}
                    >
                      {v} мин
                    </button>
                  ))}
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
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <small>Выберите схему распределения упражнений по дням.</small>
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
              {split.length > 1 && (
                <label style={{ marginTop: 6 }}>
                  Начать цикл с дня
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
              )}
              {p.style === "groups" && p.days.length > 0 && (
                <div className="panel content stack" style={{ gap: 10, marginTop: 8 }}>
                  <div className="between wrap">
                    <div>
                      <b>Свой сплит по дням недели</b>
                      <small style={{ display: "block" }}>
                        Назначьте мышечные группы каждому дню или оставьте пустым для готового сплита.
                      </small>
                    </div>
                    {p.customSplit && Object.keys(p.customSplit).length > 0 && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => edit({ customSplit: undefined })}
                      >
                        Сбросить
                      </button>
                    )}
                  </div>
                  {p.days.map((dayIdx) => {
                    const key = String(dayIdx)
                    const assigned = (p.customSplit?.[key] ?? []) as Muscle[]
                    return (
                      <div key={key} className="stack" style={{ gap: 6 }}>
                        <small>
                          <b>{weekDays[dayIdx]}</b>
                          {assigned.length
                            ? " · " + assigned.map((m) => muscles[m]).join(", ")
                            : " · автоматически"}
                        </small>
                        <div className="row wrap" style={{ gap: 6 }}>
                          {groups
                            .filter((m) => !p.avoid.includes(m))
                            .map((m) => {
                              const on = assigned.includes(m)
                              return (
                                <button
                                  key={m}
                                  type="button"
                                  className={"chip " + (on ? "on" : "")}
                                  aria-pressed={on}
                                  style={{ minHeight: 32, fontSize: 12 }}
                                  onClick={() => {
                                    const nextList = toggle(assigned, m)
                                    const nextSplit = { ...(p.customSplit ?? {}) }
                                    if (nextList.length) nextSplit[key] = nextList
                                    else delete nextSplit[key]
                                    edit({
                                      customSplit: Object.keys(nextSplit).length
                                        ? nextSplit
                                        : undefined,
                                    })
                                  }}
                                >
                                  {muscles[m]}
                                </button>
                              )
                            })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              <div className="stack" style={{ gap: 6, marginTop: 8 }}>
                <h3>Разнообразие упражнений</h3>
                <div className="optionTabs">
                  {(
                    [
                      ["stable", "Стабильно"],
                      ["balanced", "Баланс"],
                      ["varied", "Разнообразно"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={(p.variety ?? "balanced") === val}
                      onClick={() => edit({ variety: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small>
                  Стабильно — минимум ротаций для точного прогресса весов. Разнообразно — больше
                  вариаций между тренировками.
                </small>
              </div>
              <details className="technique" style={{ marginTop: 6 }}>
                <summary>
                  Предпочтительные упражнения
                  {p.selectedExercises?.length ? ` (${p.selectedExercises.length})` : " (необязательно)"}
                </summary>
                <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                  <input
                    type="search"
                    aria-label="Поиск упражнений для программы"
                    placeholder="Найти упражнение (например, жим штанги лёжа)"
                    value={exSearch}
                    onChange={(e) => setExSearch(e.target.value)}
                  />
                  <div className="row wrap" style={{ gap: 6 }}>
                    {catalog
                      .filter((ex) => {
                        if ([ex.main, ...ex.secondary].some((g) => p.avoid.includes(g))) return false
                        const q = exSearch.trim().toLowerCase().replaceAll("ё", "е")
                        if (!q) return true
                        return [ex.name, muscles[ex.main]]
                          .join(" ")
                          .toLowerCase()
                          .replaceAll("ё", "е")
                          .includes(q)
                      })
                      .slice(0, exSearch.trim() ? 69 : 30)
                      .map((ex) => {
                        const picked = (p.selectedExercises ?? []).includes(ex.id)
                        return (
                          <button
                            key={ex.id}
                            type="button"
                            className={"chip " + (picked ? "on" : "")}
                            aria-pressed={picked}
                            onClick={() =>
                              edit({
                                selectedExercises: toggle(p.selectedExercises ?? [], ex.id),
                              })
                            }
                          >
                            {ex.name}
                          </button>
                        )
                      })}
                  </div>
                </div>
              </details>
            </>
          )}

          {step === 7 && (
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
                    Найти или записать оборудование
                    <input
                      maxLength={160}
                      value={p.otherGear ?? ""}
                      placeholder="Например, блочный тренажёр"
                      onChange={(ev) => edit({ otherGear: ev.target.value })}
                    />
                  </label>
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

          {step === 8 && (
            <>
              <small>
                Если ограничений нет, нажмите «Пропустить». При травмах отметьте мышцы, которые нужно
                временно исключить.
              </small>
              <button
                type="button"
                className="secondary"
                onClick={() => finish(true)}
              >
                Пропустить — ограничений нет
              </button>
              <div className="between wrap">
                <h3>Исключить группы мышц</h3>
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
                Заметка для щадящего режима (необязательно)
                <textarea
                  maxLength={600}
                  value={p.limitations}
                  placeholder="Например, восстановление после перерыва"
                  onChange={(e) => edit({ limitations: e.target.value })}
                />
              </label>
              {fixes.length > 0 && (
                <div className="alertBox" role="status">
                  <div className="row" style={{ gap: 6 }}>
                    <AlertTriangle size={16} />
                    <b>Конфликт настроек</b>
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
        </div>

        {error && <p role="alert">{error}</p>}

        {step < steps.length - 1 ? (
          <button type="button" className="primary wizardNext" onClick={next}>
            Далее
            <ChevronRight />
          </button>
        ) : (
          <button type="button" className="primary wizardNext" onClick={() => finish(false)}>
            {configured && !data.settings?.needsCalibration
              ? "Сохранить программу"
              : "Сохранить и перейти к калибровке"}
          </button>
        )}
      </section>

      {confirmExit && (
        <Modal title="Незавершённая настройка" close={() => setConfirmExit(false)}>
          <p>
            {configured
              ? "Новый план ещё не сохранён. Текущий план остаётся действующим."
              : "Вы ещё не сохранили анкету. Черновик можно оставить на устройстве или сбросить."}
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
              onDraftChange?.()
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
