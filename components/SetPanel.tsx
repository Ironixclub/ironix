import { useEffect, useRef, useState } from "react"
import { Check, Keyboard, Minus, Plus } from "lucide-react"
import type { Movement, RepSet } from "@/lib/model"
import {
  effectiveLoadMode,
  entryIssue,
  goalFor,
  numberOf,
  stepValue,
  weightLabel,
} from "@/lib/training"
import {
  calculateBarbellPlates,
  DEFAULT_BARBELL_KG,
  fmtKg,
  formatPlatesPerSide,
  isBarbellExercise,
} from "@/lib/plates"
import { Modal } from "./Shared"

const kgText = (value: string | number) => String(value).replace(".", ",")
export const score = (s: { kg?: string | number; reps: string | number }) =>
  (s.kg !== undefined && s.kg !== "" ? kgText(s.kg) + " кг × " : "") + s.reps

export function SetCard({
  m,
  index,
  onEditActual,
  barbellKg = DEFAULT_BARBELL_KG,
  plateInventory,
}: {
  m: Movement
  index: number
  onEditActual: (patch: Partial<RepSet>) => void
  barbellKg?: number
  plateInventory?: number[]
}) {
  const s = m.sets[index],
    goal = goalFor(m, s),
    mode = effectiveLoadMode(m)
  const [barWeight, setBarWeight] = useState(barbellKg)
  const work = m.sets.filter((row) => !row.warmup)
  const previous = m.sets.slice(0, index).findLast((row) => row.done && !row.warmup)
  const issue = entryIssue(m, s)
  const own = mode === "bodyweight_extra"
  const step = m.kgStep ?? 2.5
  const showPlates = isBarbellExercise(m.id) && mode !== "per_dumbbell" && mode !== "bodyweight_extra"
  const targetWeightNum =
    s.kg && Number.isFinite(numberOf(s.kg)) && numberOf(s.kg) > 0
      ? numberOf(s.kg)
      : goal?.kg && goal.kg > 0
        ? goal.kg
        : 0
  const plateCalc =
    showPlates && targetWeightNum > 0
      ? calculateBarbellPlates(targetWeightNum, barWeight, plateInventory)
      : undefined

  function nudgeKg(dir: number) {
    const base = s.kg && Number.isFinite(numberOf(s.kg)) ? s.kg : own ? "0" : String(goal?.kg ?? 10)
    const next = stepValue(base, "kg", dir * step)
    if (numberOf(next) <= 1500 && (numberOf(next) > 0 || (own && numberOf(next) === 0))) {
      onEditActual({ kg: next })
    }
  }

  function nudgeReps(dir: number) {
    const cur = Number(s.reps) || goal?.reps || m.target.low
    const next = Math.max(1, Math.min(999, cur + dir))
    onEditActual({ reps: String(next) })
  }

  return (
    <div className="setCard assignment gymSetCard" key={index}>
      <div className="between">
        <span className="cue">
          {s.warmup ? "Разминка" : "Подход " + (work.indexOf(s) + 1) + " из " + work.length}
        </span>
        {!s.warmup && (
          <small className="planTag">
            {goal?.kg !== undefined
              ? "План · " + (own && goal.kg === 0 ? "Свой вес × " + goal.reps : score(goal))
              : "Цель · " + m.target.low + "–" + m.target.high + " повт."}
          </small>
        )}
      </div>

      {/* Direct actual kg & reps entry right on the workout card */}
      <div className="gymInputs">
        <div className="gymField">
          <small>{own ? "Доп. вес, кг" : weightLabel(m).replace(", кг", "") + ", кг"}</small>
          <div className="gymStepper">
            <button
              type="button"
              className="circle small"
              aria-label="Уменьшить вес"
              onClick={() => nudgeKg(-1)}
            >
              <Minus size={16} />
            </button>
            <input
              aria-label={weightLabel(m)}
              inputMode="decimal"
              maxLength={8}
              placeholder={own ? "0" : "кг"}
              value={s.kg}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditActual({ kg: e.target.value })}
            />
            <button
              type="button"
              className="circle small"
              aria-label="Увеличить вес"
              onClick={() => nudgeKg(1)}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div className="gymField">
          <small>Повторения</small>
          <div className="gymStepper">
            <button
              type="button"
              className="circle small"
              aria-label="Уменьшить повторения"
              onClick={() => nudgeReps(-1)}
            >
              <Minus size={16} />
            </button>
            <input
              aria-label="Повторения"
              inputMode="numeric"
              maxLength={3}
              placeholder={String(goal?.reps ?? m.target.low)}
              value={s.reps}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditActual({ reps: e.target.value })}
            />
            <button
              type="button"
              className="circle small"
              aria-label="Увеличить повторения"
              onClick={() => nudgeReps(1)}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="between wrap" style={{ gap: 6 }}>
        {goal?.previous ? (
          <small>
            Прошлый раз · <b>{score(goal.previous)}</b>
          </small>
        ) : previous ? (
          <small>
            Предыдущий · <b>{score(previous)}</b>
          </small>
        ) : (
          <small>
            {mode === "per_dumbbell" && s.kg
              ? "2 × " + kgText(s.kg) + " кг"
              : own
                ? "Без доп. веса — 0 кг"
                : "Запишите фактический результат"}
          </small>
        )}
        {goal?.reason && (
          <details className="whyInline">
            <summary>Почему так?</summary>
            <p>{goal.reason}</p>
          </details>
        )}
      </div>

      {plateCalc && (
        <div className="noticeBox stack" style={{ gap: 6, marginTop: 6 }} aria-label="Расчёт блинов на штангу">
          <div className="between wrap" style={{ gap: 6 }}>
            <small>
              <b>Блины на каждую сторону</b> (гриф {fmtKg(barWeight)} кг)
            </small>
            <div className="row" style={{ gap: 4 }}>
              {[20, 15, 10].map((bw) => (
                <button
                  key={bw}
                  type="button"
                  className={"chip " + (barWeight === bw ? "on" : "")}
                  style={{ minHeight: 28, padding: "2px 8px", fontSize: 12 }}
                  onClick={() => setBarWeight(bw)}
                >
                  {bw} кг
                </button>
              ))}
            </div>
          </div>
          {plateCalc.status === "exact" && (
            <small>
              По {fmtKg(plateCalc.perSideKg)} кг на сторону: <b>{formatPlatesPerSide(plateCalc.perSide)}</b>
            </small>
          )}
          {plateCalc.status === "bar_only" && (
            <small>
              Только пустой гриф <b>{fmtKg(barWeight)} кг</b> (без блинов).
            </small>
          )}
          {(plateCalc.status === "rounded" || plateCalc.status === "below_bar") && (
            <>
              <small>{plateCalc.warning}</small>
              <div className="row wrap" style={{ gap: 6 }}>
                {plateCalc.lowerOption && (
                  <button
                    type="button"
                    className="chip"
                    style={{ minHeight: 30, fontSize: 12 }}
                    onClick={() => onEditActual({ kg: kgText(plateCalc.lowerOption!.totalKg) })}
                  >
                    {fmtKg(plateCalc.lowerOption.totalKg)} кг ({formatPlatesPerSide(plateCalc.lowerOption.perSide)})
                  </button>
                )}
                {plateCalc.upperOption && (
                  <button
                    type="button"
                    className="chip"
                    style={{ minHeight: 30, fontSize: 12 }}
                    onClick={() => onEditActual({ kg: kgText(plateCalc.upperOption!.totalKg) })}
                  >
                    {fmtKg(plateCalc.upperOption.totalKg)} кг ({formatPlatesPerSide(plateCalc.upperOption.perSide)})
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {issue && s.kg && (
        <small role="status" className="fieldError">
          {issue}
        </small>
      )}
    </div>
  )
}

export function SetTable({
  m,
  index,
  edit,
}: {
  m: Movement
  index: number
  edit: (i: number) => void
}) {
  const rows = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = rows.current
    if (!box) return
    const active = box.querySelector<HTMLElement>('[aria-current="step"]')
    box.scrollTop = active
      ? Math.max(0, active.offsetTop + active.clientHeight - box.clientHeight)
      : box.scrollHeight
  }, [index, m.sets.length])
  let n = 0
  return (
    <div className="setLog">
      <div className="logLine">
        <span>Подход</span>
        <span>План</span>
        <span>Факт</span>
      </div>
      <div ref={rows} className="logRows">
        {m.sets.map((s, i) => {
          const label = s.warmup ? "Разм." : String(++n)
          const g = goalFor(m, s)
          const cells = (
            <>
              <b>{label}</b>
              <span>{g ? (g.kg === undefined ? g.reps + " повт." : score(g)) : "—"}</span>
              <span>
                {s.done ? (
                  <>
                    {score(s)} <Check size={14} />
                  </>
                ) : i === index ? (
                  "Сейчас"
                ) : (
                  "—"
                )}
              </span>
            </>
          )
          return s.done ? (
            <button
              className="logLine"
              key={i}
              aria-label={s.warmup ? "Исправить разминку " + (i + 1 - n) : "Исправить подход " + n}
              onClick={() => edit(i)}
            >
              {cells}
            </button>
          ) : (
            <div key={i} className="logLine" aria-current={i === index ? "step" : undefined}>
              {cells}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Feedback({
  s,
  index,
  change,
}: {
  s: RepSet
  index: number
  change: (patch: Partial<RepSet>) => void
}) {
  if (!s.done || s.warmup) return null
  return (
    <div className="feedback">
      <div>
        {["Легко", "Умеренно", "Тяжело"].map((v, i) => (
          <button
            type="button"
            key={v}
            aria-pressed={s.effort === v}
            onClick={() => change({ effort: s.effort === v ? "" : v })}
          >
            {i === 1 ? "Нормально" : v}
          </button>
        ))}
      </div>
      <label className="between">
        Запас повторений
        <select
          style={{ width: 132 }}
          value={s.rir}
          aria-label={"Запас " + (index + 1)}
          onChange={(ev) => change({ rir: ev.target.value })}
        >
          <option value="">Не указан</option>
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n}
              {n === 5 ? "+" : ""}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

function Choices({
  value,
  step,
  min,
  max,
  choose,
}: {
  value: string
  step: number
  min: number
  max: number
  choose: (n: string) => void
}) {
  const [center] = useState(() => numberOf(value))
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rail.current,
      active = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !active) return
    const frame = requestAnimationFrame(() => {
      el.scrollLeft = active.offsetLeft + (active.offsetWidth - el.clientWidth) / 2
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div ref={rail} className="choiceRail">
      {Array.from({ length: 15 }, (_, i) => +(center + (i - 7) * step).toFixed(3))
        .filter((n) => n >= min && n <= max)
        .map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={n === numberOf(value)}
            onClick={() => choose(kgText(n))}
          >
            {kgText(n)}
          </button>
        ))}
    </div>
  )
}

export function ResultSheet({
  m,
  index,
  value,
  change,
  close,
  submit,
  remove,
}: {
  m: Movement
  index: number
  value: RepSet
  change: (v: Partial<RepSet>) => void
  close: () => void
  submit: () => void
  remove: () => void
}) {
  const s = m.sets[index],
    goal = goalFor(m, s)
  const number = m.sets.slice(0, index + 1).filter((row) => !!row.warmup === !!s.warmup).length
  const [manual, toggle] = useState(!!entryIssue(m, s) || !!entryIssue(m, value))
  const error = entryIssue(m, value)
  const step = m.kgStep ?? 1
  function adjust(k: "kg" | "reps", diff: number) {
    if (k === "reps")
      change({ reps: String(Math.max(1, Math.min(999, (Number(value.reps) || 0) + diff))) })
    else {
      const next = stepValue(value.kg, "kg", diff * step)
      if (numberOf(next) <= 1500 && (numberOf(next) > 0 || (own && numberOf(next) === 0)))
        change({ kg: next })
    }
  }
  const feedback = s.done && !s.warmup
  const mode = effectiveLoadMode(m)
  const own = mode === "bodyweight_extra"

  useEffect(() => {
    if (!manual) return
    document.getElementById("kg" + index)?.focus()
  }, [manual, index])

  return (
    <Modal title="Фактический результат" close={close}>
      <div className={manual ? "resultFields direct" : "resultFields"}>
        {goal && <small>План · {goal.kg === undefined ? goal.reps + " повт." : score(goal)}</small>}
        {goal?.source === "first" && !s.warmup && (
          <small>Первый замер: введите комфортный вес без проверки максимума.</small>
        )}
        <div className="resultPair">
          {(["kg", "reps"] as const).map((k) => {
            const kg = k === "kg",
              label = kg ? weightLabel(m) : "Повторения"
            return (
              <div key={k} className="stack" style={{ gap: 6 }}>
                <div className="between">
                  <b>{label}</b>
                  {!manual && <strong>{kgText(value[k])}</strong>}
                </div>
                {manual ? (
                  <input
                    id={k + index}
                    aria-label={label + (s.warmup ? " · Разминка " : " · Подход ") + number}
                    inputMode={kg ? "decimal" : "numeric"}
                    maxLength={kg ? 8 : 3}
                    value={value[k]}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => change({ [k]: e.target.value })}
                    enterKeyHint={kg ? "next" : "done"}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        if (kg) document.getElementById("reps" + index)?.focus()
                        else if (!error) submit()
                      }
                    }}
                  />
                ) : (
                  <Choices
                    value={value[k]}
                    step={kg ? step : 1}
                    min={kg ? (own ? 0 : 0.001) : 1}
                    max={kg ? 1500 : 999}
                    choose={(v) => change({ [k]: v })}
                  />
                )}
                <div className="entryNudge">
                  <button type="button" aria-label={"Уменьшить " + label} onClick={() => adjust(k, -1)}>
                    <Minus size={18} />
                  </button>
                  <small>±{kg ? kgText(step) + " кг" : "1"}</small>
                  <button type="button" aria-label={"Увеличить " + label} onClick={() => adjust(k, 1)}>
                    <Plus size={18} />
                  </button>
                </div>
                {kg && mode === "per_dumbbell" && !entryIssue(m, { ...value, reps: "1" }) && (
                  <small>2 × {kgText(value.kg)} кг</small>
                )}
              </div>
            )
          })}
        </div>
        {m.id === "curl" && mode === "per_dumbbell" && (
          <small>По очереди — сумма повторений обеих рук.</small>
        )}
        {!manual && (
          <>
            <small>Шаг {kgText(step)} кг · варианты ввода, наличие в зале уточните.</small>
            <button type="button" className="link self-start" onClick={() => toggle(true)}>
              <Keyboard size={16} />
              Ввести вручную
            </button>
          </>
        )}
        {feedback && <Feedback s={value} index={number - 1} change={change} />}
        {error && (
          <small id="set-issue" role="status" className="fieldError">
            {error}
          </small>
        )}
        <button type="button" className="primary saveResult" disabled={!!error} onClick={submit}>
          {error ? "Сохранить" : "Сохранить " + score(value)}
        </button>
        {s.done && (
          <button type="button" className="link danger" onClick={remove}>
            Удалить {s.warmup ? "разминку" : "подход"} {number}
          </button>
        )}
      </div>
    </Modal>
  )
}
