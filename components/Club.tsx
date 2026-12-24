import { useCallback, useEffect, useState } from "react"
import { Ban, Check, Copy, Flame, LockKeyhole, Plus, ShieldCheck, Trash2, Users } from "lucide-react"
import { cloud } from "@/lib/storage"
import { localTimezone, type Data } from "@/lib/model"
import type { ClubState, ClubVisibility } from "@/lib/club"

export function Club({ data }: { data?: Data }) {
  const [inviting, invite] = useState(false)
  const [state, setState] = useState<ClubState | null>(null)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState("")
  const [message, setMessage] = useState("")
  const [copied, setCopied] = useState("")

  const authHeader = useCallback(async () => {
    if (!cloud) return null
    const {
      data: { session },
    } = await cloud.auth.getSession()
    return session ? "Bearer " + session.access_token : null
  }, [])

  const refresh = useCallback(async () => {
    const header = await authHeader()
    if (!header) return
    setBusy(true)
    try {
      const res = await fetch("/api/club", { headers: { Authorization: header } })
      if (!res.ok) {
        setMessage("Не удалось загрузить Клуб. Проверьте подключение и повторите.")
        return
      }
      setState(await res.json())
    } catch {
      setMessage("Нет связи с сервером.")
    } finally {
      setBusy(false)
    }
  }, [authHeader])

  useEffect(() => {
    let active = true
    ;(async () => {
      const header = await authHeader()
      if (!header || !active) return
      try {
        const res = await fetch("/api/club", { headers: { Authorization: header } })
        if (!active) return
        if (!res.ok) {
          setMessage("Не удалось загрузить Клуб. Проверьте подключение и повторите.")
          return
        }
        setState(await res.json())
      } catch {
        if (active) setMessage("Нет связи с сервером.")
      }
    })()
    return () => {
      active = false
    }
  }, [authHeader])

  async function act(payload: Record<string, unknown>, okMsg?: string) {
    const header = await authHeader()
    if (!header) return
    setBusy(true)
    setMessage("")
    try {
      const res = await fetch("/api/club", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: header },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setMessage("Операция не выполнена: " + (err.error || res.status))
        return
      }
      if (okMsg) setMessage(okMsg)
      await refresh()
    } catch {
      setMessage("Нет связи с сервером.")
    } finally {
      setBusy(false)
    }
  }

  function toggleVisibility(key: keyof ClubVisibility) {
    if (!state) return
    const next: ClubVisibility = {
      showName: state.showName,
      showStreak: state.showStreak,
      showFlame: state.showFlame,
      showAttendance: state.showAttendance,
      [key]: !state[key],
    }
    const tz = data?.settings?.profile.timezone ?? localTimezone()
    const anyOn = next.showName || next.showStreak || next.showFlame || next.showAttendance
    void act(
      {
        action: "set_visibility",
        ...next,
        timezone: tz,
      },
      anyOn ? "Настройки видимости обновлены." : "Профиль полностью скрыт от друзей.",
    )
  }

  if (!cloud) {
    return (
      <section className="panel content stack narrow">
        <h1>Клуб</h1>
        <p>Для закрытых приглашений и совместного огонька нужен облачный аккаунт.</p>
      </section>
    )
  }

  if (state && !state.members.length && !state.invites.length && !state.blocked.length && !inviting) {
    return (
      <section className="friendsEmpty">
        <Users size={58} />
        <h2>Тренируйтесь вместе</h2>
        <p>
          По умолчанию ваш профиль полностью приватен. Создайте закрытое приглашение или введите код
          друга.
        </p>
        <button className="primary" onClick={() => invite(true)}>
          Пригласить друга
        </button>
      </section>
    )
  }

  const visibilityItems: { key: keyof ClubVisibility; title: string; note: string }[] = [
    { key: "showName", title: "Показывать имя", note: "Отображать имя из профиля вместо «скрыто»." },
    { key: "showStreak", title: "Показывать серию", note: "Число выполненных плановых занятий подряд." },
    {
      key: "showFlame",
      title: "Совместный «огонёк»",
      note: "Считать общие дни соблюдения расписания (нужно согласие обоих).",
    },
    {
      key: "showAttendance",
      title: "Дней тренировок за 30 дней",
      note: "Только количество дней без названий упражнений и весов.",
    },
  ]

  return (
    <div className="stack narrow">
      <div>
        <small className="row" style={{ gap: 6, marginTop: 4 }}>
          <LockKeyhole size={14} />
          Вес, рост, возраст, ограничения, упражнения и результаты никогда не передаются друзьям.
        </small>
      </div>

      {message && (
        <div className="noticeBox" role="status">
          {message}
        </div>
      )}

      {state && (
        <>
          <section className="panel content stack">
            <div className="row" style={{ gap: 8 }}>
              <ShieldCheck size={18} />
              <div>
                <h2>Видимость для друзей</h2>
                <small>По умолчанию всё выключено — включайте только то, чем хотите делиться.</small>
              </div>
            </div>
            {visibilityItems.map((item) => (
              <div className="between" key={item.key} style={{ gap: 12 }}>
                <div className="grow">
                  <b>{item.title}</b>
                  <small style={{ display: "block" }}>{item.note}</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label={item.title}
                  aria-checked={state[item.key]}
                  disabled={busy}
                  className="formatSwitch"
                  style={{ width: "auto", gap: 10, flexShrink: 0 }}
                  onClick={() => toggleVisibility(item.key)}
                >
                  <span />
                </button>
              </div>
            ))}
          </section>

          <section className="panel content stack">
            <div className="between">
              <h2>Приглашения</h2>
              <button
                className="outline"
                disabled={busy}
                onClick={() => act({ action: "create_invite" }, "Создан новый код приглашения.")}
              >
                <Plus size={15} />
                Создать код
              </button>
            </div>
            {state.invites
              .filter((i) => !i.usedBy)
              .map((inv) => (
                <div key={inv.code} className="clubInviteCode">
                  <span>{inv.code}</span>
                  <button
                    className="link"
                    aria-label={"Скопировать код " + inv.code}
                    onClick={() => {
                      navigator.clipboard?.writeText(inv.code).catch(() => {})
                      setCopied(inv.code)
                    }}
                  >
                    {copied === inv.code ? <Check size={15} /> : <Copy size={15} />}
                    {copied === inv.code ? "Скопировано" : "Копировать"}
                  </button>
                </div>
              ))}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                if (!code.trim()) return
                void act({ action: "redeem_invite", code: code.trim() }, "Запрос в друзья отправлен.")
                setCode("")
              }}
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Ввести код приглашения"
                aria-label="Код приглашения"
                maxLength={24}
              />
              <button className="primary" disabled={busy || code.trim().length < 8}>
                Присоединиться
              </button>
            </form>
          </section>

          <section className="panel content stack">
            <div className="row" style={{ gap: 8 }}>
              <Users size={18} />
              <h2>Участники</h2>
            </div>
            {state.members.length === 0 ? (
              <small>Пока нет друзей. Создайте закрытый код приглашения или введите полученный.</small>
            ) : (
              state.members.map((m) => (
                <div key={m.id} className="noticeBox stack" style={{ gap: 8 }}>
                  <div className="between wrap">
                    <div>
                      <b>{m.displayName}</b>
                      <small style={{ display: "block" }}>
                        {m.direction === "accepted"
                          ? [
                              m.showStreak ? `Серия: ${m.streak}` : "",
                              m.showAttendance ? `За 30 д.: ${m.workouts30d} дн.` : "",
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Данные скрыты участником"
                          : m.direction === "incoming"
                            ? "Входящий запрос в друзья"
                            : "Ожидает подтверждения"}
                      </small>
                    </div>
                    {m.direction === "accepted" && m.showFlame && state.showFlame && (
                      <span className="badge solid" aria-label={"Совместный огонёк " + m.sharedFlame}>
                        <Flame size={13} />
                        {m.sharedFlame}
                      </span>
                    )}
                  </div>
                  <div className="row wrap">
                    {m.direction === "incoming" && (
                      <>
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            act({ action: "accept", partnerId: m.id }, "Запрос принят.")
                          }
                        >
                          Принять
                        </button>
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() =>
                            act({ action: "decline", partnerId: m.id }, "Запрос отклонён.")
                          }
                        >
                          Отклонить
                        </button>
                      </>
                    )}
                    {m.direction !== "incoming" && (
                      <button
                        className="outline"
                        disabled={busy}
                        onClick={() =>
                          act(
                            { action: "remove", partnerId: m.id },
                            m.direction === "outgoing" ? "Запрос отменён." : "Друг удалён.",
                          )
                        }
                      >
                        <Trash2 size={14} />
                        {m.direction === "outgoing" ? "Отменить запрос" : "Удалить"}
                      </button>
                    )}
                    <button
                      className="link danger"
                      disabled={busy}
                      onClick={() =>
                        act({ action: "block", partnerId: m.id }, "Пользователь заблокирован.")
                      }
                    >
                      <Ban size={14} />
                      Заблокировать
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          {state.blocked.length > 0 && (
            <section className="panel content stack">
              <h2>Заблокированные</h2>
              {state.blocked.map((blockedId) => (
                <div key={blockedId} className="between wrap">
                  <small>{blockedId.slice(0, 8)}…</small>
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() =>
                      act({ action: "unblock", partnerId: blockedId }, "Блокировка снята.")
                    }
                  >
                    Разблокировать
                  </button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}
