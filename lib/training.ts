import { bodyweight, exercise } from "./catalog"
import type { Data, Workout, Target, Movement, SetGoal, RepSet, Plan, Profile } from "./model"
import { caution, target as trainingTarget, recoveryReason } from "./program"
export const numberOf = (s: string) => Number(s.replace(",", "."))
const validReps = (reps: string) => /^\d{1,3}$/.test(reps) && Number(reps) > 0
const validKg = (kg: string) => /^\d{1,4}([.,]\d{1,3})?$/.test(kg) && numberOf(kg) <= 1500
export const valid = (s: RepSet) => validReps(s.reps) && validKg(s.kg)
export function newSet(source?: RepSet, kg?: number): RepSet {
  return {
    kg: kg !== undefined ? String(kg) : (source?.kg ?? ""),
    reps: source?.reps ?? "",
    done: false,
    rir: "",
    effort: "",
  }
}
export const working = (s: RepSet) => s.done && !s.warmup
export function stepValue(value: string, field: "kg" | "reps", delta: number) {
  const n = Number((numberOf(value) + delta).toFixed(3))
  if (!Number.isFinite(n) || n < 0 || n > (field === "kg" ? 1500 : 999)) return value
  return String(n).replace(".", ",")
}
export const last = (history: Workout[], id: string) =>
  history.find((w) => w.items.some((m) => m.id === id && (m.pain || m.sets.some(working))))
export const pair = (id: string) => exercise(id).equipment.includes(0) && id !== "goblet"
export function weightLabel(m: Movement) {
  const gear = exercise(m.id).equipment[0]
  if (bodyweight(m.id)) return "Дополнительный вес, кг"
  if (pair(m.id)) return m.perDumbbell ? "Вес одной гантели, кг" : "Вес, кг · способ ввода неизвестен"
  if (gear === 0) return "Вес гантели, кг"
  if (gear === 1) return "Вес штанги с грифом, кг"
  if (m.id === "cable-fly-low-to-high") return "Вес на одном блоке, кг"
  if ([4, 8, 19, 20, 21, 28, 30, 31].includes(gear)) return "Общий вес дисков, кг"
  return "Вес на тренажёре, кг"
}
export function entryIssue(m: Movement, s: RepSet) {
  const own = bodyweight(m.id)
  if (!s.kg && !s.reps)
    return own ? "Укажите вес и повторения. Без отягощения — 0 кг." : "Введите вес и повторения."
  const issues: string[] = []
  if (!validKg(s.kg) || (!own && numberOf(s.kg) === 0)) {
    issues.push(own ? "Вес от 0 до 1500 кг." : "Вес больше 0 и до 1500 кг.")
    if (s.kg && !validKg(s.kg) && !(numberOf(s.kg) > 1500)) issues.push("До 3 знаков после запятой.")
  }
  if (!validReps(s.reps)) issues.push("Повторения — целое число от 1 до 999.")
  return issues.join(" ")
}
export function validEntry(m: Movement, s: RepSet) {
  return !entryIssue(m, s)
}
export function comparison(data: Data, w: Workout, m: Movement) {
  const before = last(
    data.history.filter((x) => !x.repeat && x.started < w.started),
    m.id,
  )
  const old = before?.items.find((x) => x.id === m.id)
  const previous = old?.sets.filter(working) ?? []
  const current = m.sets.filter(working)
  if (
    !before ||
    !old ||
    old.pain ||
    m.pain ||
    data.settings?.blocked?.includes(m.id) ||
    (pair(m.id) && (!m.perDumbbell || !old.perDumbbell)) ||
    !current.length ||
    !previous.length
  )
    return
  const kg = numberOf(current[0].kg)
  const recent = last(
    data.history.filter((x) => x.started < w.started),
    m.id,
  )?.items.find((x) => x.id === m.id)
  const eligible =
    !!w.repeat &&
    !bodyweight(m.id) &&
    !m.revised &&
    !old.revised &&
    kg > 0 &&
    m.stable &&
    current.every(
      (s) =>
        numberOf(s.kg) === kg &&
        s.effort !== "Тяжело" &&
        s.rir !== "" &&
        Number(s.rir) >= m.target.rir &&
        Number(s.reps) >= m.target.low,
    ) &&
    previous.every((s) => kg <= (workingBase(old, s) ?? -1)) &&
    !recent?.pain &&
    !!recent?.sets.filter(working).every((s) => kg <= numberOf(s.kg)) &&
    (last(data.history, m.id)?.id === w.id ||
      data.approvals.some(
        (a) => a.workout === w.id && a.exercise === m.id && a.reference === before.id,
      ))
  return { before, previous, current, eligible, kg }
}
export function baseline(data: Data, id: string) {
  const latest = last(data.history, id)
  if (!latest?.repeat) return latest
  const m = latest.items.find((x) => x.id === id)!
  if (m.pain) return latest
  // An unconfirmed follow-up cannot replace the last confirmed working set.
  const approval = data.approvals.find((a) => a.exercise === id && a.reference)
  const ordinary = last(
    data.history.filter((w) => !w.repeat),
    id,
  )
  const approved = data.history.find((w) => w.id === approval?.workout && w.repeat)
  const entry = approved?.items.find((x) => x.id === id)
  if (approved && entry && approval && approval.reference === ordinary?.id) {
    const review = comparison(data, approved, entry)
    if (review?.eligible && review.kg === approval.kg) return approved
  }
  return ordinary
}
export const goalFor = (m: Movement, s: RepSet) =>
  s.slot === undefined || s.warmup ? undefined : m.plan?.[s.slot]
