import { catalog, exercise, muscles, type Muscle, type Exercise } from "./catalog"
import {
  add,
  weekday,
  weekDays,
  type Profile,
  type Plan,
  type Data,
  type Settings,
  type Target,
} from "./model"
export const caution = (p: Profile) =>
  p.age < 18 || p.age >= 60 || p.level === 0 || !!p.limitations.trim() || !!p.avoid.length
export function target(p: Profile, recover = false): Target {
  const easy = caution(p) || recover,
    strength = p.goal === 1 && !easy
  return {
    ...(recover ? { recovery: true } : {}),
    sets: easy || p.goal === 5 ? 2 : p.level === 2 ? 4 : 3,
    low: strength ? 5 : p.goal === 0 || p.goal === 4 ? 8 : 10,
    high: strength ? 8 : p.goal === 0 || p.goal === 4 ? 12 : 15,
    rest: strength ? 150 : easy ? 120 : 90,
    rir: easy || p.goal === 5 ? 3 : 2,
  }
}
export function allowed(e: Exercise, p: Profile) {
  return (
    e.equipment.every((i) => p.gear.includes(i)) &&
    ![e.main, ...e.secondary].some((g) => p.avoid.includes(g)) &&
    e.level <= (p.age < 18 || p.age >= 60 || p.limitations.trim() ? 0 : p.level)
  )
}
export function secondaryExcluded(id: string, avoid: Muscle[]): Muscle[] {
  return exercise(id).secondary.filter((g) => avoid.includes(g))
}
export type ConstraintFix = {
  message: string
  action: "add_bodyweight" | "clear_avoid" | "switch_full" | "add_day" | "unblock"
  muscle?: Muscle
  label: string
}
export function diagnoseConstraints(p: Profile, data: Data): ConstraintFix[] {
  const fixes: ConstraintFix[] = []
  const choice = formatChoice(p, data)
  if (!choice.pool.length) {
    if (!p.gear.includes(14)) {
      fixes.push({
        message: "С выбранным оборудованием нет подходящих упражнений.",
        action: "add_bodyweight",
        label: "Добавить «Свой вес»",
      })
    }
    if (p.avoid.length) {
      const m = p.avoid[0]
      fixes.push({
        message: `Исключение «${muscles[m]}» убирает доступные движения (включая вторичную нагрузку).`,
        action: "clear_avoid",
        muscle: m,
        label: `Вернуть «${muscles[m]}»`,
      })
    }
    if (data.settings?.blocked?.length) {
      fixes.push({
        message: "Часть доступных движений заблокирована из-за боли.",
        action: "unblock",
        label: "Проверить ограничения в профиле",
      })
    }
    return fixes
  }
  if (choice.warning) {
    if (choice.warning.includes("Нужно занятий в неделю")) {
      fixes.push({
        message: choice.warning,
        action: "switch_full",
        label: "Переключить на «Всё тело»",
      })
      fixes.push({
        message: "Либо добавьте ещё один тренировочный день в расписании.",
        action: "add_day",
        label: "Изменить дни недели",
      })
    } else if (choice.warning.includes("мешают исключения мышц") && p.avoid.length) {
      fixes.push({
        message: choice.warning,
        action: "switch_full",
        label: "Переключить на «Всё тело»",
      })
      fixes.push({
        message: `Снять исключение с группы «${muscles[p.avoid[0]]}».`,
        action: "clear_avoid",
        muscle: p.avoid[0],
        label: `Вернуть «${muscles[p.avoid[0]]}»`,
      })
    } else if (choice.warning.includes("не хватает оборудования") && !p.gear.includes(14)) {
      fixes.push({
        message: choice.warning,
        action: "add_bodyweight",
        label: "Добавить «Свой вес»",
      })
    } else {
      fixes.push({
        message: choice.warning,
        action: "switch_full",
        label: "Переключить на «Всё тело»",
      })
    }
  }
  return fixes
}
export const formats = {
  auto: ["Автоматический подбор", "Выбираем схему по вашим дням, опыту и доступным упражнениям."],
  full: ["Full Body", "Все основные группы мышц за тренировку."],
  split: ["Upper / Lower", "Отдельно верх и низ тела."],
  ppl: ["Push / Pull / Legs", "Грудь, плечи и трицепс; спина и бицепс; отдельный день ног."],
  groups: ["Сплит", "Распределение мышечных групп по дням."],
} as const
type Format = Exclude<keyof typeof formats, "auto">
const upper: Muscle[] = ["chest", "back", "shoulder", "back", "biceps", "triceps", "forearm"]
const legs: Muscle[] = ["quads", "ham", "glutes", "quads", "ham", "calf"]
const rotations: Record<Format, [string, Muscle[]][]> = {
  full: [
    [
      "Всё тело",
      [
        "chest",
        "quads",
        "back",
        "glutes",
        "shoulder",
        "ham",
        "core",
        "biceps",
        "triceps",
        "calf",
        "forearm",
      ],
    ],
  ],
  split: [
    ["Верх тела", upper],
    ["Низ тела", [...legs, "core"]],
  ],
  ppl: [
    ["Тяги", ["back", "biceps", "back", "forearm"]],
    ["Жимы", ["chest", "shoulder", "triceps"]],
    ["Ноги", [...legs, "core"]],
  ],
  groups: [
    ["Грудь и трицепс", ["chest", "triceps"]],
    ["Спина и бицепс", ["back", "biceps", "forearm"]],
    ["Ноги", legs],
    ["Плечи и руки", ["shoulder", "biceps", "triceps", "core"]],
  ],
}
export const splitDays = (style: Format) => rotations[style].map(([name]) => name)

