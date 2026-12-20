import { bodyweight, exercise, gear, muscles } from "./catalog"
import { guides } from "./guides"
import type { Movement } from "./model"
import { effectiveLoadMode, goalFor, validEntry } from "./training"
import { localTopic, painMessage, type Topic } from "./assistance"

export function taskReason(m?: Movement) {
  if (!m) return "В каталоге нет задания на подход. Откройте наставника из текущей тренировки."
  if (m.pain) return painMessage
  const s = m.sets.find((s) => !s.done)
  if (!s) return "Все подходы записаны. Нового задания пока нет."
  if (s.warmup) return "Сейчас разминка. Она не определяет рабочий вес."
  const n = m.sets.slice(0, m.sets.indexOf(s) + 1).filter((v) => !v.warmup).length
  const g = goalFor(m, s)
  const draft =
    validEntry(m, s) && (!g || g.kg === undefined || String(g.kg) !== s.kg || String(g.reps) !== s.reps)
      ? " На карточке сейчас " +
        s.kg.replace(".", ",") +
        " кг × " +
        s.reps +
        " из текущей записи. Проверьте перед подтверждением."
      : ""
  if (!g)
    return (
      "Подход " + n + " без исходного задания. Самостоятельный ввод не подтверждает прибавку." + draft
    )
  const legacy = effectiveLoadMode(m) === "unknown"
  const weight =
    g.kg === undefined
      ? "Вес не задан"
      : legacy
        ? "Способ записи веса неизвестен"
        : bodyweight(m.id) && g.kg === 0
          ? "Свой вес"
          : g.kg.toLocaleString("ru-RU") +
            " кг" +
            (m.perDumbbell ? " на гантель" : bodyweight(m.id) ? " дополнительно" : "")
  const prev =
    g.previous && !legacy
      ? " Прошлый результат · " + g.previous.kg + " кг × " + g.previous.reps + "."
      : ""
  return (
    "Подход " +
    n +
    " · " +
    weight +
    " · " +
    g.reps +
    " повт. " +
    g.reason +
    " Диапазон задания " +
    m.target.low +
    "–" +
    m.target.high +
    " повт." +
    prev +
    draft
  )
}
export function answer(id: string, topics: Topic[], m?: Movement, blocked = false) {
  const e = exercise(id),
    g = guides[id]
  if (m?.pain || topics.includes("pain")) return painMessage
  if (blocked) return "Упражнение заблокировано. Не выполняйте его. При боли остановитесь."
  const specific =
    "Точная модель неизвестна. Для положений фиксаторов сверьтесь со схемой на тренажёре или попросите тренера показать настройку."
  const texts: Record<Topic, string> = {
    start: g.start,
    move: g.move,
    setup: g.setup ?? "Для этого варианта нет отдельной настройки тренажёра. " + g.start,
    errors: g.errors,
    muscles:
      "Основная группа — " +
      muscles[e.main].toLowerCase() +
      "." +
      (e.secondary.length
        ? " Также работают " + e.secondary.map((n) => muscles[n].toLowerCase()).join(", ") + "."
        : ""),
    equipment: e.equipment.map((i) => gear[i]).join(", ") + ". " + (g.setup ?? g.start),
    plan: taskReason(m),
    specific,
    pain: painMessage,
    scope:
      "Помогу с техникой и текущим заданием. Диагностика, питание и изменение программы здесь недоступны.",
  }
  if(topics.includes("setup")&&topics.includes("specific")&&!topics.includes("scope"))return texts.setup+" "+specific
  for (const key of ["scope", "specific", "plan"] as const) if (topics.includes(key)) return texts[key]
  return [...new Set(topics)].map((k) => texts[k]).join(" ")
}

/** A question may select a reviewed passage, never author a prescription. */
export function localReply(
  id: string,
  question: string,
  m?: Movement,
  blocked = false,
  alternatives: string[] = [],
) {
  const topic = localTopic(question)
  if (blocked || m?.pain || topic === "pain" || topic === "scope")
    return answer(id, [topic ?? "scope"], m, blocked)
  const q = question.toLowerCase().replaceAll("ё", "е")
  if (/не (смог|могу|получ|выш|хват|успел|сдел|выполн)|слишком тяж/.test(q))
    return "Запишите реальные повторения через «Другой результат». При необходимости завершите упражнение. Отметьте сложность и запас повторов. Прибавка не нужна."
  if (/замен|альтернатив|занят/.test(q))
    return alternatives.length
      ? "Варианты для той же группы с учётом доступного оборудования: " +
          alternatives.slice(0, 3).join(", ") +
          ". В тренировке нажмите «Заменить»."
      : "Подходящих альтернатив для текущих условий нет."
  if (topic) return answer(id, [topic], m)
  if (/настро|сиден|сидуш|высот|спинк|регулир/.test(q)) return answer(id, ["setup", "specific"], m)
  if (/мышц|работа[ею]т|нагружа/.test(q)) return answer(id, ["muscles"], m)
  if (/ошиб|нельзя/.test(q)) return answer(id, ["errors"], m)
  if (
    /локт|локоти|кист|ладон|колен|стоп/.test(q) &&
    !guides[id].move.match(/локт|локоти|кист|ладон|колен|стоп/i)
  )
    return "Точных указаний для этой детали нет. Уточните у тренера. " + guides[id].move
  if (/локт|локоти|кист|ладон|колен|стоп|техник|движен|выпол|делать|нача|хват/.test(q))
    return answer(id, ["start", "move"], m)
  if (/снаряд|оборуд|инвентар/.test(q)) return answer(id, ["equipment"], m)
}
