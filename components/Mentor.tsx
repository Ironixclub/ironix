import { useState } from "react"
import { Send } from "lucide-react"
import { guides } from "@/lib/guides"
import { exercise } from "@/lib/catalog"
import { sensitiveText, adviceSchema, localTopic, type Topic } from "@/lib/assistance"
import { answer } from "@/lib/mentor"
import type { Movement, Settings } from "@/lib/model"
import { Modal } from "./Shared"
import { useAssistant } from "./useAssistant"

export function GuideDetails({ id }: { id: string }) {
  const g = guides[id]
  return (
    <details className="technique">
      <summary>Техника и частые ошибки</summary>
      {g.setup && (
        <p>
          <b>Настройка. </b>
          {g.setup}
        </p>
      )}
      <p>
        <b>В начале. </b>
        {g.start}
      </p>
      <p>
        <b>Движение. </b>
        {g.move}
      </p>
      <p>
        <b>Ошибки. </b>
        {g.errors}
      </p>
      <small>
        При боли остановитесь. {g.setup && "Уточните регулировки по инструкции вашей модели. "}
        {g.status === "limited"
          ? "Источник ограничен, уточните технику у тренера."
          : "Сверено с описанием движения."}
      </small>
      <a href={g.url} target="_blank" rel="noreferrer">
        Источник · {new URL(g.url).hostname.replace(/^www\./, "")} ↗
      </a>
    </details>
  )
}
type Message = { question: string; reply: string; online: boolean }
export function Mentor({
  id,
  settings,
  m,
  close,
}: {
  id: string
  settings?: Settings
  m?: Movement
  close: () => void
}) {
  const { disabled, busy, error, send, cancel, warn } = useAssistant()
  const [q, type] = useState("")
  const [messages, set] = useState<Message[]>([])
  const blocked = settings?.blocked?.includes(id) || m?.pain
  const g = guides[id]
  const questions: [string, Topic[]][] = [
    ["Как выполнять?", ["start", "move"]],
    ["Частые ошибки", ["errors"]],
    ["Какие мышцы?", ["muscles"]],
  ]
  if (g.setup) questions.push(["Как настроить?", ["setup"]])
  if (m) questions.unshift(["Почему этот вес и повторы?", ["plan"]])
  const last = messages.at(-1)
  function respond(question: string, topics: Topic[], online = false) {
    warn("")
    set((prev) => [...prev.slice(-9), { question, reply: answer(id, topics, m, blocked), online }])
  }
  async function ask(e: React.FormEvent) {
    e.preventDefault()
    const question = q.trim()
    if (!question || busy) return
    const topic = localTopic(question)
    if (blocked || topic) respond(question, [topic ?? "pain"])
    else {
      if (sensitiveText.test(question))
        return warn("Уберите из вопроса контакты, ссылки и ключи доступа.")
      const existing = messages.find((msg) => msg.question === question)
      if (existing) {
        set((prev) => [...prev.filter((v) => v !== existing), existing])
        warn("")
      } else {
        const p = settings?.profile
        const data = await send(
          "mentor",
          JSON.stringify({ question, id, ...(p?.name ? { goal: p.goal, level: p.level } : {}) }),
          adviceSchema,
        )
        if (!data) return
        respond(question, data.topics, true)
      }
    }
    type("")
  }
  return (
    <Modal title="Наставник" close={close}>
      <div className="guideBox stack">
        <div>
          <small>Справка IRONIX · доступна офлайн</small>
          <h3>{exercise(id).name}</h3>
        </div>
        {blocked ? (
          <p role="alert">{answer(id, ["pain"], m, true)}</p>
        ) : (
          <>
            <div className="guideLinks">
              {questions.map(([title, topics]) => (
                <button
                  key={title}
                  className="chip"
                  disabled={busy}
                  onClick={() => respond(title, topics)}
                >
                  {title}
                </button>
              ))}
            </div>
            {messages.length > 1 && (
              <details className="technique">
                <summary>Предыдущие вопросы · {messages.length - 1}</summary>
                {messages.slice(0, -1).map((msg, i) => (
                  <p key={i}>
                    <b>{msg.question}</b>
                    <br />
                    {msg.reply}
                  </p>
                ))}
              </details>
            )}
            {last && (
              <div className="guideAnswer" role="status">
                <small>
                  {last.online ? "Подбор разделов с ИИ · локальная справка" : "Справка IRONIX"}
                </small>
                <b>{last.question}</b>
                <p>{last.reply}</p>
              </div>
            )}
            {g.status === "limited" && <small>Данные ограничены. Уточните технику у тренера.</small>}
            <GuideDetails id={id} />
            <form onSubmit={ask} className="stack">
              <label>
                Свой вопрос
                <div className="askLine">
                  <input
                    value={q}
                    onChange={(e) => {
                      type(e.target.value)
                      warn("")
                    }}
                    maxLength={350}
                    readOnly={busy}
                    placeholder="Например, куда вести локти?"
                  />
                  <button className="circle" aria-label="Отправить вопрос" disabled={busy || !q.trim()}>
                    <Send size={18} />
                  </button>
                </div>
              </label>
              {busy && (
                <button type="button" className="secondary" onClick={cancel}>
                  Отменить запрос
                </button>
              )}
              {error && <p role="alert">{error} Быстрые вопросы работают без сети.</p>}
              {disabled && !error ? (
                <small>
                  Онлайн-подбор не подключён. Быстрые вопросы и пояснение задания работают локально.
                </small>
              ) : (
                <small>
                  Для подбора подсказок Google Gemini может получить вопрос, упражнение, опыт и цель. Не
                  указывайте личные данные. Задание остаётся на устройстве.
                </small>
              )}
            </form>
          </>
        )}
      </div>
    </Modal>
  )
}