export function formatChoice(p: Profile, data: Data) {
  const pool = catalog.filter((e) => allowed(e, p) && !data.settings?.blocked?.includes(e.id))
  const has = (groups: Muscle[]) => pool.some((e) => groups.includes(e.main))
  const days = p.days.length
  const adjacent = p.days.some((d) => p.days.includes((d + 1) % 7))
  function conflict(style: Format) {
    if (style === "full") return ""
    if (days < rotations[style].length)
      return "Нужно занятий в неделю — от " + rotations[style].length + "."
    const missing = rotations[style].find(([, groups]) => !has(groups.filter((g) => g !== "core")))
    if (missing) {
      const candidates = catalog.filter((e) => e.main !== "core" && missing[1].includes(e.main))
      const equipped = candidates.filter((e) => e.equipment.every((i) => p.gear.includes(i)))
      const reason = !equipped.length
        ? "не хватает оборудования"
        : equipped.some((e) => allowed(e, p))
          ? "доступные движения заблокированы"
          : equipped.some((e) => allowed(e, { ...p, avoid: [] }))
            ? "мешают исключения мышц"
            : "учтены опыт и ограничения"
      return "Не для каждого дня есть упражнения. «" + missing[0] + "» — " + reason + "."
    }
    return ""
  }
  const restricted = caution(p) || p.minutes < 40 || pool.length < 8
  const simple = !adjacent && (p.goal === 5 || p.goal === 2 || p.goal === 3 || days < 3)
  const recommended: Format =
    days === 1 || conflict("split") || restricted || simple
      ? "full"
      : p.level === 2 &&
          p.goal === 4 &&
          days >= 4 &&
          days <= 5 &&
          p.minutes >= 45 &&
          !conflict("groups")
        ? "groups"
        : days >= 5 && p.level > 0 && !conflict("ppl")
          ? "ppl"
          : "split"
  const selected = p.style && p.style !== "auto" ? p.style : !p.name && !p.age ? "split" : recommended
  const warning = conflict(selected)
  const style = warning ? recommended : selected
  const reason =
    days === 1
      ? "При одном занятии в неделю объединим доступные группы."
      : conflict("split") || pool.length < 8
        ? "Выбор упражнений ограничен, собираем их в одном занятии."
        : p.minutes < 40
          ? "За " + p.minutes + " мин уделим время разным группам."
          : caution(p)
            ? "Начнём с простой схемы и двух подходов с запасом."
            : recommended === "groups"
              ? "Ваш опыт и цель позволяют распределить приоритеты по отдельным дням."
              : recommended === "full"
                ? "Между занятиями есть дни отдыха, поэтому можно сочетать разные группы."
                : adjacent
                  ? "Есть занятия подряд. Чередуем группы для восстановления."
                  : "При таком расписании можно отдельно тренировать верх и низ."
  return { recommended, style, warning, reason, pool }
}
export function exampleWeek(style: keyof typeof formats, p: Profile, data: Data, today: string) {
  const selection = formatChoice({ ...p, style }, data)
  if (selection.warning) return selection.warning
  return generate({ ...p, start: today, style }, today, data)
    .slice(0, p.days.length)
    .map((day) => weekDays[weekday(day.date)] + " · " + (day.ids.length ? day.title : "Отдых"))
    .join("  /  ")
}
export function isPaused(s: Settings | undefined, day: string) {
  return (
    !!s?.restDays?.includes(day) ||
    !!s?.pauses.some((range) => day >= range.from && (!range.to || day <= range.to))
  )
}
export function scheduled(p: Profile, from: string, to: string) {
  const list: string[] = []
  for (let date = from; date <= to; date = add(date, 1))
    if (p.days.includes(weekday(date))) list.push(date)
  return list
}
export function effectiveScheduled(s: Settings, from: string, to: string) {
  const moved = s.rescheduled ?? {}
  const base = scheduled(s.profile, from, to).filter((d) => !moved[d])
  const incoming = Object.entries(moved)
    .filter(([orig, target]) => orig >= s.profile.start && target >= from && target <= to)
    .map(([, target]) => target)
  return [...new Set([...base, ...incoming])].sort()
}
// A scheduled slot can be an intentional recovery day when no group is available.
// Resolve only ambiguous slots. Skip current-day advice here to avoid recursion.
export function countsAsSession(data: Data, date: string) {
  const settings = data.settings
  if (!settings || date < settings.profile.start) return true
  if (settings.rescheduled?.[date]) return false
  const p = settings.profile
  const prior = add(date, -1)
  if (!p.days.includes(weekday(prior)) && !data.history.some((w) => w.date === prior && !w.repeat))
    return true
  const slot = planBlock(p, date, data, false).find((day) => day.date === date)
  return !slot || slot.ids.length > 0
}
export function recoveryReason(data: Data, day: string) {
  const past = data.history.filter((w) => w.date < day && !w.repeat)
  const last = past[0]
  if (!last) return ""
  const config = data.settings
  if (last.date < add(day, -7) || config?.pauses.some((p) => p.to && p.to >= last.date && p.to < day))
    return "После перерыва начните с меньшего числа подходов и без прибавки."
  if (
    config &&
    effectiveScheduled(config, add(last.date, 1), add(day, -1)).some(
      (d) => d >= config.profile.start && !isPaused(config, d) && countsAsSession(data, d),
    )
  )
    return "После пропуска оставьте запас. Догонять график не нужно."
  if (
    last.date >= add(day, -2) &&
    (last.light ||
      last.items.some((m) =>
        m.sets.some(
          (s) =>
            s.done &&
            !s.warmup &&
            (s.effort === "Тяжело" || (s.rir !== "" && Number(s.rir) < m.target.rir)),
        ),
      ))
  )
    return "Недавняя усталость или небольшой запас повторений. Сегодня меньше подходов, без прибавки."
  return ""
}
export function generate(p: Profile, today: string, data: Data): Plan[] {
  return planBlock(p, today, data, true)
}
function planBlock(p: Profile, today: string, data: Data, withAdvice: boolean): Plan[] {
  const start = p.start
  const offset = Math.max(0, Math.floor((Date.parse(today) - Date.parse(start)) / 86400000 / 28)) * 28
  const first = add(start, offset)
  const { pool: available, style } = formatChoice(p, data)
  const rotation = rotations[style]
  const dates = scheduled(p, first, add(first, 27))
  const movedIntoBlock = Object.entries(data.settings?.rescheduled ?? {})
    .filter(
      ([orig, target]) =>
        orig >= start &&
        orig < first &&
        target >= first &&
        target <= add(first, 27) &&
        !data.history.some((w) => w.planned === orig),
    )
    .map(([orig]) => orig)
  const blockDates = [...new Set([...movedIntoBlock, ...dates])].sort()
  const calibrated = new Set(
    data.history
      .find((w) => w.calibration && !w.repeat)
      ?.items.filter((m) => !m.pain && m.sets.some((s) => s.done && !s.warmup))
      .map((m) => m.id),
  )
  let previous: Muscle[] = []
  return blockDates.map((date, i) => {
    const recent = data.history
      .filter((w) => w.date === add(date, -1) && !w.repeat)
      .flatMap((w) => w.items.map((m) => exercise(m.id).main))
    const consecutive = blockDates[i - 1] === add(date, -1) && !isPaused(data.settings, blockDates[i - 1])
    const tired = [...recent, ...(consecutive ? previous : [])]
    const [title, groups] = rotation[(i + (p.splitStart ?? 0)) % rotation.length]
    const reason = withAdvice && date === today ? recoveryReason(data, today) : ""
    const t = target(p, !!tired.length || !!reason)
    const size = Math.min(9, Math.max(2, Math.floor(p.minutes / (t.rest > 120 ? 12 : 10))))
    const picks: Exercise[] = []
    const focus = p.focus.filter(
      (g) => groups.includes(g) && !p.avoid.includes(g) && !tired.includes(g),
    )
    const order: Muscle[] =
      style === "full" && p.goal === 1
        ? ["quads", "back", ...groups]
        : style === "full" && p.goal === 5
          ? ["quads", "chest", "back", "ham", "core", ...groups]
          : groups
    const pool = available.filter((e) => groups.includes(e.main) && !tired.includes(e.main))
    const preferred = focus.filter((g) => pool.some((e) => e.main === g)).slice(0, p.goal === 4 ? 3 : 2)
    const desired = [...preferred, ...order, ...pool.map((e) => e.main)]
    // Keep short full-body sessions balanced even with a strong focus preference.
    if (style === "full") {
      const firstGroup = desired.find((g) => pool.some((e) => e.main === g) && g !== "core")
      const other = desired.find(
        (g) =>
          g !== "core" &&
          pool.some((e) => e.main === g) &&
          firstGroup &&
          legs.includes(g) !== legs.includes(firstGroup),
      )
      if (firstGroup && other) {
        desired.splice(desired.indexOf(firstGroup), 1)
        desired.splice(desired.indexOf(other), 1)
        desired.unshift(firstGroup, other)
      }
    }
    for (const group of desired) {
      if (picks.length >= size) break
      const options = pool.filter((e) => !picks.includes(e) && e.main === group)
      if (options.length)
        picks.push(
          options.find((e) => calibrated.has(e.id)) ??
            options[style === "full" && p.days.length > 1 && options.length > 1 ? 1 : 0],
        )
    }
    const movedTo = !data.history.some((w) => w.planned === date)
      ? data.settings?.rescheduled?.[date]
      : undefined
    const effectiveDate = movedTo ?? date
    const override =
      !data.history.some((w) => w.planned === effectiveDate) &&
      (data.settings?.planOverrides?.[effectiveDate] ?? data.settings?.planOverrides?.[date])
    const overriddenIds = override
      ? override.ids.filter((id) => {
          const ex = catalog.find((c) => c.id === id)
          return (
            ex &&
            !data.settings?.blocked?.includes(id) &&
            ![ex.main, ...ex.secondary].some((g) => p.avoid.includes(g))
          )
        })
      : undefined
    const finalIds = overriddenIds ?? picks.map((e) => e.id)
    previous = finalIds.map((id) => exercise(id).main)
    const upper = previous.some((g) => !legs.includes(g) && g !== "core"),
      lower = previous.some((g) => legs.includes(g))
    return {
      date: effectiveDate,
      ...(movedTo ? { originalDate: date } : {}),
      reason:
        reason ||
        (tired.length
          ? "Вчера были запланированы или выполнены упражнения. Чередуем основные группы и оставляем запас."
          : undefined),
      title: !finalIds.length
        ? "Восстановление"
        : overriddenIds
          ? title
          : style !== "full"
            ? title
            : upper && lower
              ? "Всё тело"
              : upper
                ? "Верх тела"
                : lower
                  ? "Низ тела"
                  : "Корпус",
      ids: finalIds,
      target: t,
      minutes: Math.min(p.minutes, finalIds.length * (t.rest > 120 ? 12 : 10)),
    }
  }).sort((a, b) => a.date.localeCompare(b.date))
}
// Full Body calibration covering ~8 core movement patterns (press, pull, legs, arms, core) in 2 sets each.
const calibrationPatterns: { group: Muscle; prefer: string[] }[] = [
  { group: "chest", prefer: ["bench", "dbbench", "machine", "push", "floor", "incline-dumbbell-press"] },
  { group: "back", prefer: ["pulldown", "pull", "machine-high-row", "row", "dbrow", "yraise"] },
  { group: "quads", prefer: ["legs", "goblet", "squat", "smith", "hack-squat", "air", "ext"] },
  { group: "back", prefer: ["row", "dbrow", "chest-supported-dumbbell-row", "chest-supported-t-bar-row", "pulldown", "yraise"] },
  { group: "shoulder", prefer: ["press", "shoulder-press-machine", "lateral", "machine-lateral-raise", "face", "wall"] },
  { group: "ham", prefer: ["rdl", "legcurl", "seated-leg-curl", "hinge", "standing-leg-curl-machine", "steps"] },
  { group: "biceps", prefer: ["curl", "barcurl", "hammer", "machine-preacher-curl", "cable-curl", "resist"] },
  { group: "triceps", prefer: ["rope", "machine-triceps-extension", "dips", "kick", "close"] },
  { group: "glutes", prefer: ["bridge", "lunge", "hip-abduction-machine", "cable-pull-through", "abduction"] },
  { group: "core", prefer: ["crunch", "deadbug", "machine-abdominal-crunch", "cable-crunch"] },
]
export function calibration(p: Profile, today: string, data: Data): Plan {
  const pool = formatChoice(p, data).pool
  const picked: string[] = []
  const maxCount = Math.min(8, Math.max(3, Math.floor(p.minutes / 5)))
  const focusPatterns = p.focus.map((group) => ({ group, prefer: [] as string[] }))
  for (const slot of [...focusPatterns, ...calibrationPatterns]) {
    if (picked.length >= maxCount) break
    const candidates = pool.filter((e) => e.main === slot.group && !picked.includes(e.id))
    if (!candidates.length) continue
    const preferred = slot.prefer.find((id) => candidates.some((c) => c.id === id))
    picked.push(preferred ?? candidates[0].id)
  }
  if (picked.length < maxCount) {
    for (const e of pool) {
      if (picked.length >= maxCount) break
      if (!picked.includes(e.id)) picked.push(e.id)
    }
  }
  const baseTarget = target(p, true)
  return {
    date: today,
    title: "Калибровочная тренировка",
    calibration: true,
    ids: picked,
    target: { ...baseTarget, sets: 2, low: 8, high: 12, rest: 90, rir: 3, recovery: true },
    minutes: Math.max(15, picked.length * 5),
  }
}
export function missedRecentPlan(data: Data, today: string): Plan | undefined {
  const s = data.settings
  if (!s || s.needsCalibration) return undefined
  const lookback = add(today, -7)
  const from = lookback < s.profile.start ? s.profile.start : lookback
  if (from >= today) return undefined
  const blockDates = [...new Set([from, add(today, -1)])]
  const blocks = blockDates.flatMap((d) => planBlock(s.profile, d, data, false))
  const seen = new Set<string>()
  const unique = blocks.filter((p) => {
    const k = (p.originalDate ?? p.date) + ":" + p.date
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return unique
    .filter(
      (p) =>
        p.date >= from &&
        p.date < today &&
        p.ids.length > 0 &&
        !isPaused(s, p.date) &&
        !s.rescheduled?.[p.originalDate ?? p.date] &&
        !data.history.some((w) => w.planned === p.date && !w.calibration && !w.repeat),
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0]
}

export function repeatDue(data: Data, today: string) {
  const s = data.settings
  if (
    !s?.profile.name ||
    s.needsCalibration ||
    isPaused(s, today) ||
    (s.remindAfter && s.remindAfter > today)
  )
    return false
  const start = data.history.find((w) => w.calibration)?.date ?? s.profile.start
  return add(start, 28) <= today
}
export function repeatPlan(p: Profile, today: string, data: Data): Plan {
  const base = calibration(p, today, data)
  const available = formatChoice(p, data).pool
  const prior = data.history
    .filter((w) => !w.repeat)
    .flatMap((w) =>
      w.items.filter((m) => !m.pain && m.sets.some((s) => s.done && !s.warmup)).map((m) => m.id),
    )
  const ids = Array.from(new Set([...prior, ...base.ids]))
    .filter((id) => available.some((e) => e.id === id))
    .slice(0, Math.min(3, Math.floor(p.minutes / 10)))
  return { ...base, ids, minutes: ids.length * 8, repeat: true, title: "Повторная калибровка" }
}
export function streak(data: Data, today: string) {
  const s = data.settings
  if (!s) return 0
  const dates = [...new Set([...s.archive, ...effectiveScheduled(s, s.profile.start, today)])]
    .sort()
    .reverse()
  let count = 0
  const done = new Set(data.history.map((w) => w.planned))
  for (const date of dates) {
    if (done.has(date)) count++
    else if (date < today && !isPaused(s, date) && countsAsSession(data, date)) break
  }
  return count
}
