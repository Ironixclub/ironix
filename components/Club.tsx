import { useCallback, useEffect, useState } from "react"
import { Ban, Check, Copy, Flame, LockKeyhole, Plus, Trash2, Users } from "lucide-react"
import { cloud } from "@/lib/storage"
import { add, hasConfiguredPlan, iso, type Data } from "@/lib/model"
import { isPaused, scheduled, streak } from "@/lib/program"
import type { ClubState } from "@/lib/club"

function buildCompliantDays(data: Data, today: string): string[] {
  const s = data.settings
  if (!s || !hasConfiguredPlan(data)) return []
  const plannedDone = new Set(data.history.map((w) => w.planned).filter(Boolean) as string[])
  const from = add(today, -60) > s.profile.start ? add(today, -60) : s.profile.start
  const scheduledSet = new Set(scheduled(s.profile, from, today))
  const days: string[] = []
  for (let d = from; d <= today; d = add(d, 1)) {
    if (plannedDone.has(d) || isPaused(s, d) || !scheduledSet.has(d)) days.push(d)
  }
  return days
}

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
        setMessage("Не удалось загрузить Клуб. Убедитесь, что применены миграции 002 и 004.")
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
          setMessage("Не удалось загрузить Клуб. Убедитесь, что применены миграции 002 и 004.")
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

  if (!cloud) {
    return (
      <section className="panel content stack narrow">
        <h1>Клуб</h1>
        <p>Для закрытых приглашений и совместного огонька нужен облачный аккаунт.</p>
      </section>
    )
  }

  const today = iso()
  const displayName = data?.settings?.profile.name ?? ""
  const myStreak = data ? streak(data, today) : 0
  const compliantDays = data ? buildCompliantDays(data, today) : []

  if (state && !state.members.length && !state.invites.length && !inviting)
    return (
      <section className="friendsEmpty">
        <Users size={58} />
        <h2>Тренируйтесь вместе</h2>
        <p>Создайте закрытое приглашение или введите код друга.</p>
        <button className="primary" onClick={() => invite(true)}>
          Пригласить друга
        </button>
      </section>
    )
  return (
    <div className="stack narrow">
      <div>
        <small className="row" style={{ gap: 6, marginTop: 4 }}>
          <LockKeyhole size={14} />
          Дневник, веса, упражнения и замеры никогда не видны другим участникам.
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
            <div className="between">
              <div>
                <h2>Видимость в Клубе</h2>
                <small>
                  Добровольно показывать друзьям только ваше имя и серию по личному расписанию.
                </small>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="Показывать друзьям имя и серию"
                aria-checked={state.visible}
                disabled={busy}
                className="formatSwitch"
                style={{ width: "auto", gap: 10 }}
                onClick={() =>
                  act(
                    {
                      action: "set_visibility",
                      visible: !state.visible,
                      displayName,
                      streak: myStreak,
                      compliantDays,
                    },
                    !state.visible ? "Имя и серия видны друзьям." : "Профиль скрыт от друзей.",
                  )
                }
              >
                <span />
              </button>
            </div>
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
                void act({ action: "redeem_invite", code: code.trim() }, "Запрос отправлен.")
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
                <div key={m.id} className="noticeBox">
                  <div className="between wrap">
                    <div>
                      <b>{m.displayName}</b>
                      <small>
                        {m.direction === "accepted"
                          ? m.visible
                            ? `Серия: ${m.streak}`
                            : "Участник скрыл серию"
                          : m.direction === "incoming"
                            ? "Входящее приглашение"
                            : "Ожидает подтверждения"}
                      </small>
                    </div>
                    {m.direction === "accepted" && m.visible && (
                      <span className="badge solid">
                        <Flame size={13} />
                        {m.sharedFlame}
                      </span>
                    )}
                  </div>
                  <div className="row wrap">
                    {m.direction === "incoming" && (
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          act({ action: "accept", partnerId: m.id }, "Приглашение принято.")
                        }
                      >
                        Принять
                      </button>
                    )}
                    <button
                      className="outline"
                      disabled={busy}
                      onClick={() => act({ action: "remove", partnerId: m.id }, "Связь удалена.")}
                    >
                      <Trash2 size={14} />
                      Удалить
                    </button>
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
        </>
      )}
    </div>
  )
}
