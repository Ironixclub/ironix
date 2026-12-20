import { add, monday, type Data, type Plan, type Workout } from "./model"
import { generate, isPaused } from "./program"
import { totals, working } from "./training"

export function planFinished(w: Workout, date: string) {
  return !w.calibration && !w.repeat && w.planned === date && w.items.some((m) => m.sets.some(working))
}
export function weekStats(
  data: Data,
  date: string,
  today: string,
  plans: Plan[] = [],
  configured = true,
) {
  const start = monday(date),
    days = Array.from({ length: 7 }, (_, i) => add(start, i))
  const sessions = data.history.filter((w) => days.includes(w.date) && w.date <= today)
  const measured = sessions.filter((w) => w.calibration || w.repeat)
  const free = sessions.filter((w) => !w.planned && !w.calibration && !w.repeat)
  const profile = configured ? data.settings?.profile : undefined
  const slots = new Map<string, Plan | undefined>()
  if (profile) {
    let block = plans
    for (const d of days) {
      if (d < profile.start) {
        if (data.settings?.archive.includes(d) && !isPaused(data.settings, d)) slots.set(d, undefined)
        continue
      }
      if (!block.length || d < block[0].date || d > block[block.length - 1].date)
        block = generate(profile, d, data)
      const p = block.find((p) => p.date === d && p.ids.length && !p.calibration && !p.unscheduled)
      if (p && !isPaused(data.settings, d)) slots.set(d, p)
    }
  }
  const completed = new Set<string>()
  let sets = 0,
    target = 0,
    known = true
  for (const d of days) {
    const done = d <= today ? data.history.find((w) => planFinished(w, d)) : undefined
    if (done) {
      completed.add(d)
      // A completed slot keeps its recorded prescription even after editing the schedule.
      const original = done.items.filter((m) => m.plan?.length || m.sets.some(working))
      const expected = original.reduce((sum, m) => sum + m.target.sets, 0)
      slots.set(d, slots.get(d))
      target += expected
      sets += original.reduce(
        (sum, m) => sum + Math.min(m.target.sets, m.sets.filter(working).length),
        0,
      )
    } else if (slots.has(d)) {
      const p = slots.get(d)
      if (!p) known = false
      else target += p.custom?.reduce((sum, m) => sum + m.sets, 0) ?? p.ids.length * p.target.sets
    }
  }
  return {
    days,
    sessions,
    sums: totals(sessions),
    calibrations: measured.length,
    free: free.length,
    planned: slots.size,
    completed: completed.size,
    sets,
    target: known ? target : undefined,
    work: sessions.reduce(
      (n, w) => n + w.items.reduce((sum, m) => sum + m.sets.filter(working).length, 0),
      0,
    ),
  }
}
