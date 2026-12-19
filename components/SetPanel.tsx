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
import { Modal } from "./Shared"

const kgText = (value: string | number) => String(value).replace(".", ",")
export const score = (s: { kg?: string | number; reps: string | number }) =>
  (s.kg !== undefined && s.kg !== "" ? kgText(s.kg) + " кг × " : "") + s.reps

export function SetCard({
  m,
  index,
  onAdjust,
  disabled,
}: {
  m: Movement
  index: number
  onAdjust: (patch: Partial<RepSet>) => void
  disabled: boolean
}) {
  const s = m.sets[index],
    goal = goalFor(m, s)
  const mode = effectiveLoadMode(m)
  const own = mode === "bodyweight_extra"
  const work = m.sets.filter((row) => !row.warmup)
  const previous = m.sets.slice(0, index).findLast((row) => row.done && !row.warmup)
  const first = !s.warmup && goal?.kg === undefined && !previous
  const issue = entryIssue(m, s)
  const reps = useRef<HTMLInputElement>(null)
  const caption = s.warmup ? "Разминка" : "Подход " + (work.indexOf(s) + 1) + " из " + work.length

  return (
    <div className="setCard">
      <div className="between">
        <span className="cue">{caption}</span>
        {!s.warmup && (
          <small>
            {m.target.low}–{m.target.high} повт.
          </small>
        )}
      </div>
      {first ? (
        <div className="firstLift">
          <h2>Укажи свой результат</h2>
          <small>Для первого замера подберите комфортный вес с запасом 2–3 повтора.</small>
        </div>
      ) : (
        !s.warmup && (
          <div className="targets">
            {goal?.previous && mode !== "unknown" ? (
              <span>
                Прошлый раз — <b>{score(goal.previous)}</b>
              </span>
            ) : (
              previous && (
                <span>
                  Предыдущий подход <b>{score(previous)}</b>
                </span>
              )
            )}
            <span>
              Цель{" "}
              <b>{goal?.kg !== undefined ? score(goal) : (goal?.reps ?? m.target.low) + " повт."}</b>
            </span>
          </div>
        )
      )}
      <div className="inlineSteppers">
        {(["kg", "reps"] as const).map((field) => {
          const kg = field === "kg"
          const unit = kg ? "вес" : "повторения"
          const change = (delta: number) => {
            if (kg) {
              const next = stepValue(s.kg, "kg", delta * (m.kgStep ?? 1))
              if (own || numberOf(next) > 0) onAdjust({ kg: next })
            } else if (/^\d*$/.test(s.reps)) {
              onAdjust({ reps: String(Math.max(1, Math.min(999, Number(s.reps) + delta))) })
            }
          }
          return (
            <div className="stepperBox" key={field}>
              <label>
                {kg ? "Вес, кг" : "Повторения"}
                <input
                  aria-label={(kg ? weightLabel(m) : "Повторения") + " · " + caption}
                  ref={kg ? undefined : reps}
                  inputMode={kg ? "decimal" : "numeric"}
                  maxLength={kg ? 8 : 3}
                  disabled={disabled}
                  className={
                    s[field].length > 5 ? "longValue" : s[field].length > 3 ? "mediumValue" : ""
                  }
                  placeholder="—"
                  value={kg ? kgText(s.kg) : s.reps}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => onAdjust({ [field]: e.target.value })}
                  enterKeyHint={kg ? "next" : "done"}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return
                    e.preventDefault()
                    if (kg) reps.current?.focus()
                    else e.currentTarget.blur()
                  }}
                />
              </label>
              <div className="stepperControls">
                <button
                  type="button"
                  disabled={disabled || !s[field]}
                  aria-label={"Уменьшить " + unit}
                  onClick={() => change(-1)}
                >
                  <Minus />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={"Увеличить " + unit}
                  onClick={() => change(1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <small className="text-center">
        {own ? "Доп. вес · без отягощения 0 кг" : weightLabel(m).replace(", кг", "")} · шаг{" "}
        {kgText(m.kgStep ?? 1)} кг
      </small>
      {mode === "unknown" ? (
        <small>В старой записи не указан способ ввода веса. Числа не пересчитаны.</small>
      ) : s.warmup ? (
        <small>Не влияет на рабочие веса и рекорды.</small>
      ) : (
        goal?.source !== "first" && goal?.reason && <small>{goal.reason}</small>
      )}
      {issue && (s.kg || s.reps) && (!first || s.kg) && (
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
  const feedback = s.done && !s.warmup
  const mode = effectiveLoadMode(m)
  const own = mode === "bodyweight_extra"

  useEffect(() => {
    if (!manual) return
    document.getElementById("kg" + index)?.focus()
  }, [manual, index])

  return (
    <Modal title="Ваш результат" close={close}>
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
