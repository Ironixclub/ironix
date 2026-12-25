import { ModelReview } from "./ModelReview"
import { useAssistant } from "./useAssistant"
import { adviceSchema, questionSchema } from "@/lib/assistance"
import { ArrowUp } from "lucide-react"
import { demonstration } from "@/lib/media"
import { type ReactNode, useState, useSyncExternalStore } from "react"
import { guides } from "@/lib/guides"
import { exercise, gear } from "@/lib/catalog"
import type { Topic } from "@/lib/assistance"
import { answer, localReply } from "@/lib/mentor"
import type { Movement, Settings } from "@/lib/model"
import { Gear, Illustration, Modal } from "./Shared"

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

type Message = { question: string; reply: string; classified?: boolean }

type Context = {
  id: string
  settings?: Settings
  m?: Movement
  station?: string
  alternatives?: string[]
}
export function Mentor({
  countdown,
  close,
  ...props
}: Context & { countdown?: ReactNode; close: () => void }) {
  const [started] = useState(Boolean(countdown))
  return (
    <Modal
      title="Инструкция"
      close={close}
      accessory={countdown ?? (started && <small role="status">Отдых окончен</small>)}
    >
      <h3>{exercise(props.id).name}</h3>
      <MentorBody {...props} />
    </Modal>
  )
}

function listenOnline(callback: () => void) {
  window.addEventListener("online", callback)
  window.addEventListener("offline", callback)
  return () => {
    window.removeEventListener("online", callback)
    window.removeEventListener("offline", callback)
  }
}
function Demonstration({ id }: { id: string }) {
  const e = exercise(id)
  const [view, show] = useState("Движение")
  const [failed, fail] = useState(false)
  const [slow, speed] = useState(false)
  const connected = useSyncExternalStore(
    listenOnline,
    () => navigator.onLine,
    () => false,
  )
  const media = demonstration(e)
  const movie =
    media.kind === "media" && media.media.type !== "image" && !failed && connected
      ? media.media
      : undefined
  const options = [
    "Движение",
    ...(e.equipment.length ? ["Оборудование"] : []),
    ...(movie ? ["Видео"] : []),
  ]
  return (
    <div className="demo">
      {options.length > 1 && (
        <div className="demoOptions">
          {options.map((o) => (
            <button
              key={o}
              aria-pressed={(view === "Видео" && !movie ? "Движение" : view) === o}
              onClick={() => show(o)}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {view === "Оборудование" ? (
        <>
          {process.env.NEXT_PUBLIC_EQUIPMENT_REVIEW === "1" && <ModelReview key={id} exerciseId={id} />}
          <div className="demoGear">
            {e.equipment.map((i) => (
              <figure key={i}>
                <Gear i={i} />
                <figcaption>{gear[i]}</figcaption>
              </figure>
            ))}
          </div>
        </>
      ) : view === "Видео" && movie ? (
        <>
          <video
            ref={(node) => {
              if (node) node.playbackRate = slow ? 0.5 : 1
            }}
            aria-label={movie.altText}
            controls
            preload="metadata"
            loop
            muted
            playsInline
            poster={movie.poster}
            src={movie.url}
            onError={() => {
              fail(true)
              show("Движение")
            }}
          />
          <button className="chip" aria-pressed={slow} onClick={() => speed(!slow)}>
            Замедлить × 0,5
          </button>
          <small>Пример движения IRONIX. Проверьте технику с тренером.</small>
        </>
      ) : (
        <Illustration id={id} />
      )}
      {failed && <small>Видео недоступно. Показана иллюстрация.</small>}
    </div>
  )
}
export function MentorBody({ id, settings, m, station, alternatives }: Context) {
  const [messages, set] = useState<Message[]>([])
  const [input, edit] = useState("")
  const [pending, offer] = useState("")
  const ai = useAssistant(!!pending)
  const blocked = !!(settings?.blocked?.includes(id) || m?.pain)
  const g = guides[id]
  const questions: [string, Topic[]][] = [
    ["Как выполнять?", ["start", "move"]],
    ["Частые ошибки", ["errors"]],
    ["Какие мышцы?", ["muscles"]],
  ]
  if (g.setup) questions.push(["Как настроить?", ["setup", "specific"]])
  if (m) questions.unshift(["Почему этот вес и повторы?", ["plan"]])
  const latest = messages.at(-1)
  function add(question: string, reply: string, classified = false) {
    set((prev) => [...prev.slice(-9), { question, reply, classified }])
    offer("")
    ai.warn("")
  }
  function ask() {
    const q = input.trim()
    if (!q) return
    ai.cancel()
    const reply = localReply(id, q, m, blocked, alternatives)
    edit("")
    add(
      q,
      reply ??
        "В локальной справке нет точного ответа. Выберите один из вопросов выше или уточните у тренера.",
    )
    if (!reply && !ai.disabled && questionSchema.safeParse({ id, question: q }).success) offer(q)
  }
  return (
    <div className="guideBox stack">
      <Demonstration id={id} />
      {station && <small>Станция · {station}</small>}
      {blocked ? (
        <p role="alert">{answer(id, ["pain"], m, true)}</p>
      ) : (
        <>
          <div>
            <small>Наставник IRONIX · локальная справка</small>
            {!latest && <p>{g.move}</p>}
          </div>
          <div className="guideLinks">
            {questions.map(([title, topics]) => (
              <button
                className="chip"
                key={title}
                onClick={() => {
                  ai.cancel()
                  add(title, answer(id, topics, m, blocked))
                }}
              >
                {title}
              </button>
            ))}
          </div>
          <form
            className="askLine"
            onSubmit={(event) => {
              event.preventDefault()
              ask()
            }}
          >
            <input
              placeholder="Вопрос об упражнении"
              aria-label="Свой вопрос"
              maxLength={350}
              value={input}
              onChange={(event) => {
                ai.cancel()
                offer("")
                edit(event.target.value)
              }}
            />
            <button className="circle" disabled={!input.trim()} aria-label="Задать вопрос">
              <ArrowUp />
            </button>
          </form>
          {latest && (
            <div className="guideAnswer" role="status">
              {latest.classified && <small>Модель выбрала раздел локальной справки</small>}
              <b>{latest.question}</b>
              <p>{latest.reply}</p>
            </div>
          )}
          {pending && !ai.disabled && (
            <>
              <small>
                На сервер уйдут только этот вопрос и код упражнения. Модель выбирает тему справки. Не
                указывайте личные данные.
              </small>
              <button
                className="secondary"
                disabled={ai.busy}
                onClick={async () => {
                  const result = await ai.send(
                    "mentor",
                    JSON.stringify({ id, question: pending }),
                    adviceSchema,
                  )
                  if (result) add(pending, answer(id, result.topics, m, blocked), true)
                }}
              >
                {ai.busy ? "Определяем тему…" : "Отправить вопрос модели"}
              </button>
            </>
          )}
          {ai.error && <small role="alert">{ai.error}</small>}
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
  )
}
