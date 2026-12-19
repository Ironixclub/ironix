import { type ReactNode, useState } from "react"
import { guides } from "@/lib/guides"
import { exercise } from "@/lib/catalog"
import type { Topic } from "@/lib/assistance"
import { answer } from "@/lib/mentor"
import type { Movement, Settings } from "@/lib/model"
import { Illustration, Modal } from "./Shared"

export function GuideDetails({ id }: { id: string }) {
  const g = guides[id]
  return (
    <details className="technique" open>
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

type Message = { question: string; reply: string }

// Free beta: strictly offline algorithmic guide & local instructions. No model or paid API calls.
export function Mentor({
  id,
  settings,
  m,
  countdown,
  close,
}: {
  id: string
  settings?: Settings
  m?: Movement
  countdown?: ReactNode
  close: () => void
}) {
  const [openedDuringRest] = useState(Boolean(countdown))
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
  const latest = messages.at(-1)

  function respond(question: string, topics: Topic[]) {
    set((prev) => [...prev.slice(-9), { question, reply: answer(id, topics, m, blocked) }])
  }

  return (
    <Modal
      title="Инструкция"
      close={close}
      accessory={countdown ?? (openedDuringRest && <small role="status">Отдых окончен</small>)}
    >
      <div className="guideBox stack">
        <div className="row">
          <Illustration id={id} />
          <div>
            <small>Справка IRONIX · работает офлайн без ИИ</small>
            <h3>{exercise(id).name}</h3>
          </div>
        </div>
        {blocked ? (
          <p role="alert">{answer(id, ["pain"], m, true)}</p>
        ) : (
          <>
            <div className="guideLinks">
              {questions.map(([title, topics]) => (
                <button key={title} className="chip" onClick={() => respond(title, topics)}>
                  {title}
                </button>
              ))}
            </div>
            {latest && (
              <div className="guideAnswer" role="status">
                <small>Справка IRONIX</small>
                <b>{latest.question}</b>
                <p>{latest.reply}</p>
              </div>
            )}
            {messages.length > 1 && (
              <details className="technique">
                <summary>Предыдущие подсказки · {messages.length - 1}</summary>
                {messages.slice(0, -1).map((msg, i) => (
                  <p key={i}>
                    <b>{msg.question}</b>
                    <br />
                    {msg.reply}
                  </p>
                ))}
              </details>
            )}
            {g.status === "limited" && <small>Данные ограничены. Уточните технику у тренера.</small>}
            <GuideDetails id={id} />
          </>
        )}
      </div>
    </Modal>
  )
}
