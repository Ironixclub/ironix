import { useState } from "react"
import {
  ArrowLeft,
  ChartNoAxesCombined,
  ChevronRight,
  Check,
  Download,
  Dumbbell,
  House,
  LogIn,
  LogOut,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Settings2,
  Target,
  Trash2,
  UserRound,
} from "lucide-react"
import { exercise, goals, levels } from "@/lib/catalog"
import { streak } from "@/lib/program"
import {
  profileSchema,
  hasConfiguredPlan,
  iso,
  weekDays,
  type Data,
  type Profile,
  type Station,
} from "@/lib/model"
import { energyEstimate } from "@/lib/energy"
import { loadModeLabels } from "@/lib/training"
import { cloud } from "@/lib/storage"
import { validatePassword, validateUsername } from "@/lib/username"
import { Modal } from "./Shared"
import type { Screen } from "./Home"

export function Tour({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState(0)
  const slides = [
    {
      icon: House,
      kicker: "1 из 4 · Главная",
      title: "Всё важное на одном экране",
      text: "Здесь — ваш фокус дня, компактный свайпаемый виджет статистики и быстрый доступ к гайдам упражнений.",
    },
    {
      icon: Dumbbell,
      kicker: "2 из 4 · Тренировка",
      title: "Удобный режим прямо в зале",
      text: "Настраивайте длительность и порядок упражнений перед стартом, записывайте реальные веса и повторы, следите за таймерами.",
    },
    {
      icon: ChartNoAxesCombined,
      kicker: "3 из 4 · Прогресс",
      title: "История, календарь и рекорды",
      text: "Календарь посещений, динамика весов, история занятий и замеры тела откроются сразу после калибровки.",
    },
    {
      icon: Target,
      kicker: "4 из 4 · Первый шаг",
      title: "Калибровка рабочих весов",
      text: "Начните с короткой тренировки Full Body (~8 базовых движений по 2 подхода), чтобы точно подобрать веса для программы на месяц.",
    },
  ]
  const current = slides[step]
  const Icon = current.icon
  return (
    <div className="welcomeEntry tourOverlay" role="dialog" aria-modal="true" aria-label="Знакомство с IRONIX">
      <section className="welcomeCard tourCard">
        <div className="between">
          <img className="logo" src="/brand/ironix-logo.svg" alt="IRONIX" />
          <button type="button" className="link" onClick={onFinish}>
            Пропустить
          </button>
        </div>
        <div className="tourIcon">
          <Icon size={34} />
        </div>
        <div className="stack enter" key={step} style={{ gap: 8 }}>
          <span className="kicker">{current.kicker}</span>
          <h1>{current.title}</h1>
          <p>{current.text}</p>
        </div>
        <div className="tourDots" aria-hidden="true">
          {slides.map((_, i) => (
            <span key={i} className={i === step ? "on" : ""} />
          ))}
        </div>
        <div className="row" style={{ gap: 10 }}>
          {step > 0 && (
            <button type="button" className="secondary" onClick={() => setStep(step - 1)}>
              Назад
            </button>
          )}
          <button
            type="button"
            className="primary grow"
            onClick={() => (step < slides.length - 1 ? setStep(step + 1) : onFinish())}
          >
            {step < slides.length - 1 ? "Далее" : "Перейти к калибровке"}
          </button>
        </div>
      </section>
    </div>
  )
}

export function Auth({
  back,
  onLocalAuth,
  initialMode = "signup",
  initialNotice = "",
  backLabel = "Назад",
}: {
  back?: () => void
  onLocalAuth?: (username: string) => void
  initialMode?: "signin" | "signup"
  initialNotice?: string
  backLabel?: string
}) {
  const [signup, toggle] = useState(initialMode === "signup"),
    [busy, set] = useState(false),
    [message, show] = useState(initialNotice),
    [usernameError, setUsernameError] = useState(""),
    [passwordError, setPasswordError] = useState(""),
    [confirmError, setConfirmError] = useState("")

  return (
    <div className="welcomeEntry">
      <section className="welcomeCard access">
        {back && (
          <button className="link self-start" onClick={back}>
            <ArrowLeft />
            {backLabel}
          </button>
        )}
        <div className="stack" style={{ gap: 6 }}>
          <img className="logo" src="/brand/ironix-logo.svg" alt="IRONIX" />
          <h1>{signup ? "Создать аккаунт" : "Вход"}</h1>
          <p>Персональная программа тренировок, калибровка весов и контроль прогресса.</p>
        </div>
        <form
          noValidate
          aria-busy={busy}
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const f = new FormData(e.currentTarget),
              rawUsername = String(f.get("username") ?? "").trim(),
              password = String(f.get("password") ?? ""),
              confirmPassword = String(f.get("confirmPassword") ?? "")
            setUsernameError("")
            setPasswordError("")
            setConfirmError("")
            show("")

            let bad = false
            if (signup) {
              const uCheck = validateUsername(rawUsername)
              if (!uCheck.ok) {
                setUsernameError(uCheck.message)
                bad = true
              }
              const pCheck = validatePassword(password)
              if (!pCheck.ok) {
                setPasswordError(pCheck.message)
                bad = true
              } else if (password !== confirmPassword) {
                setConfirmError("Пароли не совпадают.")
                bad = true
              }
            } else {
              if (!rawUsername) {
                setUsernameError("Введите username.")
                bad = true
              }
              if (!password) {
                setPasswordError("Введите пароль.")
                bad = true
              }
            }
            if (bad) return

            if (!cloud) {
              onLocalAuth?.(rawUsername)
              return
            }

            set(true)
            try {
              const endpoint = signup ? "/api/auth/register" : "/api/auth/login"
              const payload = signup
                ? { username: rawUsername, password, confirmPassword }
                : { identifier: rawUsername, password }
              const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              })
              const body = (await res.json().catch(() => ({}))) as {
                ok?: boolean
                error?: string
                message?: string
                session?: { access_token: string; refresh_token: string }
              }
              if (!res.ok || !body.ok || !body.session) {
                if (body.error === "username_taken" || res.status === 409) {
                  setUsernameError(body.message || "Этот username уже занят. Выберите другой.")
                } else {
                  show(
                    body.message ||
                      "Не удалось выполнить запрос. Проверьте данные или попробуйте позже.",
                  )
                }
                return
              }

              const { error: sessErr } = await cloud.auth.setSession({
                access_token: body.session.access_token,
                refresh_token: body.session.refresh_token,
              })
              if (sessErr) {
                show("Сессия получена, но не удалось войти в браузере. Попробуйте ещё раз.")
              }
            } catch {
              show("Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.")
            } finally {
              set(false)
            }
          }}
        >
          <div className="switcher">
            {["Регистрация", "Вход"].map((name, i) => (
              <button
                type="button"
                key={name}
                disabled={busy}
                aria-pressed={signup === (i === 0)}
                onClick={() => {
                  show("")
                  setUsernameError("")
                  setPasswordError("")
                  setConfirmError("")
                  toggle(i === 0)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <label>
              Username
              <input
                name="username"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                placeholder={signup ? "например, alex_fit" : "Ваш username"}
                aria-invalid={!!usernameError}
              />
            </label>
            {signup && !usernameError && (
              <small>3–24 символа: латиница, цифры и . _ −. Регистр не важен.</small>
            )}
            {usernameError && (
              <span className="fieldError" role="alert">
                {usernameError}
              </span>
            )}
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <label>
              Пароль
              <input
                type="password"
                name="password"
                autoComplete={signup ? "new-password" : "current-password"}
                placeholder={signup ? "Не менее 8 символов" : "Ваш пароль"}
                aria-invalid={!!passwordError}
              />
            </label>
            {passwordError && (
              <span className="fieldError" role="alert">
                {passwordError}
              </span>
            )}
          </div>
          {signup && (
            <div className="stack" style={{ gap: 4 }}>
              <label>
                Подтвердите пароль
                <input
                  type="password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Повторите пароль"
                  aria-invalid={!!confirmError}
                />
              </label>
              {confirmError && (
                <span className="fieldError" role="alert">
                  {confirmError}
                </span>
              )}
            </div>
          )}
          {message && (
            <div className="alertBox" role="alert">
              <span>{message}</span>
            </div>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? (signup ? "Создаём аккаунт…" : "Входим…") : signup ? "Создать аккаунт" : "Войти"}
          </button>
          <small>
            {signup
              ? "Без подтверждённого email восстановление забытого пароля недоступно — запомните пароль. Вы сможете добавить email для восстановления позже в профиле."
              : "Восстановление забытого пароля доступно только для аккаунтов с подтверждённым email."}
          </small>
          {!cloud && (
            <small className="text-center">
              Локальный режим · данные профиля сохраняются в этом браузере.
            </small>
          )}
        </form>
      </section>
    </div>
  )
}

export function Energy({ profile }: { profile: Profile }) {
  const [sex, selectSex] = useState<string>(profile.sex ?? ""),
    [category, selectCategory] = useState(""),
    [confirmed, confirm] = useState(false)
  const value = energyEstimate(profile, sex, category, confirmed)
  return (
    <details className="energy">
      <summary>Суточная потребность в энергии</summary>
      <div className="stack">
        <p>
          Ориентир для поддержания веса с 19 лет. При беременности и грудном вскармливании нужны другие
          формулы.
        </p>
        <small>
          Возраст — {profile.age} · Рост — {profile.height} см · Вес — {profile.weight} кг
        </small>
        <label>
          Пол для формулы
          <select
            value={sex}
            onChange={(e) => {
              selectSex(e.target.value)
              confirm(false)
            }}
          >
            <option value="">Выберите</option>
            <option value="female">Женский</option>
            <option value="male">Мужской</option>
          </select>
        </label>
        <label>
          Повседневная активность
          <select
            value={category}
            onChange={(e) => {
              selectCategory(e.target.value)
              confirm(false)
            }}
          >
            <option value="">Не знаю</option>
            <option value="0">Обычные бытовые дела</option>
            <option value="1">Небольшая</option>
            <option value="2">Высокая</option>
            <option value="3">Очень высокая</option>
          </select>
        </label>
        <small>
          Учитывайте весь день, включая работу и дорогу. Если сомневаетесь, сверьте примеры в{" "}
          <a
            target="_blank"
            rel="noreferrer"
            href="https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html"
          >
            таблице Health Canada
          </a>
          .
        </small>
        <label className="row">
          <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
          <span>Данные актуальны, ограничения формулы ко мне не относятся</span>
        </label>
        <div role="status">
          {value !== undefined ? (
            <b>Примерно {value.toLocaleString("ru-RU")} ккал в сутки</b>
          ) : (
            <small>Для оценки выберите оба параметра и подтвердите данные.</small>
          )}
        </div>
        <small>
          Оценка EER округлена до 50 ккал. Дефицит не назначается. Ответы в этом блоке не записываются.
        </small>
      </div>
    </details>
  )
}

export function ProfilePage({
  friends,
  changeProfile,
  units,
  changeUnits,
  data,
  email,
  username,
  isAuthenticated = false,
  hasVerifiedEmail = false,
  recoveryEmail,
  pendingEmail,
  onAddRecoveryEmail,
  go,
  pause,
  logout,
  status,
  syncState,
  lastSyncedAt,
  activePlanVersion,
  timezone,
  retrySync,
  unblock,
  saveStations,
  clearLocal,
  onExport,
  onDeleteAccount,
  inOverlay = false,
  onReturnToSetup,
}: {
  data: Data
  email: string
  username?: string | null
  isAuthenticated?: boolean
  hasVerifiedEmail?: boolean
  recoveryEmail?: string | null
  pendingEmail?: string | null
  onAddRecoveryEmail?: (email: string) => Promise<string | null>
  go: (s: Screen) => void
  pause: () => void
  logout: () => void
  status: string
  syncState: "local" | "syncing" | "synced" | "pending" | "error"
  lastSyncedAt?: string
  activePlanVersion?: number
  timezone?: string
  retrySync: () => void
  unblock: (id: string) => void
  saveStations: (stations: Station[]) => void
  clearLocal: () => void
  onExport?: () => Promise<void>
  onDeleteAccount?: () => Promise<string | null>
  friends: boolean
  units: "kg" | "t"
  changeUnits: (v: "kg" | "t") => void
  changeProfile: (p: Profile) => void
  inOverlay?: boolean
  onReturnToSetup?: () => void
}) {
  const configured = hasConfiguredPlan(data)
  const s = data.settings,
    p = s?.profile,
    paused = !!s?.pauses.some((a) => !a.to)
  const fat = data.measurements.find((x) => x.bodyFat !== undefined)
  const stations = s?.stations ?? []
  const [section, open] = useState("")
  const [field, input] = useState("")
  const [issue, warn] = useState("")
  const [confirmClear, setConfirmClear] = useState(false)
  const [recoveryInput, setRecoveryInput] = useState("")
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryMsg, setRecoveryMsg] = useState("")
  const signedIn = isAuthenticated || Boolean(email)
  const accountLabel = username ? "@" + username : email || "Локальное хранение на устройстве"
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteText, setDeleteText] = useState("")
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState("")
  const [exportBusy, setExportBusy] = useState(false)
  const [editingStation, setEditingStation] = useState<Station | null>(null)
  const [stationName, setStationName] = useState("")

  return (
    <div className={inOverlay ? "stack" : "profileGrid"}>
      <img className="profileLogo" src="/brand/ironix-logo.svg" alt="IRONIX" />
      <div className="profileLinks">
        {configured &&
          p &&
          (["name", "goal", "age", "height", "weight"] as const).map((key) => {
            const name = {
              name: "Имя",
              goal: "Цель",
              age: "Возраст",
              height: "Рост",
              weight: "Масса тела",
            }[key]
            return (
              <button
                key={key}
                aria-label={name}
                onClick={() => {
                  input(String(p[key]))
                  open(key)
                  warn("")
                }}
              >
                {name}
                <span>
                  {key === "goal" ? goals[p.goal] : p[key]}
                  {key === "weight" ? " кг" : key === "height" ? " см" : ""}
                </span>
                <ChevronRight />
              </button>
            )
          })}
        {fat && (
          <button onClick={() => go("progress")}>
            Процент жира<span>{fat.bodyFat?.toLocaleString("ru-RU")} %</span>
            <ChevronRight />
          </button>
        )}
        <button onClick={() => open("units")}>
          Единицы измерения<span>{units === "kg" ? "кг, см" : "кг, см · объём в т"}</span>
          <ChevronRight />
        </button>
        {friends && (
          <button onClick={() => go("club")}>
            Друзья
            <ChevronRight />
          </button>
        )}
        <button onClick={() => open("privacy")}>
          Конфиденциальность
          <ChevronRight />
        </button>
      </div>
      {section === "units" ? (
        <Modal title="Единицы измерения" close={() => open("")}>
          <p>Вес в килограммах, замеры в сантиметрах. Объём в сводке</p>
          {(["kg", "t"] as const).map((v) => (
            <button
              className="option"
              aria-pressed={units === v}
              key={v}
              onClick={() => {
                changeUnits(v)
                open("")
              }}
            >
              {v === "kg" ? "Килограммы" : "Тонны"}
              {v === units && <Check />}
            </button>
          ))}
        </Modal>
      ) : section === "privacy" ? (
        <Modal title="Конфиденциальность" close={() => open("")}>
          <p>
            Вес, замеры и журнал доступны только вам. На общем устройстве очистите локальные данные
            перед передачей браузера.
          </p>
          {friends ? (
            <button className="secondary" onClick={() => go("club")}>
              Видимость имени и серии
            </button>
          ) : (
            <small>Доступ для друзей не подключён.</small>
          )}
        </Modal>
      ) : (
        section &&
        p && (
          <Modal
            title={
              (
                {
                  name: "Имя",
                  goal: "Цель",
                  age: "Возраст",
                  height: "Рост, см",
                  weight: "Масса тела, кг",
                } as Record<string, string>
              )[section]
            }
            close={() => open("")}
          >
            {section === "goal" ? (
              goals.map((g, i) => (
                <button
                  key={g}
                  className="option"
                  aria-pressed={Number(field) === i}
                  onClick={() => input(String(i))}
                >
                  {g}
                  {Number(field) === i && <Check />}
                </button>
              ))
            ) : (
              <input
                aria-label="Новое значение"
                value={field}
                maxLength={35}
                inputMode={section === "name" ? "text" : "decimal"}
                onChange={(e) => input(e.target.value)}
              />
            )}
            {issue && <small role="alert">{issue}</small>}
            <button
              className="primary"
              onClick={() => {
                const result = profileSchema.safeParse({
                  ...p,
                  [section]: section === "name" ? field.trim() : Number(field.replace(",", ".")),
                })
                if (!result.success) return warn("Проверьте значение.")
                changeProfile(result.data)
                open("")
              }}
            >
              Сохранить
            </button>
          </Modal>
        )
      )}
      <section className="panel content stack identity">
        <div className="row">
          <span className="avatar">
            {configured && p?.name ? p.name[0].toUpperCase() : <UserRound />}
          </span>
          <div className="grow">
            <h2>{configured && p?.name ? p.name : signedIn ? (username ? "@" + username : "Аккаунт") : "Гостевой режим"}</h2>
            <small>{accountLabel}</small>
          </div>
        </div>
        <div className="numbers">
          <div>
            <strong>{data.history.length}</strong>
            <small>Тренировок</small>
          </div>
          <div>
            <strong>{configured ? streak(data, iso()) : 0}</strong>
            <small>Серия по плану</small>
          </div>
        </div>
        <div className={syncState === "error" ? "alertBox" : "noticeBox"} role="status">
          <div className="between wrap">
            <b>{status}</b>
            {signedIn && (syncState === "error" || syncState === "pending") && (
              <button className="link" onClick={retrySync}>
                <RefreshCw size={15} />
                Повторить
              </button>
            )}
          </div>
          <small>
            {signedIn
              ? [
                  "Незавершённые тренировки и калибровки сохраняются на сервере при наличии связи.",
                  lastSyncedAt
                    ? "Последняя синхронизация: " +
                      new Date(lastSyncedAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "",
                  timezone ? "Пояс: " + timezone : "",
                  activePlanVersion ? "План v" + activePlanVersion : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Тренировки сохранятся только в этом браузере. При очистке данных сайта они будут удалены."}
          </small>
        </div>
        {signedIn && cloud && (
          <div className="noticeBox stack" style={{ gap: 6 }}>
            <b>Восстановление пароля</b>
            {hasVerifiedEmail && recoveryEmail ? (
              <small>Подтверждённый email: {recoveryEmail}</small>
            ) : pendingEmail ? (
              <small>
                Ожидает подтверждения: {pendingEmail}. Перейдите по ссылке из письма, чтобы включить
                восстановление пароля.
              </small>
            ) : (
              <>
                <small>
                  Без подтверждённого email восстановление забытого пароля недоступно. Вы можете
                  привязать email сейчас или позже.
                </small>
                {onAddRecoveryEmail && (
                  <details className="technique">
                    <summary>Добавить email для восстановления</summary>
                    <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                      <input
                        type="email"
                        aria-label="Email для восстановления"
                        placeholder="you@example.com"
                        value={recoveryInput}
                        onChange={(e) => setRecoveryInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={recoveryBusy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryInput.trim())}
                        onClick={async () => {
                          setRecoveryBusy(true)
                          setRecoveryMsg("")
                          const err = await onAddRecoveryEmail(recoveryInput.trim())
                          setRecoveryBusy(false)
                          setRecoveryMsg(
                            err ??
                              "Ссылка для подтверждения отправлена на указанный email.",
                          )
                          if (!err) setRecoveryInput("")
                        }}
                      >
                        {recoveryBusy ? "Отправляем…" : "Привязать email"}
                      </button>
                      {recoveryMsg && <small role="status">{recoveryMsg}</small>}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        )}
        {(p?.elbow || !!p?.regions?.length) && (
          <small>
            {[p.elbow ? "Локоть" : "", ...(p.regions ?? [])].filter(Boolean).join(", ")} · Старые
            отметки сохранены и не меняют план автоматически.
          </small>
        )}
        <button
          className="primary"
          onClick={() => (inOverlay && onReturnToSetup ? onReturnToSetup() : go("setup"))}
        >
          <Settings2 />
          {onReturnToSetup
            ? "Вернуться к настройке"
            : configured
              ? "Изменить программу"
              : "Составить план"}
        </button>
        {signedIn ? (
          <button className="secondary" onClick={logout}>
            <LogOut />
            Выйти из аккаунта
          </button>
        ) : cloud ? (
          <button className="secondary" onClick={() => go("auth")}>
            <LogIn />
            Войти или создать аккаунт
          </button>
        ) : (
          <small>Облачный вход не подключён — доступен локальный режим.</small>
        )}
        {signedIn && cloud && onExport && (
          <button
            className="secondary"
            disabled={exportBusy}
            onClick={async () => {
              setExportBusy(true)
              try {
                await onExport()
              } finally {
                setExportBusy(false)
              }
            }}
          >
            <Download size={16} />
            {exportBusy ? "Готовим экспорт…" : "Экспорт данных (JSON)"}
          </button>
        )}
        <button className="link danger self-start" onClick={() => setConfirmClear(true)}>
          <Trash2 size={15} />
          Очистить данные на этом устройстве
        </button>
        {signedIn && cloud && onDeleteAccount && (
          <button
            className="link danger self-start"
            onClick={() => {
              setDeleteText("")
              setDeleteError("")
              setConfirmDelete(true)
            }}
          >
            <Trash2 size={15} />
            Удалить аккаунт и все данные
          </button>
        )}
      </section>

      {configured && p && (
        <section className="panel content stack">
          <h2>Моя программа</h2>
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
                Возобновить программу
              </>
            ) : (
              <>
                <Pause />
                Пауза программы
              </>
            )}
          </button>
          <small>
            При болезни или отпуске поставьте программу на паузу — серия не прервётся. Это отдельно от
            паузы внутри активного занятия.
          </small>
          <div className="noticeBox stack" style={{ gap: 8, marginTop: 4 }}>
            <b>AI-тренер и штанга</b>
            <label className="row" style={{ gap: 8, alignItems: "flex-start" }}>
              <input
                type="checkbox"
                checked={!!p.aiConsent}
                onChange={(e) =>
                  changeProfile({
                    ...p,
                    aiConsent: e.target.checked,
                    aiConsentAt: e.target.checked ? new Date().toISOString() : undefined,
                  })
                }
              />
              <small>
                Согласие на обезличенную обработку тренировочных параметров AI-тренером DeepSeek
                (только при составлении и анализе месячного плана).
              </small>
            </label>
            <div className="between wrap" style={{ gap: 6 }}>
              <small>Вес грифа по умолчанию</small>
              <div className="row" style={{ gap: 6 }}>
                {[20, 15, 10].map((kg) => (
                  <button
                    key={kg}
                    type="button"
                    className={"chip " + ((p.barbellKg ?? 20) === kg ? "on" : "")}
                    style={{ minHeight: 30, fontSize: 12 }}
                    onClick={() => changeProfile({ ...p, barbellKg: kg })}
                  >
                    {kg} кг
                  </button>
                ))}
              </div>
            </div>
          </div>
          {p.age >= 19 && <Energy key={[p.age, p.height, p.weight].join("-")} profile={p} />}
        </section>
      )}

      {!!s?.blocked?.length && (
        <section className="panel content stack">
          <h2>Исключено из-за боли</h2>
          <p>Возвращайте упражнение только после консультации со специалистом.</p>
          {s.blocked.map((id) => (
            <div key={id} className="between wrap">
              <b>{exercise(id).name}</b>
              <button className="outline" onClick={() => unblock(id)}>
                Снять ограничение
              </button>
            </div>
          ))}
        </section>
      )}

      {stations.length > 0 && (
        <section className="panel content stack">
          <h2>Станции в зале</h2>
          <small>
            Отображаемое название можно менять без потери истории. Разные станции хранят отдельные веса.
          </small>
          {stations.map((st) => (
            <div key={st.id} className="between">
              <div className="grow">
                <b>{st.label}</b>
                <small>
                  {exercise(st.exercise).name}
                  {st.loadMode ? " · " + loadModeLabels[st.loadMode] : ""}
                  {st.kgStep ? " · шаг " + String(st.kgStep).replace(".", ",") + " кг" : ""}
                </small>
              </div>
              <button
                className="circle small"
                aria-label={"Переименовать " + st.label}
                onClick={() => {
                  setEditingStation(st)
                  setStationName(st.label)
                }}
              >
                <Pencil size={15} />
              </button>
            </div>
          ))}
        </section>
      )}

      {editingStation && (
        <Modal title="Название станции" close={() => setEditingStation(null)}>
          <label>
            Отображаемое название
            <input
              maxLength={60}
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
            />
          </label>
          <small>История весов и подтверждённые прибавки останутся привязанными к этой станции.</small>
          <button
            className="primary"
            disabled={!stationName.trim()}
            onClick={() => {
              saveStations(
                stations.map((st) =>
                  st.id === editingStation.id ? { ...st, label: stationName.trim() } : st,
                ),
              )
              setEditingStation(null)
            }}
          >
            <Check />
            Сохранить
          </button>
        </Modal>
      )}

      {confirmClear && (
        <Modal title="Очистить данные на устройстве?" close={() => setConfirmClear(false)}>
          <p>
            Будут удалены локальный профиль, история, замеры и незавершённый черновик этого браузера
            {email ? ". Данные, уже сохранённые в аккаунте, останутся в облаке." : "."}
          </p>
          <button
            className="primary"
            style={{ background: "var(--color-ember)", borderColor: "var(--color-ember)" }}
            onClick={() => {
              setConfirmClear(false)
              clearLocal()
            }}
          >
            Удалить локальные данные
          </button>
          <button className="secondary" onClick={() => setConfirmClear(false)}>
            Отмена
          </button>
        </Modal>
      )}

      {confirmDelete && onDeleteAccount && (
        <Modal title="Удалить аккаунт и все данные?" close={() => setConfirmDelete(false)}>
          <p>
            Все ваши тренировки, калибровки, планы, замеры, шаблоны и связи с друзьями будут удалены
            без возможности восстановления. Чтобы подтвердить, введите <b>УДАЛИТЬ</b>.
          </p>
          <label>
            Подтверждение
            <input
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
              placeholder="УДАЛИТЬ"
            />
          </label>
          {deleteError && <small role="alert">{deleteError}</small>}
          <button
            className="primary"
            disabled={deleteBusy || deleteText.trim().toUpperCase() !== "УДАЛИТЬ"}
            style={{ background: "var(--color-ember)", borderColor: "var(--color-ember)" }}
            onClick={async () => {
              setDeleteBusy(true)
              setDeleteError("")
              const err = await onDeleteAccount()
              setDeleteBusy(false)
              if (err) setDeleteError(err)
              else setConfirmDelete(false)
            }}
          >
            {deleteBusy ? "Удаляем…" : "Удалить навсегда"}
          </button>
          <button className="secondary" onClick={() => setConfirmDelete(false)}>
            Отмена
          </button>
        </Modal>
      )}
    </div>
  )
}
