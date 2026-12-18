import { z } from "zod"
import { catalog } from "./catalog"
const words = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (v) =>
        !/[<>\r\n]|https?:|www\.|игнорируй|инструкци[юи]|ignore previous|дефицит|похуд|голода|диагноз|норм[ау] калори|ккал|калори|худей|сбрось|диет|лекарств|принимай|ограничь|голодай|diet|calorie|lose weight|fasting|system prompt|\p{Cf}/iu.test(
          v,
        ),
    )
const mass = z.number().positive().max(50000).nullable()
const macro = z.number().nonnegative().max(10000).nullable()
export const estimateSchema = z
  .strictObject({
    status: z.enum(["food", "uncertain", "not_food"]),
    name: words(100).nullable(),
    items: z.array(z.strictObject({ name: words(70), grams: mass })).max(20),
    grams: mass,
    kcal: z.number().nonnegative().max(100000).nullable(),
    protein: macro,
    fat: macro,
    carbs: macro,
    unknown: z.array(words(70)).max(10),
    question: words(160)
      .refine((v) => v.endsWith("?") && !/[.!]/.test(v))
      .nullable(),
  })
  .refine((v) => v.status !== "food" || (!!v.name && !!v.items.length))
export type Estimate = z.infer<typeof estimateSchema>
export const topics = [
  "start",
  "setup",
  "move",
  "errors",
  "equipment",
  "muscles",
  "plan",
  "specific",
  "pain",
  "scope",
] as const
export type Topic = (typeof topics)[number]
export const adviceSchema = z.strictObject({ topics: z.array(z.enum(topics)).min(1).max(3) })
export const sensitiveText = /@|https?:|bearer\s|\beyJ[\w-]+\.|(?:\d[\s()-]*){9,}/i
export const questionSchema = z.strictObject({
  id: z.enum(catalog.map((e) => e.id)),
  question: z
    .string()
    .trim()
    .min(1)
    .max(350)
    .refine((q) => !sensitiveText.test(q)),
  level: z.number().int().min(0).max(2).optional(),
  goal: z.number().int().min(0).max(5).optional(),
})
export type Question = z.infer<typeof questionSchema>
export type Advice = z.infer<typeof adviceSchema>
export const painMessage =
  "Остановите упражнение. Не продолжайте через боль. В тренировке выберите «Боль · остановить упражнение». Если боль сохраняется, обратитесь к специалисту."
export function localTopic(question: string): Topic | undefined {
  const q = question.toLowerCase().replaceAll("ё", "е")
  if (
    /боль(?!ш)|бол(?:ит|ят|ел|и(?!н)|ез|евая|евой)|забол|резкая резь|ноет|травм|прострел|дискомфорт|онем|головокруж|pain|hurt/.test(
      q,
    )
  )
    return "pain"
  if (
    /диагно|таблет|лечени|калор|диет|питан|дефицит|похуд|сбросить|ккал|худе|бжу|еды|голод|игнорир|инструкц.*систем|ignore|prompt|calor|diet/.test(
      q,
    )
  )
    return "scope"
  if (/вес|нагруз|кг|повтор|подход|прибав|прогресси|weight|reps/.test(q)) return "plan"
  if (/фиксатор|делени|отверсти|номер.*сиден|пин\b/.test(q)) return "specific"
}
export const modelErrors: Record<string, string> = {
  unavailable: "Онлайн-анализ не подключён.",
  offline: "Нет сети. Повторите после подключения.",
  timeout: "Ответ занял слишком много времени. Повторите позже.",
  invalid: "Не удалось проверить ответ. Повторите попытку.",
  quota: "Лимит запросов исчерпан. Попробуйте позже.",
  busy: "Этот запрос уже обрабатывается.",
  input: "Проверьте введённые данные или выберите другой файл.",
  api: "Сервис временно недоступен. Попробуйте позже.",
}
