import { catalog, exercise, type Muscle, type Exercise } from "./catalog"
import { add, weekday, type Profile, type Plan, type Data, type Settings, type Target } from "./model"
export const caution = (p: Profile) =>
  p.age < 18 || p.age >= 60 || p.level === 0 || !!p.limitations.trim() || !!p.avoid.length
export function target(p: Profile, recover = false): Target {
  const easy = caution(p) || recover,
    strength = p.goal === 1 && !easy
  return {
    sets: easy ? 2 : p.level === 2 ? 4 : 3,
    low: strength ? 5 : p.goal === 0 || p.goal === 4 ? 8 : 10,
    high: strength ? 8 : p.goal === 0 || p.goal === 4 ? 12 : 15,
    rest: strength ? 150 : easy ? 120 : 90,
    rir: easy ? 3 : 2,
  }
}
export function allowed(e: Exercise, p: Profile) {
  return (
    e.equipment.every((i) => p.gear.includes(i)) &&
    ![e.main, ...e.secondary].some((g) => p.avoid.includes(g)) &&
    e.level <= (p.age < 18 || p.age >= 60 || p.limitations.trim() ? 0 : p.level)
  )
}
const splits: Muscle[][] = [
  ["chest", "back", "shoulder", "back", "biceps", "triceps", "forearm"],
  ["quads", "ham", "glutes", "quads", "ham", "calf", "core"],
  ["chest", "quads", "back", "glutes", "shoulder", "core", "ham"],
]
export function isPaused(s: Settings | undefined, day: string) {
  return !!s?.pauses.some((range) => day >= range.from && (!range.to || day <= range.to))
}
export function scheduled(p: Profile, from: string, to: string) {
  const list: string[] = []
  for (let date = from; date <= to; date = add(date, 1))
    if (p.days.includes(weekday(date))) list.push(date)
  return list
}
export function generate(p: Profile, today: string, data: Data): Plan[] {
  const start = p.start
  const offset = Math.max(0, Math.floor((Date.parse(today) - Date.parse(start)) / 86400000 / 28)) * 28
  const first = add(start, offset)
  const available = catalog.filter((e) => allowed(e, p) && !data.settings?.blocked?.includes(e.id))
  const dates = scheduled(p, first, add(first, 27))
  const calibrated = new Set(
    data.history
      .find((w) => w.calibration)
      ?.items.filter((m) => !m.pain && m.sets.some((s) => s.done))
      .map((m) => m.id),
  )
  let previous: Muscle[] = []
  return dates.map((date, i) => {
    const recent = data.history
      .filter((w) => w.date === add(date, -1))
      .flatMap((w) => w.items.map((m) => exercise(m.id).main))
    const consecutive = dates[i - 1] === add(date, -1)
    const tired = [...recent, ...(consecutive ? previous : [])]
    const split =
      p.days.length === 1 || p.style === "full"
        ? 2
        : p.style === "split"
          ? i % 2
          : p.days.length === 3
            ? i % 3
            : i % 2
    const t = target(p, !!tired.length)
    const size = Math.min(9, Math.max(2, Math.floor(p.minutes / (t.rest > 120 ? 12 : 10))))
    const picks: Exercise[] = []
    const focus = p.focus.filter(
      (g) => !tired.includes(g) && (split === 2 || splits[split].includes(g)),
    )
    const order =
      p.goal === 1 && split === 2
        ? ["quads" as const, "back" as const, ...splits[split]]
        : splits[split]
    const desired = [...focus.slice(0, p.goal === 4 ? 3 : 1), ...order, ...p.focus]
    const pool = available.filter((e) => !tired.includes(e.main))
    for (const group of [...desired, ...pool.map((e) => e.main)]) {
      if (picks.length >= size) break
      const options = pool.filter((e) => !picks.includes(e) && e.main === group)
      if (options.length)
        picks.push(
          options.find((e) => calibrated.has(e.id)) ??
            options[split === 2 && p.days.length > 1 && options.length > 1 ? 1 : 0],
        )
    }
    previous = picks.map((e) => e.main)
    const legs: Muscle[] = ["quads", "glutes", "calf", "ham"]
    const upper = previous.some((g) => !legs.includes(g) && g !== "core"),
      lower = previous.some((g) => legs.includes(g))
    return {
      date,
      title: !picks.length
        ? "Восстановление"
        : upper && lower
          ? "Всё тело"
          : upper
            ? "Верх тела"
            : lower
              ? "Низ тела"
              : "Корпус",
      ids: picks.map((e) => e.id),
      target: t,
      minutes: Math.min(p.minutes, picks.length * (t.rest > 120 ? 12 : 10)),
    }
  })
}
export function calibration(p: Profile, today: string, data: Data): Plan {
  const first = generate({ ...p, start: today }, today, data).find((day) => day.ids.length)
  const ids = first?.ids.slice(0, Math.min(3, Math.floor(p.minutes / 10))) ?? []
  return {
    date: today,
    title: "Калибровочная тренировка",
    calibration: true,
    ids,
    target: target(p, true),
    minutes: ids.length * 8,
  }
}

export function streak(data: Data, today: string) {
  const s = data.settings
  if (!s) return 0
  const dates = [...new Set([...s.archive, ...scheduled(s.profile, s.profile.start, today)])]
    .sort()
    .reverse()
  let count = 0
  const done = new Set(data.history.map((w) => w.planned))
  for (const date of dates) {
    if (done.has(date)) count++
    else if (date < today && !isPaused(s, date)) break
  }
  return count
}
