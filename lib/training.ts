import { bodyweight, exercise } from "./catalog"
import type {
  Approval,
  Data,
  LoadMode,
  Movement,
  Plan,
  Profile,
  RepSet,
  SetGoal,
  Target,
  Workout,
} from "./model"
import { allowed, caution, recoveryReason, target as trainingTarget } from "./program"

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

export const pair = (id: string) => exercise(id).equipment.includes(0) && id !== "goblet"

export const loadModeLabels: Record<LoadMode, string> = {
  total: "Общий вес",
  per_dumbbell: "Вес одной гантели",
  per_side: "Вес на одну сторону",
  bodyweight_extra: "Свой вес + доп.",
  machine_stack: "Шкала тренажёра",
}

export function defaultLoadMode(id: string): LoadMode {
  if (bodyweight(id)) return "bodyweight_extra"
  if (pair(id)) return "per_dumbbell"
  return "total"
}

export function effectiveLoadMode(
  m: Pick<Movement, "id" | "loadMode" | "perDumbbell">,
): LoadMode | "unknown" {
  if (m.loadMode) return m.loadMode
  if (bodyweight(m.id)) return "bodyweight_extra"
  if (pair(m.id)) return m.perDumbbell ? "per_dumbbell" : "unknown"
  return "total"
}

export function comparisonKey(id: string, stationId?: string, loadMode?: LoadMode | "unknown"): string {
  return [id, stationId || "general", loadMode ?? defaultLoadMode(id)].join("::")
}

export function movementKey(
  m: Pick<Movement, "id" | "stationId" | "loadMode" | "perDumbbell">,
): string {
  return comparisonKey(m.id, m.stationId, effectiveLoadMode(m))
}

export function approvalRecordKey(a: Pick<Approval, "exercise" | "stationId" | "loadMode">): string {
  const mode = a.loadMode ?? defaultLoadMode(a.exercise)
  if (!a.stationId && mode === defaultLoadMode(a.exercise)) return "approval:" + a.exercise
  return "approval:" + a.exercise + "--" + (a.stationId || "general") + "--" + mode.replaceAll("_", "-")
}

export function resolveStationLabel(
  data: Data,
  m: Pick<Movement, "stationId" | "stationLabel">,
): string {
  if (m.stationId) {
    const found = data.settings?.stations?.find((s) => s.id === m.stationId)
    if (found) return found.label
  }
  return m.stationLabel || ""
}

function sameScope(
  m: Movement,
  id: string,
  stationId?: string,
  loadMode?: LoadMode | "unknown",
): boolean {
  if (m.id !== id) return false
  if (stationId === undefined && loadMode === undefined) return true
  const mode = effectiveLoadMode(m)
  if (mode === "unknown") return false
  return (
    (m.stationId || "general") === (stationId || "general") &&
    mode === (loadMode ?? defaultLoadMode(id))
  )
}

export const last = (
  history: Workout[],
  id: string,
  stationId?: string,
  loadMode?: LoadMode | "unknown",
) =>
  history.find((w) =>
    w.items.some((m) => sameScope(m, id, stationId, loadMode) && (m.pain || m.sets.some(working))),
  )

export function weightLabel(m: Pick<Movement, "id" | "loadMode" | "perDumbbell">) {
  const mode = effectiveLoadMode(m)
  const gear = exercise(m.id).equipment[0]
  if (mode === "bodyweight_extra") return "Дополнительный вес, кг"
  if (mode === "unknown") return "Вес, кг · способ ввода неизвестен"
  if (mode === "per_dumbbell") return "Вес одной гантели, кг"
  if (mode === "per_side") return "Вес на одну сторону, кг"
  if (mode === "machine_stack") return "Вес на шкале тренажёра, кг"
  if (pair(m.id)) return "Общий вес двух гантелей, кг"
  if (gear === 0) return "Вес гантели, кг"
  if (gear === 1) return "Вес штанги с грифом, кг"
  if (m.id === "cable-fly-low-to-high") return "Вес на одном блоке, кг"
  if ([4, 8, 19, 20, 21, 28, 30, 31].includes(gear)) return "Общий вес дисков, кг"
  return "Вес на тренажёре, кг"
}