// Only planned working slots can establish a starting load. Older workouts
// without a plan used positional slots up to the prescribed set count.
function assigned(m: Movement, i: number) {
  return m.plan
    ? m.sets.find((s) => !s.warmup && s.slot === i)
    : i < m.target.sets
      ? m.sets.filter((s) => !s.warmup)[i]
      : undefined
}
function slotBase(m: Movement, i: number) {
  const row = assigned(m, i)
  const limit = m.plan?.[i]?.kg
  if (!row?.done || !validEntry(m, row)) return limit
  return Math.min(numberOf(row.kg), limit ?? Infinity)
}
export function workingBase(m: Movement, s: RepSet) {
  if (s.warmup) return
  const count = m.plan?.length ?? m.target.sets
  const i = m.plan ? s.slot : m.sets.filter((x) => !x.warmup).indexOf(s)
  if (i !== undefined && i >= 0 && i < count) return slotBase(m, i)
  // An extra effort may lower, but can never raise, the last comparable load.
  for (let j = count - 1; j >= 0; j--) {
    const base = slotBase(m, j)
    if (base !== undefined) return Math.min(base, numberOf(s.kg))
  }
}
function exceedsPlan(m: Movement, s: RepSet) {
  const limit = workingBase(m, s)
  return limit === undefined || numberOf(s.kg) > limit
}
function missed(m: Movement) {
  const sets = m.sets.filter(working)
  return (
    sets.length < Math.max(m.target.sets, m.sets.filter((s) => !s.warmup).length) ||
    m.plan?.some((_, i) => !sets.some((s) => s.slot === i)) ||
    sets.some((s) => {
      const goal = goalFor(m, s)
      return goal && (Number(s.reps) < goal.reps || (goal.kg !== undefined && numberOf(s.kg) < goal.kg))
    })
  )
}
// The stored plan is immutable. Only unfinished inputs can be prepared from this session.
export function resizeWorkingSets(m: Movement, count: number) {
  const sets = [...m.sets]
  let delta = count - sets.filter((s) => !s.warmup).length
  for (let i = sets.length - 1; i >= 0 && delta < 0; i--) {
    if (sets[i].done || sets[i].warmup) continue
    sets.splice(i, 1)
    delta++
  }
  while (delta-- > 0) {
    const slot = m.plan?.findIndex((_, j) => !sets.some((s) => s.slot === j)) ?? -1
    const goal = m.plan?.[slot]
    const prior = sets.findLast(working)
    sets.push({
      ...newSet(
        undefined,
        goal?.kg ?? (prior ? workingBase(m, prior) : bodyweight(m.id) ? 0 : undefined),
      ),
      ...(goal ? { slot } : {}),
      reps: String(goal?.reps ?? prior?.reps ?? m.target.low),
    })
  }
  return sets
}
export function movement(data: Data, id: string, planned: Target, calibrating = false): Movement {
  const w = calibrating ? undefined : baseline(data, id),
    prev = w?.items.find((m) => m.id === id),
    compatible = !pair(id) || prev?.perDumbbell,
    blocked = !!prev?.pain || !!data.settings?.blocked?.includes(id),
    sets = compatible && !blocked ? (prev?.sets.filter(working) ?? []) : []
  const hard = sets.some((s) => s.effort === "Тяжело" || (s.rir !== "" && Number(s.rir) < planned.rir))
  // Reduce volume locally for a difficult exercise. Never let a shorter target enable progression.
  const reduce = hard && !w?.calibration && !planned.recovery && planned.sets > 2
  const target = reduce
    ? { ...planned, sets: planned.sets - 1, rir: Math.max(3, planned.rir) }
    : planned
  const earlier =
    w &&
    prev &&
    compatible &&
    !blocked &&
    !w.calibration &&
    (!prev.plan || prev.plan.length < target.sets)
      ? baseline(
          { ...data, history: data.history.filter((h) => h.started < w.started && !h.light) },
          id,
        )?.items.find((m) => m.id === id && !m.pain && (!pair(id) || m.perDumbbell))
      : undefined
  const base =
    prev &&
    compatible &&
    data.settings &&
    !w?.calibration &&
    !w?.light &&
    target.sets <= prev.target.sets &&
    target.rir < 3 &&
    target.rir <= prev.target.rir &&
    !data.settings.blocked?.includes(id)
      ? recommend(prev, data.settings.profile).kg
      : undefined
  const accept =
    base !== undefined
      ? data.approvals.find(
          (a) =>
            a.exercise === id &&
            a.workout === w?.id &&
            !a.reference &&
            (!prev?.kgStep || Math.abs(a.kg - base - prev.kgStep) < 0.00001) &&
            a.kg > base &&
            a.kg <= base * 1.05 &&
            a.kg <= 1500,
        )
      : undefined
  const prior = !blocked ? last(data.history, id)?.items.find((x) => x.id === id) : undefined
  const actual =
    prior && !prior.pain && (!pair(id) || prior.perDumbbell) ? prior.sets.filter(working) : []
  const easy =
    calibrating || blocked || target.rir >= 3 || !data.settings || caution(data.settings.profile)
  const complete = prev && !missed(prev)

  const ready =
    prev &&
    !easy &&
    !hard &&
    !w?.calibration &&
    !w?.light &&
    prev.target.rir < 3 &&
    complete &&
    prev.stable &&
    !prev.revised &&
    sets.length >= target.sets &&
    sets.every(
      (s) =>
        !exceedsPlan(prev, s) &&
        s.rir !== "" &&
        Number(s.rir) >= Math.max(prev.target.rir, target.rir) &&
        Number(s.reps) >= target.low,
    )
  // An isolated heavier entry is a fact, not permission to change the baseline.
  const rows = prev?.sets.filter((s) => !s.warmup) ?? []
  const plannedCount = prev?.plan?.length ?? prev?.target.sets ?? 0
  const extras = prev?.plan ? rows.filter((s) => s.slot === undefined) : rows.slice(plannedCount)
  const fallback = prev
    ? sets.findLast((s) => workingBase(prev, s) !== undefined && !extras.includes(s))
    : undefined
  const matching =
    earlier &&
    prev?.plan?.length &&
    prev.plan.every(
      (g, j) =>
        g.source !== "review" &&
        g.source !== "approval" &&
        g.kg !== undefined &&
        g.kg === slotBase(earlier, j) &&
        g.kg === slotBase(prev, j),
    )
  const plan: SetGoal[] = Array.from({ length: target.sets }, (_, i) => {
    const own = bodyweight(id)
    const slot = prev && assigned(prev, i)
    const extra = extras[i - plannedCount]?.done ? extras[i - plannedCount] : undefined
    const old = slot?.done
      ? slot
      : (extra ?? (prev?.plan?.[i]?.kg !== undefined ? undefined : fallback))
    const recorded = old ? numberOf(old.kg) : undefined
    let safe =
      prev && compatible && !blocked ? (old ? workingBase(prev, old) : prev.plan?.[i]?.kg) : undefined
    // A short/light session may omit a slot from a variable-weight routine.
    // Restore that slot from the nearest regular plan, never from an extra.
    const priorLimit = earlier && slotBase(earlier, i)
    const restore = !!matching && i >= plannedCount && priorLimit !== undefined && safe !== undefined
    if (restore) safe = Math.min(priorLimit, extra ? numberOf(extra.kg) : priorLimit)
    // A legacy log has positions but no immutable target. A previous comparable
    // load still caps it; the historical numbers themselves stay intact.
    if (!prev?.plan && priorLimit !== undefined && safe !== undefined) safe = Math.min(safe, priorLimit)
    if (!own && safe === 0) safe = undefined
    const kg = blocked ? undefined : (accept?.kg ?? safe ?? (own ? 0 : undefined))
    const fact =
      prior === prev ? (slot ?? extra) : prior?.plan && prior.plan[i] ? assigned(prior, i) : actual[i]
    const previous = fact && actual.includes(fact) ? { kg: fact.kg, reps: fact.reps } : undefined
    const source: SetGoal["source"] = accept
      ? "approval"
      : safe === undefined
        ? own
          ? "body"
          : "first"
        : w?.repeat
          ? "review"
          : w?.calibration
            ? "calibration"
            : "history"
    const more =
      !!slot?.done &&
      !!ready &&
      !accept &&
      !!old &&
      safe !== undefined &&
      Number(old.reps) < target.high
    const reps =
      !old || accept || kg === undefined
        ? target.low
        : Math.max(
            1,
            Math.min(
              target.high,
              Number(old.reps) + (more ? 1 : 0),
              target.recovery || hard || w?.light ? target.low : target.high,
            ),
          )
    function explain() {
      if (blocked) return "Упражнение заблокировано."
      if (accept) return "Прибавка подтверждена. Начинаем с нижней границы повторений."
      if (kg === undefined) return "Укажите комфортный вес без проверки максимума."
      if (safe === undefined) return "Свой вес без дополнительной нагрузки."
      if (!slot?.done && !extra && prev?.plan?.[i]?.kg !== undefined)
        return "Сохраняем задание пропущенного подхода."
      if (restore && !extra) return "Возвращаем задание этого подхода до сокращения тренировки."
      if (recorded !== undefined && recorded > safe) return "Разовое превышение не меняет рабочий вес."
      if (reduce) return "В прошлый раз было тяжело. Сегодня на один подход меньше."
      if (target.recovery || w?.light) return "Для восстановления оставляем запас, без прибавки."
      if (hard) return "В прошлый раз было тяжело. Оставляем запас."
      if (source === "review") return "Вес подтверждён после повторной калибровки."
      if (source === "calibration") return "По рабочему подходу калибровки, без прибавки."
      if (easy) return "Щадящая цель с запасом, без прибавки."
      if (!complete) return "Прошлый план выполнен частично. Без прибавки."
      if (more) return "Техника и запас подтверждены. Добавляем один повтор."
      return "Повторяем рабочий результат без прибавки."
    }
    return {
      ...(kg === undefined ? {} : { kg }),
      reps,
      ...(previous ? { previous } : {}),
      source,
      progression: accept ? "approved" : more ? "reps" : easy || !ready ? "blocked" : "hold",
      reason: explain(),
    }
  })
  return {
    id,
    plan,
    ...((prev ?? prior)?.kgStep ? { kgStep: (prev ?? prior)?.kgStep } : {}),
    ...(pair(id) ? { perDumbbell: true } : {}),
    sets: plan.map(({ kg, reps }, slot) => {
      const old = prev && assigned(prev, slot)
      const raw = old && numberOf(old.kg) === kg ? old.kg : String(kg ?? "")
      return { ...newSet(), kg: raw, reps: String(reps), slot }
    }),
    target,
    pain: false,
    stable: false,
  }
}
export function lightMovement(data: Data, id: string, t: Target, calibration = false) {
  // Keep confirmed reviews, defer all increases and compare with today's real prescription.
  const ordinary = movement(data, id, t, calibration)
  const base = ordinary.target
  const count = base.sets < t.sets ? base.sets : Math.max(1, base.sets - 1)
  const easy = movement(
    data,
    id,
    {
      ...base,
      sets: count,
      rir: Math.max(3, base.rir),
      rest: Math.max(base.rest, 120),
      recovery: true,
    },
    calibration,
  )
  easy.plan?.forEach((goal, i) => {
    const original = ordinary.plan![i]
    goal.reps = Math.min(original.reps, goal.reps)
    if (original.kg !== undefined && goal.kg !== undefined) goal.kg = Math.min(original.kg, goal.kg)
    goal.reason =
      count < base.sets
        ? "Сегодня меньше подходов, без прибавки."
        : "Сегодня сохраняем сокращённое задание без прибавки."
    easy.sets[i].reps = String(goal.reps)
    easy.sets[i].kg = String(goal.kg ?? "")
  })
  return easy
}

