import { useEffect, useRef, useState } from "react"
import { Check, Keyboard, Pencil } from "lucide-react"
import type { Movement, RepSet } from "@/lib/model"
import { bodyweight } from "@/lib/catalog"
import { entryIssue, goalFor, numberOf, pair, weightLabel } from "@/lib/training"
import { Modal } from "./Shared"

const kgText = (value: string | number) => String(value).replace(".", ",")
export const score = (s: { kg?: string | number; reps: string | number }) =>
  (s.kg !== undefined && s.kg !== "" ? kgText(s.kg) + " кг × " : "") + s.reps
export function SetCard({ m, index, edit }: { m: Movement; index: number; edit: () => void }) {
  const s = m.sets[index],
    goal = goalFor(m, s)
  const unknown = !!entryIssue(m, s)
  const filled = !unknown && goal?.kg === undefined
  const work = m.sets.filter((x) => !x.warmup)
  const legacy = pair(m.id) && !m.perDumbbell
  return (
    <button className="setCard" onClick={edit} title="Изменить результат">
      <span className="between">
        <strong>
          {s.warmup ? "Разминка" : "Подход " + (work.indexOf(s) + 1) + " из " + work.length}
        </strong>
        <Pencil size={16} />
      </span>
      <span className="cue">
        {s.warmup
          ? "Разминочный подход"
          : unknown
            ? "Определим стартовый вес"
            : filled
              ? "По текущей записи"
              : "План IRONIX"}
      </span>
      <span className={"loadDigits" + (s.kg.length + s.reps.length > 7 ? " compact" : "")}>
        {!unknown && (
          <>
            {kgText(s.kg)}
            <em>кг</em>
            <i>×</i>
          </>
        )}
        {unknown ? (goal?.reps ?? m.target.low) : s.reps}
        {unknown && <em>повт.</em>}
      </span>
      <span className="weightUnit">
        {weightLabel(m).replace(", кг", "")} ·{" "}
        {s.warmup ? "вне плана" : m.target.low + "–" + m.target.high + " повт."}
      </span>
      {goal?.previous && !legacy && (
        <span className="lastScore">Прошлый раз — {score(goal.previous)}</span>
      )}
      <small>
        {legacy
          ? "В старой записи не указан способ ввода веса. Числа не пересчитаны."
          : s.warmup
            ? "Не влияет на рабочие веса и рекорды."
            : filled
              ? "Проверьте значения перед записью."
              : (goal?.reason ?? "Исходное задание не сохранено. Уточните результат.")}
      </small>
    </button>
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
        <span>Результат</span>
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
                    {score(s)} <Check />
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
    // The parent dialog enters the top layer after its children's effects.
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
          <button key={n} aria-pressed={n === numberOf(value)} onClick={() => choose(kgText(n))}>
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
  useEffect(() => {
    if (!manual) return
    // The child dialog has already opened. A delayed focus can steal the
    // next keystroke from the repetitions field on quick transitions.
    document.getElementById("kg" + index)?.focus()
  }, [manual, index])
  return (
    <Modal title="Ваш результат" close={close}>
      <div className="resultFields">
        {goal && <small>План · {goal.kg === undefined ? goal.reps + " повт." : score(goal)}</small>}
        {(["kg", "reps"] as const).map((k) => {
          const kg = k === "kg",
            label = kg ? weightLabel(m) : "Повторения"
          return (
            <div key={k}>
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
                  min={kg ? (bodyweight(m.id) ? 0 : 0.001) : 1}
                  max={kg ? 1500 : 999}
                  choose={(v) => change({ [k]: v })}
                />
              )}
              {kg && m.perDumbbell && !entryIssue(m, { ...value, reps: "1" }) && (
                <small>2 × {kgText(value.kg)} кг</small>
              )}
            </div>
          )
        })}
        {m.id === "curl" && m.perDumbbell && <small>По очереди — сумма повторений обеих рук.</small>}
        {!manual && (
          <>
            <small>Шаг {kgText(step)} кг · варианты ввода, наличие в зале уточните.</small>
            <button className="link" onClick={() => toggle(true)}>
              <Keyboard />
              Ввести вручную
            </button>
          </>
        )}
        {feedback && <Feedback s={value} index={number - 1} change={change} />}
        {error && (
          <small id="set-issue" role="status">
            {error}
          </small>
        )}
        <button className="primary saveResult" disabled={!!error} onClick={submit}>
          {error ? "Сохранить" : "Сохранить " + score(value)}
        </button>
        {s.done && (
          <button className="link danger" onClick={remove}>
            Удалить {s.warmup ? "разминку" : "подход"} {number}
          </button>
        )}
      </div>
    </Modal>
  )
}