export function entryIssue(m: Pick<Movement, "id" | "loadMode" | "perDumbbell">, s: RepSet) {
  const own = effectiveLoadMode(m) === "bodyweight_extra"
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

export function validEntry(m: Pick<Movement, "id" | "loadMode" | "perDumbbell">, s: RepSet) {
  return !entryIssue(m, s)
}

function approvalMatches(
  a: Approval,
  id: string,
  stationId?: string,
  loadMode?: LoadMode | "unknown",
): boolean {
  if (a.exercise !== id) return false
  if (stationId === undefined && loadMode === undefined) return true
  const aMode = a.loadMode ?? defaultLoadMode(a.exercise)
  const targetMode = loadMode ?? defaultLoadMode(id)
  return (a.stationId || "general") === (stationId || "general") && aMode === targetMode
}

export function comparison(data: Data, w: Workout, m: Movement) {
  const mode = effectiveLoadMode(m)
  if (mode === "unknown") return
  const stationId = m.stationId || "general"
  const before = last(
    data.history.filter((x) => !x.repeat && x.started < w.started),
    m.id,
    stationId,
    mode,
  )
  const old = before?.items.find((x) => sameScope(x, m.id, stationId, mode))
  const previous = old?.sets.filter(working) ?? []
  const current = m.sets.filter(working)
  if (
    !before ||
    !old ||
    old.pain ||
    m.pain ||
    data.settings?.blocked?.includes(m.id) ||
    (pair(m.id) && (mode === "per_dumbbell" ? !m.perDumbbell && !m.loadMode : false)) ||
    !current.length ||
    !previous.length
  )
    return
  const kg = numberOf(current[0].kg)
  const recent = last(
    data.history.filter((x) => x.started < w.started),
    m.id,
    stationId,
    mode,
  )?.items.find((x) => sameScope(x, m.id, stationId, mode))
  const eligible =
    !!w.repeat &&
    mode !== "bodyweight_extra" &&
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
    (last(data.history, m.id, stationId, mode)?.id === w.id ||
      data.approvals.some(
        (a) =>
          approvalMatches(a, m.id, stationId, mode) && a.workout === w.id && a.reference === before.id,
      ))
  return { before, previous, current, eligible, kg }
}

export function baseline(data: Data, id: string, stationId?: string, loadMode?: LoadMode | "unknown") {
  const scopeStation = stationId !== undefined ? stationId || "general" : "general"
  const scopeMode = loadMode ?? defaultLoadMode(id)
  const latest = last(data.history, id, scopeStation, scopeMode)
  if (!latest?.repeat) return latest
  const m = latest.items.find((x) => sameScope(x, id, scopeStation, scopeMode))!
  if (m.pain) return latest
  // An unconfirmed follow-up cannot replace the last confirmed working set.
  const approval = data.approvals.find(
    (a) => approvalMatches(a, id, scopeStation, scopeMode) && a.reference,
  )
  const ordinary = last(
    data.history.filter((w) => !w.repeat),
    id,
    scopeStation,
    scopeMode,
  )
  const approved = data.history.find((w) => w.id === approval?.workout && w.repeat)
  const entry = approved?.items.find((x) => sameScope(x, id, scopeStation, scopeMode))
  if (approved && entry && approval && approval.reference === ordinary?.id) {
    const review = comparison(data, approved, entry)
    if (review?.eligible && review.kg === approval.kg) return approved
  }
  return ordinary
}

export const goalFor = (m: Movement, s: RepSet) =>
  s.slot === undefined || s.warmup ? undefined : m.plan?.[s.slot]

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

export function resizeWorkingSets(m: Movement, count: number) {
  const sets = [...m.sets]
  let delta = count - sets.filter((s) => !s.warmup).length
  for (let i = sets.length - 1; i >= 0 && delta < 0; i--) {
    if (sets[i].done || sets[i].warmup) continue
    sets.splice(i, 1)
    delta++
  }
  const own = effectiveLoadMode(m) === "bodyweight_extra"
  while (delta-- > 0) {
    const slot = m.plan?.findIndex((_, j) => !sets.some((s) => s.slot === j)) ?? -1
    const goal = m.plan?.[slot]
    const prior = sets.findLast(working)
    sets.push({
      ...newSet(undefined, goal?.kg ?? (prior ? workingBase(m, prior) : own ? 0 : undefined)),
      ...(goal ? { slot } : {}),
      reps: String(goal?.reps ?? prior?.reps ?? m.target.low),
    })
  }
  return sets
}

export function undoCompletedSet(m: Movement, index: number): Movement {
  const s = m.sets[index]
  if (!s?.done) return m
  return {
    ...m,
    stable: false,
    sets: m.sets.map((row, i) => (i === index ? { ...row, done: false, rir: "", effort: "" } : row)),
  }
}

export type MovementOptions = {
  stationId?: string
  stationLabel?: string
  loadMode?: LoadMode
  kgStep?: number
}

export function movement(
  data: Data,
  id: string,
  planned: Target,
  calibrating = false,
  opts?: MovementOptions,
): Movement {
  const resolvedStationId =
    opts && "stationId" in opts ? opts.stationId : data.settings?.defaultStations?.[id]
  const station = resolvedStationId
    ? data.settings?.stations?.find((s) => s.id === resolvedStationId && s.exercise === id)
    : undefined
  const stationId = station?.id ?? (resolvedStationId || undefined)
  const stationLabel = opts?.stationLabel ?? station?.label
  const loadMode: LoadMode = opts?.loadMode ?? station?.loadMode ?? defaultLoadMode(id)
  const scopeStation = stationId || "general"
  const own = loadMode === "bodyweight_extra"

  const w = calibrating ? undefined : baseline(data, id, scopeStation, loadMode),
    prev = w?.items.find((m) => sameScope(m, id, scopeStation, loadMode)),
    compatible = !!prev && effectiveLoadMode(prev) === loadMode,
    blocked = !!prev?.pain || !!data.settings?.blocked?.includes(id),
    sets = compatible && !blocked ? (prev?.sets.filter(working) ?? []) : []
  const hard = sets.some((s) => s.effort === "Тяжело" || (s.rir !== "" && Number(s.rir) < planned.rir))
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
          scopeStation,
          loadMode,
        )?.items.find((m) => sameScope(m, id, scopeStation, loadMode) && !m.pain)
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
            approvalMatches(a, id, scopeStation, loadMode) &&
            a.workout === w?.id &&
            !a.reference &&
            (!prev?.kgStep || Math.abs(a.kg - base - prev.kgStep) < 0.00001) &&
            a.kg > base &&
            a.kg <= base * 1.05 &&
            a.kg <= 1500,
        )
      : undefined
  const prior = !blocked
    ? last(data.history, id, scopeStation, loadMode)?.items.find((x) =>
        sameScope(x, id, scopeStation, loadMode),
      )
    : undefined
  const actual =
    prior && !prior.pain && effectiveLoadMode(prior) === loadMode ? prior.sets.filter(working) : []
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
    const slot = prev && assigned(prev, i)
    const extra = extras[i - plannedCount]?.done ? extras[i - plannedCount] : undefined
    const old = slot?.done
      ? slot
      : (extra ?? (prev?.plan?.[i]?.kg !== undefined ? undefined : fallback))
    const recorded = old ? numberOf(old.kg) : undefined
    let safe =
      prev && compatible && !blocked ? (old ? workingBase(prev, old) : prev.plan?.[i]?.kg) : undefined
    const priorLimit = earlier && slotBase(earlier, i)
    const restore = !!matching && i >= plannedCount && priorLimit !== undefined && safe !== undefined
    if (restore) safe = Math.min(priorLimit, extra ? numberOf(extra.kg) : priorLimit)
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
      if (kg === undefined)
        return stationId
          ? "Первый замер на этой станции. Введите комфортный вес."
          : "Укажите комфортный вес без проверки максимума."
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
  const kgStep = opts?.kgStep ?? station?.kgStep ?? (prev ?? prior)?.kgStep
  return {
    id,
    plan,
    ...(stationId ? { stationId } : {}),
    ...(stationLabel ? { stationLabel } : {}),
    ...(loadMode !== defaultLoadMode(id) ? { loadMode } : {}),
    ...(kgStep ? { kgStep } : {}),
    ...(loadMode === "per_dumbbell" && pair(id) ? { perDumbbell: true } : {}),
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

export function lightMovement(
  data: Data,
  id: string,
  t: Target,
  calibrating = false,
  opts?: MovementOptions,
) {
  const ordinary = movement(data, id, t, calibrating, opts)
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
    calibrating,
    opts,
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

export function switchMovementStation(
  data: Data,
  w: Workout,
  itemIndex: number,
  station: MovementOptions,
): { items: Movement[]; nextIndex: number } {
  const current = w.items[itemIndex]
  const items = [...w.items]
  const hasDone = current.sets.some((s) => s.done)
  const make = w.light ? lightMovement : movement
  const replacement = make(data, current.id, current.target, w.calibration, station)
  if (hasDone) {
    items[itemIndex] = { ...current, sets: current.sets.filter((s) => s.done) }
    const nextIndex = itemIndex + 1
    items.splice(nextIndex, 0, replacement)
    return { items, nextIndex }
  }
  items[itemIndex] = replacement
  return { items, nextIndex: itemIndex }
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

export function sessionItems(data: Data, today: string, plan: Plan | undefined, light: boolean) {
  const recover = !!recoveryReason(data, today)
  const t =
    plan && !plan.calibration && recover && data.settings
      ? recoveryTarget(plan.target, data.settings.profile)
      : plan?.target
  if (!plan || !t) return []
  const make = light ? lightMovement : movement
  const overrideStations = data.settings?.planOverrides?.[plan.date]?.stations
  return plan.ids
    .filter(
      (id) =>
        !data.settings?.blocked?.includes(id) &&
        (!plan.custom || !data.settings || allowed(exercise(id), data.settings.profile)),
    )
    .map((id) => {
      const spec = plan.custom?.find((x) => x.id === id)
      const stationId = spec
        ? spec.stationId
        : (overrideStations?.[id] ?? data.settings?.defaultStations?.[id])
      const proposed = spec
        ? {
            ...t,
            sets: spec.sets,
            rest: spec.rest,
            ...(spec.reps ? { low: spec.reps, high: spec.reps } : {}),
          }
        : t
      const guarded =
        spec && data.settings && (recover || t.recovery)
          ? recoveryTarget(proposed, data.settings.profile)
          : proposed
      const item = make(
        data,
        id,
        guarded,
        plan.calibration,
        spec || stationId ? { stationId } : undefined,
      )
      // Explicit targets belong to this session only. Keep fatigue and recovery limits.
      if (spec && !light && !recover && !guarded.recovery && item.target.sets === proposed.sets) {
        item.plan = item.plan?.map((goal) => ({
          ...goal,
          kg: spec.kg ?? goal.kg,
          reps: spec.reps ?? goal.reps,
          reason:
            spec.kg !== undefined || spec.reps !== undefined
              ? "Ваша цель на эту тренировку."
              : goal.reason,
        }))
        item.sets = item.sets.map((row) => ({
          ...row,
          kg: spec.kg === undefined ? row.kg : String(spec.kg),
          reps: spec.reps ? String(spec.reps) : row.reps,
        }))
      }
      return item
    })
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

export const STALE_WORKOUT_MS = 30 * 60 * 1000

export function createWorkout(
  data: Data,
  today: string,
  plan?: Plan,
  light = false,
  plannedMinutes?: number,
): Workout {
  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join(
      "",
    )
  const now = Date.now()
  return {
    id,
    date: today,
    calibration: plan?.calibration,
    ...(plan?.calibrationPart ? { calibrationPart: plan.calibrationPart } : {}),
    repeat: plan?.repeat,
    light: light || undefined,
    planned: !plan?.unscheduled && !plan?.calibration && plan?.date === today ? today : undefined,
    title: plan?.title ?? "Свободная тренировка",
    started: now,
    lastActiveAt: now,
    plannedMinutes: plannedMinutes ?? plan?.minutes ?? data.settings?.profile.minutes ?? 60,
    restEnd: 0,
    items: sessionItems(data, today, plan, light),
  }
}

export function elapsedWorkoutMs(w: Workout, now = Date.now()): number {
  const end = w.end ?? w.pausedAt ?? now
  return Math.max(0, end - w.started - (w.pausedMs ?? 0))
}

export function remainingWorkoutMs(w: Workout, now = Date.now()): number {
  const planned = (w.plannedMinutes ?? 60) * 60000
  return planned - elapsedWorkoutMs(w, now)
}

export function autoPauseStaleDraft(
  w: Workout,
  today: string,
  now = Date.now(),
  thresholdMs = STALE_WORKOUT_MS,
): Workout {
  if (w.end !== undefined || w.pausedAt !== undefined) return w
  const anchor = w.lastActiveAt ?? w.started
  if (w.date === today && now - anchor < thresholdMs) return w
  const pauseAt = Math.max(w.started, Math.min(now, anchor))
  return {
    ...pauseWorkout(w, pauseAt),
    restEnd: 0,
    restPausedMs: undefined,
    autoPaused: true,
  }
}

// Store the next set's start on the active workout clock, excluding paused time.
export function nextSetOffset(w: Workout, restEnd: number, now = Date.now()) {
  return elapsedWorkoutMs(w, now) + Math.max(0, restEnd - now)
}

export function elapsedSetMs(w: Workout, now = Date.now()) {
  return Math.max(0, elapsedWorkoutMs(w, now) - (w.setOffset ?? 0))
}

export function pauseWorkout(w: Workout, at = Date.now()): Workout {
  if (w.pausedAt !== undefined || w.end !== undefined) return w
  const restPausedMs = w.restEnd > at ? w.restEnd - at : undefined
  return {
    ...w,
    pausedAt: at,
    lastActiveAt: at,
    restEnd: 0,
    ...(restPausedMs ? { restPausedMs } : {}),
  }
}

export function resumeWorkout(w: Workout, at = Date.now()): Workout {
  if (w.pausedAt === undefined) return w
  const pausedMs = (w.pausedMs ?? 0) + Math.max(0, at - w.pausedAt)
  return {
    ...w,
    pausedAt: undefined,
    autoPaused: undefined,
    lastActiveAt: at,
    pausedMs,
    restEnd: w.restPausedMs ? at + w.restPausedMs : w.restEnd,
    restPausedMs: undefined,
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
    ms: elapsedWorkoutMs(w, w.end ?? w.started),
  }
}

export const peak = (w: Workout, id: string, stationId?: string, loadMode?: LoadMode | "unknown") =>
  Math.max(
    0,
    ...w.items
      .filter((m) => sameScope(m, id, stationId, loadMode))
      .flatMap((m) => m.sets.filter(working).map((s) => numberOf(s.kg))),
  )

export function achievements(history: Workout[]) {
  const best = new Map<string, number>(),
    result: { w: Workout; m: Movement; key: string }[] = []
  for (const w of [...history].reverse()) {
    for (const m of w.items) {
      const mode = effectiveLoadMode(m)
      if (mode === "unknown") continue
      const key = movementKey(m)
      const kg = Math.max(0, ...m.sets.filter(working).map((s) => numberOf(s.kg))),
        old = best.get(key) ?? 0
      if (kg > old) {
        if (old > 0) result.push({ w, m, key })
        best.set(key, kg)
      }
    }
  }
  return result.reverse()
}

export function records(w: Workout, history: Workout[]) {
  return w.items.filter((m) => {
    const mode = effectiveLoadMode(m)
    if (mode === "unknown") return false
    const best = Math.max(
      0,
      ...history
        .filter((x) => x.started < w.started)
        .map((x) => peak(x, m.id, m.stationId || "general", mode)),
    )
    const current = Math.max(0, ...m.sets.filter(working).map((s) => numberOf(s.kg)))
    return best > 0 && current > best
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

  const mode = effectiveLoadMode(m)
  if (mode === "unknown")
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
  if (!kg || mode === "bodyweight_extra" || new Set(sets.map((s) => numberOf(s.kg))).size > 1)
    return { reason: "Повторите нагрузку, сохраняя технику и запас сил." }
  if (m.kgStep && m.kgStep > kg * 0.05)
    return { reason: "Шаг оборудования больше 5%. Сохраните текущий вес." }
  return {
    reason:
      "Все подходы на верхней границе, техника и запас подтверждены. Можно добавить минимальный доступный шаг до 5%.",
    kg,
  }
}

export function nextWorkoutAction(
  w: Workout,
  data: Data,
  nextPlan?: Plan,
): { title: string; detail: string; kind: "pain" | "progress" | "reps" | "hold" | "next" } {
  const painItem = w.items.find((m) => m.pain)
  if (painItem) {
    return {
      kind: "pain",
      title: "Дайте отдых и проверьте ограничение",
      detail: `В «${exercise(painItem.id).name}» отмечена боль. Упражнение исключено из плана до снятия в профиле.`,
    }
  }
  const profile = data.settings?.profile
  if (profile && !w.calibration && !w.light) {
    const eligible = w.items.find((m) => {
      if (data.settings?.blocked?.includes(m.id)) return false
      return recommend(m, profile).kg !== undefined
    })
    if (eligible) {
      return {
        kind: "progress",
        title: `Подтвердите прибавку · ${exercise(eligible.id).name}`,
        detail:
          "Все подходы выполнены уверенно с запасом. Ниже можно принять шаг тренажёра или оставить вес.",
      }
    }
    const repGain = w.items.find((m) => {
      const r = recommend(m, profile)
      return r.reason.startsWith("Если подходы комфортны")
    })
    if (repGain) {
      return {
        kind: "reps",
        title: `Добавьте 1 повтор · ${exercise(repGain.id).name}`,
        detail: "Сохраните тот же вес и попробуйте на одно повторение больше в пределах диапазона.",
      }
    }
  }
  if (nextPlan) {
    return {
      kind: "next",
      title: `Следующее занятие · ${nextPlan.title}`,
      detail: `Запланировано на ${nextPlan.date.slice(8)}.${nextPlan.date.slice(5, 7)} · ориентир ${nextPlan.minutes} мин.`,
    }
  }
  return {
    kind: "hold",
    title: "Сохраняйте текущие веса",
    detail: "Отметьте технику и запас повторений в следующем занятии для точных рекомендаций.",
  }
}

// Historical corrections preserve the workout ID, plan attribution, timing, station and pain flags.
export function correctSet(
  workout: Workout,
  idOrIndex: string | number,
  index: number,
  kg: string,
  reps: string,
): Workout {
  const m =
    typeof idOrIndex === "number"
      ? workout.items[idOrIndex]
      : workout.items.find((x) => x.id === idOrIndex)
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