function recoveryTarget(original: Target, p: Profile) {
  const easy = trainingTarget(p, true)
  return {
    ...easy,
    sets: Math.min(original.sets, easy.sets),
    low: Math.min(original.low, easy.low),
    high: Math.min(original.high, easy.high),
    rir: Math.max(original.rir, easy.rir),
    rest: Math.max(original.rest, easy.rest),
  }
}
function sessionItems(data: Data, today: string, plan: Plan | undefined, light: boolean) {
  const recover = !!recoveryReason(data, today)
  const t =
    plan && !plan.calibration && recover && data.settings
      ? recoveryTarget(plan.target, data.settings.profile)
      : plan?.target
  if (!plan || !t) return []
  const make = light ? lightMovement : movement
  return plan.ids
    .filter((id) => !data.settings?.blocked?.includes(id))
    .map((id) => make(data, id, t, plan.calibration))
}
export function fatiguePreview(data: Data, today: string, plan?: Plan) {
  const count = (light: boolean) =>
    sessionItems(data, today, plan, light).reduce((sum, m) => sum + m.target.sets, 0)
  const before = count(false),
    after = count(true)
  if (!before)
    return "При добавлении упражнений сократим задание на один подход, если их больше одного."
  return before === after
    ? "Уже короткое задание. Оставим рабочих подходов — " + after + "."
    : "Рабочих подходов сегодня — " + after + " вместо " + before + "."
}

