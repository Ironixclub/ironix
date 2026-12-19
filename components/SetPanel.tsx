import { useEffect, useRef, useState } from "react"
import { Check, Keyboard, Pencil } from "lucide-react"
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
  edit,
  onAdjust,
}: {
  m: Movement
  index: number
  edit: () => void
  onAdjust?: (patch: Partial<RepSet>) => void
}) {
  const s = m.sets[index],
    goal = goalFor(m, s)
  const unknown = !!entryIssue(m, s)
  const filled = !unknown && goal?.kg === undefined
  const work = m.sets.filter((x) => !x.warmup)
  const mode = effectiveLoadMode(m)
  const legacy = mode === "unknown"
  const step = m.kgStep ?? 1
  const own = mode === "bodyweight_extra"

  return (
    <div className="setCard">
      <div className="between">
        <strong>
          {s.warmup ? "Разминка" : "Подход " + (work.indexOf(s) + 1) + " из " + work.length}
        </strong>
        <button type="button" className="link" onClick={edit} aria-label="Точный ввод результата">
          <Pencil size={15} />
          Точный ввод
        </button>
      </div>

      <span className="cue" style={{ textAlign: "center" }}>
        {s.warmup
          ? "Разминочный подход"
          : unknown
            ? "Первый замер · вес не задан"
            : filled
              ? "По текущей записи"
              : "Цель подхода"}
      </span>

      <button
        type="button"
        onClick={edit}
        style={{ flexDirection: "column", gap: 4, padding: "4px 0" }}
        aria-label="Изменить результат"
      >
        <span className={"loadDigits" + (s.kg.length + s.reps.length > 7 ? " compact" : "")}>
          {!unknown && (
            <>
              {own && numberOf(s.kg) === 0 ? "0" : kgText(s.kg)}
              <em>кг</em>
              <i>×</i>
            </>
          )}
          {unknown ? (goal?.reps ?? m.target.low) : s.reps}
          {unknown && <em>повт.</em>}
        </span>
      </button>

      <span className="weightUnit">
        {own && !unknown && numberOf(s.kg) === 0
          ? "Свой вес (без отягощения)"
          : weightLabel(m).replace(", кг", "")}{" "}
        · {s.warmup ? "вне плана" : m.target.low + "–" + m.target.high + " повт."}
      </span>

      {!unknown && onAdjust && (
        <div className="inlineSteppers">
          <div className="stepperBox">
            <small>Вес, кг</small>
            <div className="stepperControls">
              <button
                type="button"
                aria-label="Уменьшить вес"
                onClick={() => {
                  const next = stepValue(s.kg, "kg", -step)
                  if (own || numberOf(next) > 0) onAdjust({ kg: next })
                }}
              >
                −
              </button>
              <strong>{kgText(s.kg)}</strong>
              <button
                type="button"
                aria-label="Увеличить вес"
                onClick={() => onAdjust({ kg: stepValue(s.kg, "kg", step) })}
              >
                +
              </button>
            </div>
          </div>
          <div className="stepperBox">
            <small>Повторения</small>
            <div className="stepperControls">
              <button
                type="button"
                aria-label="Уменьшить повторения"
                onClick={() => {
                  const next = Math.max(1, Number(s.reps) - 1)
                  onAdjust({ reps: String(next) })
                }}
              >
                −
              </button>
              <strong>{s.reps}</strong>
              <button
                type="button"
                aria-label="Увеличить повторения"
                onClick={() => {
                  const next = Math.min(999, Number(s.reps) + 1)
                  onAdjust({ reps: String(next) })
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}

      {goal?.previous && !legacy && (
        <span className="lastScore">Прошлый раз — {score(goal.previous)}</span>
      )}
      <small className="text-center">
        {legacy
          ? "В старой записи не указан способ ввода веса. Числа не пересчитаны."
          : s.warmup
            ? "Не влияет на рабочие веса и рекорды."
            : unknown
              ? "Первый замер: подберите комфортный вес с запасом 2–3 повтора — максимум проверять не нужно. Этот вес станет базой для следующих подходов."
              : filled
                ? "Проверьте значения перед записью."
                : (goal?.reason ?? "Уточните результат подхода.")}
      </small>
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
      <div className="resultFields">
        {goal && <small>План · {goal.kg === undefined ? goal.reps + " повт." : score(goal)}</small>}
        {goal?.source === "first" && !s.warmup && (
          <small>Первый замер: введите комфортный вес без проверки максимума.</small>
        )}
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
