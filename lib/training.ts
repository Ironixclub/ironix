import { bodyweight } from "./catalog"
import type { Data, Workout, Target, Movement, RepSet, Plan, Profile } from "./model"
import { caution } from "./program"
export const numberOf = (s: string) => Number(s.replace(",", "."))
export const valid = (s: RepSet) =>
  /^\d{1,3}$/.test(s.reps) &&
  Number(s.reps) > 0 &&
  /^\d{1,4}([.,]\d{1,3})?$/.test(s.kg) &&
  numberOf(s.kg) <= 1500
export function newSet(source?: RepSet, kg?: number): RepSet {
  return {
    kg: kg !== undefined ? String(kg) : (source?.kg ?? ""),
    reps: source?.reps ?? "",
    done: false,
    rir: "",
    effort: "",
  }
}
export const last = (history: Workout[], id: string) =>
  history.find((w) => w.items.some((m) => m.id === id && (m.pain || m.sets.some((s) => s.done))))
export function movement(data: Data, id: string, target: Target): Movement {
  const w = last(data.history, id),
    prev = w?.items.find((m) => m.id === id),
    sets = prev?.sets.filter((s) => s.done) ?? []
  const base =
    prev && data.settings && target.rir <= prev.target.rir && !data.settings.blocked?.includes(id)
      ? recommend(prev, data.settings.profile).kg
      : undefined
  const accept =
    base !== undefined
      ? data.approvals.find(
          (a) =>
            a.exercise === id &&
            a.workout === w?.id &&
            a.kg > base &&
            a.kg <= base * 1.05 &&
            a.kg <= 1500,
        )
      : undefined
  const kg = prev?.pain ? undefined : (accept?.kg ?? (bodyweight(id) && !sets.length ? 0 : undefined))
  return {
    id,
    sets: Array.from({ length: target.sets }, (_, i) =>
      newSet(prev?.pain ? undefined : (sets[i] ?? sets.at(-1)), kg),
    ),
    target,
    pain: false,
    stable: false,
  }
}
export function createWorkout(data: Data, today: string, plan?: Plan): Workout {
  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join(
      "",
    )
  return {
    id,
    date: today,
    planned: plan?.date === today ? today : undefined,
    title: plan?.title ?? "Свободная тренировка",
    started: Date.now(),
    restEnd: 0,
    items: plan?.ids.map((id) => movement(data, id, plan.target)) ?? [],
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
      ?.sets.filter((s) => s.done)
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
  const sets = m.sets.filter((s) => s.done)
  if (m.pain)
    return {
      reason:
        "Отмечена боль. Прекратите упражнение и обратитесь к специалисту. Прогрессия заблокирована.",
    }
  if (m.target.rir >= 3) return { reason: "Щадящая тренировка. Сохраните запас сил без прибавки веса." }
  if (!sets.length) return { reason: "Нет завершённых подходов." }
  if (
    sets.some(
      (s) =>
        s.effort === "Тяжело" ||
        Number(s.reps) < m.target.low ||
        (s.rir !== "" && Number(s.rir) < m.target.rir),
    )
  )
    return { reason: "Не хватило запаса или повторений. Сохраните нагрузку или снизьте её." }
  if (
    sets.length < Math.max(m.target.sets, m.sets.length) ||
    sets.some((s) => Number(s.reps) < m.target.high)
  )
    return { reason: "Сохраните нагрузку. Сначала освойте верхнюю границу диапазона во всех подходах." }
  if (!m.stable || sets.some((s) => s.rir === ""))
    return {
      reason:
        "Сохраните нагрузку. Для прибавки подтвердите стабильную технику и запас в каждом подходе.",
    }
  const kg = numberOf(sets[0].kg)
  if (!kg || bodyweight(m.id) || new Set(sets.map((s) => numberOf(s.kg))).size > 1 || caution(p))
    return { reason: "Повторите нагрузку, сохраняя технику и запас сил." }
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
  if (!original?.done || !valid({ ...original, kg, reps })) throw new Error("Invalid completed set")
  if (original.kg === kg && original.reps === reps) return workout
  return {
    ...workout,
    items: workout.items.map((x) =>
      x === m
        ? {
            ...x,
            stable: false,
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
