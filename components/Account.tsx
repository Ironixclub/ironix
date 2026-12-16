import { useState } from "react"
import { ArrowLeft, LogIn, LogOut, Pause, Play, Settings2, UserRound } from "lucide-react"
import { exercise, goals, levels } from "@/lib/catalog"
import { streak } from "@/lib/program"
import { iso, weekDays, type Data } from "@/lib/model"
import { cloud } from "@/lib/storage"
import type { Screen } from "./Home"

export function Auth({ back }: { back: () => void }) {
  const [signup, toggle] = useState(false),
    [busy, set] = useState(false),
    [message, show] = useState("")
  return (
    <section className="panel content stack narrow access">
      <button className="link self-start" onClick={back}>
        <ArrowLeft />В гостевой режим
      </button>
      <div className="accessPhoto" />
      <h1>{signup ? "Регистрация" : "Вход"}</h1>
      {cloud ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!cloud) return
            const f = new FormData(e.currentTarget),
              email = String(f.get("email")).trim(),
              password = String(f.get("password"))
            set(true)
            show("")
            try {
              const result = signup
                ? await cloud.auth.signUp({
                    email,
                    password,
                    options: { emailRedirectTo: location.origin + "/account" },
                  })
                : await cloud.auth.signInWithPassword({ email, password })
              if (result.error)
                show(
                  result.error.code === "invalid_credentials"
                    ? "Проверьте адрес и пароль."
                    : result.error.code === "email_not_confirmed"
                      ? "Подтвердите адрес по ссылке в письме."
                      : "Не удалось выполнить запрос. " + result.error.message,
                )
              else if (!result.data.session) show("Проверьте почту для подтверждения адреса.")
            } catch {
              show("Нет связи. Попробуйте ещё раз.")
            } finally {
              set(false)
            }
          }}
        >
          <div className="switcher">
            {["Вход", "Регистрация"].map((name, i) => (
              <button
                type="button"
                key={name}
                disabled={busy}
                aria-pressed={signup === !!i}
                onClick={() => {
                  show("")
                  toggle(!!i)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <label>
            Электронная почта
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Пароль
            <input
              type="password"
              name="password"
              minLength={8}
              autoComplete={signup ? "new-password" : "current-password"}
              placeholder="Не менее 8 символов"
              required
            />
          </label>
          {message && <p role="status">{message}</p>}
          <button className="primary" disabled={busy}>
            {signup ? "Создать аккаунт" : "Войти"}
          </button>

          <small>Гостевые данные останутся отдельно на этом устройстве.</small>
        </form>
      ) : (
        <p>
          Вход и регистрация пока недоступны. Продолжайте тренироваться в гостевом режиме. Записи
          останутся в этом браузере.
        </p>
      )}
    </section>
  )
}
export function ProfilePage({
  data,
  email,
  go,
  pause,
  logout,
  status,
  unblock,
}: {
  unblock: (id: string) => void
  data: Data
  email: string
  go: (s: Screen) => void
  pause: () => void
  logout: () => void
  status: string
}) {
  const s = data.settings,
    p = s?.profile,
    paused = s?.pauses.some((a) => !a.to)
  return (
    <div className="profileGrid">
      <h1>Профиль</h1>
      <section className="panel content stack identity">
        <div className="row">
          <span className="avatar">{p?.name ? p.name[0].toUpperCase() : <UserRound />}</span>
          <div>
            <h2>{p?.name || "Атлет"}</h2>
            <small>{email || "Локальный гостевой режим"}</small>
          </div>
        </div>
        <div className="numbers">
          <div>
            <strong>{data.history.length}</strong>
            <small>Тренировок</small>
          </div>
          <div>
            <strong>{streak(data, iso())}</strong>
            <small>Серия по плану</small>
          </div>
        </div>
        {email ? (
          <p>{status}</p>
        ) : (
          <p>Данные хранятся только в этом браузере. При очистке данных сайта они будут удалены.</p>
        )}
        {p?.elbow && <small>Локоть отмечен в профиле. Отметка не меняет план и нагрузку.</small>}
        <button className="primary" onClick={() => go("setup")}>
          <Settings2 />
          {p?.name ? "Изменить профиль и план" : "Настроить профиль"}
        </button>
        {email ? (
          <button className="secondary" onClick={logout}>
            <LogOut />
            Выйти
          </button>
        ) : (
          <button className="secondary" onClick={() => go("auth")}>
            <LogIn />
            Вход и регистрация
          </button>
        )}
      </section>
      {!!s?.blocked?.length && (
        <section className="panel content stack">
          <h2>Исключено из-за боли</h2>
          <p>Возвращайте упражнение только после консультации со специалистом.</p>
          {s.blocked.map((id) => (
            <div key={id} className="stack">
              <b>{exercise(id).name}</b>
              <button className="secondary" onClick={() => unblock(id)}>
                Снять ограничение
              </button>
            </div>
          ))}
        </section>
      )}
      {p && (
        <section className="panel content stack">
          <h2>{p.name ? "Моя программа" : "Стартовая программа"}</h2>
          <p>
            {goals[p.goal]} · {levels[p.level]} уровень
          </p>
          <p>
            {weekDays.filter((_, i) => p.days.includes(i)).join(", ")} · {p.minutes} мин
          </p>
          <button className="link self-start" onClick={() => go("plan")}>
            Расписание на 4 недели →
          </button>
          <button className="secondary" onClick={pause}>
            {paused ? (
              <>
                <Play />
                Возобновить план
              </>
            ) : (
              <>
                <Pause />
                Поставить план на паузу
              </>
            )}
          </button>
          <small>
            При болезни или травме возьмите паузу. Дни отдыха и паузы не прерывают серию. В зачёт идут
            выполненные по плану тренировки.
          </small>
        </section>
      )}
    </div>
  )
}