export function createWorkout(data: Data, today: string, plan?: Plan, light = false): Workout {
  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join(
      "",
    )
  return {
    id,
    date: today,
    calibration: plan?.calibration,
    repeat: plan?.repeat,
    light: light || undefined,
    planned: !plan?.calibration && plan?.date === today ? today : undefined,
    title: plan?.title ?? "Свободная тренировка",
    started: Date.now(),
    restEnd: 0,
    items: sessionItems(data, today, plan, light),
  }
}
export function total(w: Workout) {
  const items = w.items.filter((m) => m.sets.some((s) => s.done)),
    sets = items.flatMap((m) => m.sets).filter((s) => s.done)
  return {
    exercises: items.length,
    sets: sets.length,
    reps: sets.reduce((n, s) => n + Number(s.reps), 0),
    volume: +sets.reduce((n, s) => n + numberOf(s.kg) * Number(s.reps), 0).toFixed(2),
    ms: (w.end ?? w.started) - w.started,
  }
}
export const peak = (w: Workout, id: string) =>
  Math.max(
    0,
    ...(w.items
      .find((m) => m.id === id)
      ?.sets.filter(working)
      .map((s) => numberOf(s.kg)) ?? []),
  )
export function achievements(history: Workout[]) {
  const best = new Map<string, number>(),
    result: { w: Workout; m: Movement }[] = []
  for (const w of [...history].reverse()) {
    for (const m of w.items) {
      const kg = peak(w, m.id),
        old = best.get(m.id) ?? 0
      if (kg > old) {
        if (old > 0) result.push({ w, m })
        best.set(m.id, kg)
      }
    }
  }
  return result.reverse()
}
export function records(w: Workout, history: Workout[]) {
  return w.items.filter((m) => {
    const best = Math.max(0, ...history.filter((x) => x.started < w.started).map((x) => peak(x, m.id)))
    return best > 0 && peak(w, m.id) > best
  })
}
export function recommend(m: Movement, p: Profile) {
  const sets = m.sets.filter(working)
  if (m.pain)
    return {
      reason:
        "Отмечена боль. Остановите упражнение и обратитесь к специалисту. Упражнение исключено из плана.",
    }
  if (!sets.length) return { reason: "Нет рабочих подходов для сравнения." }

  if (pair(m.id) && !m.perDumbbell)
    return {
      reason:
        "Прежняя запись без уточнения веса пары. В следующей тренировке укажите вес одной гантели.",
    }
  if (
    sets.some(
      (s) =>
        s.effort === "Тяжело" ||
        Number(s.reps) < m.target.low ||
        (s.rir !== "" && Number(s.rir) < m.target.rir),
    )
  )
    return { reason: "Не хватило запаса или повторений. Сохраните нагрузку или снизьте её." }
  if (!m.plan)
    return { reason: "В старой записи нет исходного плана. Для прибавки нужны новые рабочие подходы." }
  if (m.target.rir >= 3) return { reason: "Щадящая тренировка. Восстановитесь, без прибавки веса." }
  if (sets.some((s) => exceedsPlan(m, s)))
    return { reason: "Вес выше задания. Разовое изменение не подтверждает прибавку." }
  if (missed(m)) return { reason: "План выполнен частично. Сохраните нагрузку." }
  if (caution(p)) return { reason: "Сохраните комфортную нагрузку без прибавки." }
  if (m.stable && sets.every((s) => s.rir !== "") && sets.some((s) => Number(s.reps) < m.target.high))
    return {
      reason:
        "Если подходы комфортны, добавьте одно повторение в пределах диапазона без изменения веса.",
    }
  if (!m.stable || sets.some((s) => s.rir === ""))
    return {
      reason:
        "Сохраните нагрузку. Для прибавки подтвердите стабильную технику и запас в каждом подходе.",
    }
  const kg = numberOf(sets[0].kg)
  if (!kg || bodyweight(m.id) || new Set(sets.map((s) => numberOf(s.kg))).size > 1 || caution(p))
    return { reason: "Повторите нагрузку, сохраняя технику и запас сил." }
  if (m.kgStep && m.kgStep > kg * 0.05)
    return { reason: "Шаг оборудования больше 5%. Сохраните текущий вес." }
  return {
    reason:
      "Все подходы на верхней границе, техника и запас подтверждены. Можно добавить минимальный доступный шаг до 5%.",
    kg,
  }
}

// Historical corrections preserve the workout ID, plan attribution, timing and pain flags.
// A changed set invalidates the technique confirmation for this movement.
export function correctSet(
  workout: Workout,
  id: string,
  index: number,
  kg: string,
  reps: string,
): Workout {
  const m = workout.items.find((x) => x.id === id)
  const original = m?.sets[index]
  if (!m || !original?.done) throw new Error("Missing completed set")
  if (original.kg === kg && original.reps === reps) return workout
  if (!validEntry(m, { ...original, kg, reps })) throw new Error("Invalid completed set")
  return {
    ...workout,
    items: workout.items.map((x) =>
      x === m
        ? {
            ...x,
            stable: false,
            revised: true,
            sets: x.sets.map((s, i) => (i === index ? { ...s, kg, reps, rir: "", effort: "" } : s)),
          }
        : x,
    ),
  }
}

export function totals(history: Workout[]) {
  return history.reduce(
    (a, w) => {
      const t = total(w)
      return {
        ms: a.ms + t.ms,
        sets: a.sets + t.sets,
        volume: a.volume + t.volume,
        reps: a.reps + t.reps,
      }
    },
    { ms: 0, sets: 0, volume: 0, reps: 0 },
  )
}
