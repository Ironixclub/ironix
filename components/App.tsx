"use client"
import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import {
  House,
  Utensils,
  Dumbbell,
  BookOpen,
  ChartNoAxesCombined,
  UserRound,
  ChevronDown,
  Flame,
} from "lucide-react"
import {
  add,
  iso,
  regions,
  mergeMeasurement,
  starter,
  type Data,
  type Workout,
  type Plan,
  type Measurement,
  type Profile,
} from "@/lib/model"
import { cloud, decodeSnapshot, read, save, sync, update, type Store } from "@/lib/storage"
import {
  generate,
  scheduled,
  countsAsSession,
  streak,
  recoveryReason,
  isPaused,
  repeatDue,
  repeatPlan,
} from "@/lib/program"
import { createWorkout, fatiguePreview } from "@/lib/training"
import { Home, Plans, type Screen } from "./Home"
import { Modal, Library } from "./Shared"
import { Setup } from "./Setup"
import { Active } from "./Active"
import { Report, Progress } from "./Progress"
import { Nutrition } from "./Nutrition"
import { upsertMeal } from "@/lib/nutrition"
import { Auth, ProfilePage } from "./Account"
const routes = [
  ["home", "Главная", House],
  ["plan", "Тренировки", Dumbbell],
  ["library", "Упражнения", BookOpen],
  ["nutrition", "Питание", Utensils],
  ["progress", "Прогресс", ChartNoAxesCombined],
  ["profile", "Профиль", UserRound],
] as const
type Identity = { id: string; email: string }
export function App({ account = false }: { account?: boolean }) {
  const [user, identify] = useState<Identity>()
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((r) => r.active?.postMessage(performance.getEntriesByType("resource").map((r) => r.name)))
        .catch(() => {})
    }
    const guest = { id: "guest", email: "" }
    if (!cloud) {
      queueMicrotask(() => identify(guest))
      return
    }
    const { data } = cloud.auth.onAuthStateChange((_, session) =>
      identify(session ? { id: session.user.id, email: session.user.email ?? "" } : guest),
    )
    return () => data.subscription.unsubscribe()
  }, [])
  if (!user)
    return (
      <div className="splash">
        <img src="/brand/ironix-logo.svg" alt="IRONIX" />
      </div>
    )
  return <Session key={user.id} user={user} account={account} />
}
function Session({ user: { id, email }, account }: { user: Identity; account: boolean }) {
  const guest = id === "guest"
  const [today, day] = useState(() => iso())
  const [screen, setScreen] = useState<Screen>(account && guest ? "auth" : "home")
  const [ready, ask] = useState<{ plan?: Plan; areas?: string[]; state?: "tired" | "rest" | "pain" }>()
  const [store, render] = useState<Store>(() => read(id, today))
  const current = useRef(store)
  const unsaved = useRef(false)
  const [error, warn] = useState(""),
    [offline, setOffline] = useState(false),
    [result, show] = useState(""),
    [origin, from] = useState<Screen>("home")
  const { data, draft } = store
  const commit = useCallback(
    (next: Store) => {
      current.current = next
      render(next)
      try {
        save(id, next)
        unsaved.current = false
        warn("")
      } catch {
        unsaved.current = true
        warn("Локальное сохранение недоступно. Освободите место и не закрывайте страницу.")
      }
    },
    [id],
  )
  function change(part: Partial<Store>) {
    commit(update(current.current, { ...current.current, ...part }, id))
  }
  function patch(part: Partial<Data>) {
    change({ data: { ...current.current.data, ...part } })
  }
  function go(s: Screen) {
    setScreen(s)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function retrySave() {
      if (document.visibilityState === "hidden" && unsaved.current) commit(current.current)
    }
    let busy = false,
      stopped = false
    function reload(e: StorageEvent) {
      if (e.key === "ironix-v1:" + id && e.newValue) {
        const fresh = decodeSnapshot(e.newValue, id)
        if (!fresh || unsaved.current) return
        current.current = fresh
        render(fresh)
      }
    }
    async function refresh() {
      day(iso())
      if (busy || guest || stopped) return
      busy = true
      try {
        const next = await sync(id, current.current, () => current.current)
        if (!stopped) {
          commit(next)
          setOffline(false)
        }
      } catch {
        if (!stopped) setOffline(true)
      } finally {
        busy = false
      }
    }
    if (guest) commit(current.current)
    void refresh()
    const timer = setInterval(() => {
      if (current.current.pending.length || !current.current.synced || guest) void refresh()
      else day(iso())
    }, 30000)
    document.addEventListener("visibilitychange", retrySave)
    window.addEventListener("storage", reload)
    window.addEventListener("online", refresh)
    window.addEventListener("focus", refresh)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", retrySave)
      window.removeEventListener("storage", reload)
      window.removeEventListener("online", refresh)
      window.removeEventListener("focus", refresh)
    }
  }, [guest, id, store.pending.length, commit])
  const profile = data.settings?.profile
  const plans = useMemo(() => generate(profile ?? starter(today), today, data), [data, profile, today])
  function start(plan?: Plan) {
    if (!draft && data.settings?.needsCalibration && !plan?.calibration) {
      go("home")
      return
    }
    if (draft) {
      go("active")
      return
    }
    ask({ plan })
  }
  function begin(plan?: Plan, light = false) {
    ask(undefined)
    if (!draft) change({ draft: createWorkout(data, today, plan, light) })
    go("active")
  }
  function report(w: Workout) {
    show(w.id)
    from(screen === "active" ? "home" : screen)
    go("report")
  }
  function finish() {
    if (!draft) return
    const w = {
      ...draft,
      entry: undefined,
      resting: undefined,
      end: Date.now(),
      restEnd: 0,
      items: draft.items.filter((m) => m.pain || m.sets.some((s) => s.done)),
    }
    change({
      draft: undefined,
      data: {
        ...data,
        settings:
          w.calibration && !w.repeat && data.settings
            ? {
                ...data.settings,
                needsCalibration: false,
                profile: { ...data.settings.profile, start: add(today, 1) },
              }
            : data.settings,
        history: [w, ...data.history.filter((x) => x.id !== w.id)],
      },
    })
    report(w)
  }
  function saveDraft(w?: Workout) {
    const settings = data.settings,
      blocked = settings?.blocked ?? []
    const pain = w?.items.filter((m) => m.pain && !blocked.includes(m.id)).map((m) => m.id)
    if (settings && pain?.length)
      change({ draft: w, data: { ...data, settings: { ...settings, blocked: [...blocked, ...pain] } } })
    else change({ draft: w })
  }
  function measure(m: Measurement) {
    return mergeMeasurement(data.measurements, m)
  }
  function setup(p: Profile) {
    const s = data.settings,
      archive = s
        ? [
            ...s.archive,
            ...scheduled(s.profile, s.profile.start, add(today, -1)).filter(
              (d) => data.history.some((w) => w.planned === d) || countsAsSession(data, d),
            ),
          ]
        : []
    patch({
      settings: {
        ...s,
        profile: p,
        needsCalibration: !profile?.name || s?.needsCalibration,
        blocked: s?.blocked,
        archive,
        pauses: s?.pauses ?? [],
      },
      measurements:
        !profile?.name || p.weight !== profile.weight
          ? measure({
              ...data.measurements.find((m) => m.date === today),
              date: today,
              weight: p.weight,
            })
          : data.measurements,
    })
    go("home")
  }
  function pause() {
    if (!data.settings) return
    const pauses = [...data.settings.pauses],
      a = pauses.at(-1)
    if (a && !a.to) {
      pauses.pop()
      if (a.from < today) pauses.push({ ...a, to: add(today, -1) })
    } else pauses.push({ from: today })
    patch({ settings: { ...data.settings, pauses } })
  }
  async function logout() {
    if (!cloud) return
    const { error } = await cloud.auth.signOut({ scope: "local" })
    if (error) warn("Не удалось завершить сеанс. Повторите позже.")
  }
  const props = {
    data,
    today,
    plans,
    draft,
    go,
    start,
    report,
    postpone: () =>
      data.settings && patch({ settings: { ...data.settings, remindAfter: add(today, 7) } }),
    review: profile && !draft && repeatDue(data, today) ? repeatPlan(profile, today, data) : undefined,
  }
  const view =
    !guest && !store.synced
      ? "loading"
      : !profile && screen !== "profile"
        ? "setup"
        : screen === "active" && !draft
          ? "home"
          : screen
  const w = data.history.find((x) => x.id === result)
  const status = offline
    ? "Без связи · данные на устройстве"
    : store.pending.length
      ? "Ожидает синхронизации"
      : "Синхронизировано"
  return (
    <>
      <header
        className={
          view === "active"
            ? "sessionHeader"
            : view === "setup" || view === "loading"
              ? "simpleHeader"
              : "appHeader"
        }
      >
        <div className="shell top">
          <button onClick={() => go("home")}>
            <img className="logo" src="/brand/ironix-logo.svg" alt="IRONIX" />
          </button>
          {view !== "active" && view !== "setup" && view !== "loading" && (
            <nav aria-label="Разделы">
              {routes.map(([key, label, Icon]) => (
                <button
                  key={key}
                  data-route={key}
                  aria-current={
                    key === view || (view === "report" && key === "progress") ? "page" : undefined
                  }
                  className={key === view || (view === "report" && key === "progress") ? "chosen" : ""}
                  onClick={() => go(key)}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          )}
          {profile && !data.settings?.needsCalibration && !!profile.name && view === "home" && (
            <button
              className="chain"
              onClick={() => go("profile")}
              aria-label={"Серия тренировок · " + streak(data, today)}
            >
              <Flame />
              {streak(data, today)}
            </button>
          )}
          <button className="account" aria-label="Открыть профиль" onClick={() => go("profile")}>
            <span className="avatar">
              {profile?.name ? profile.name[0].toUpperCase() : <UserRound />}
            </span>
            <span>{profile?.name || (guest ? "Гость" : "Профиль")}</span>
            <ChevronDown />
          </button>
        </div>
      </header>
      <main className="shell">
        {ready && (
          <Modal title="Как вы сегодня?" close={() => ask(undefined)}>
            {!ready.state ? (
              <>
                {recoveryReason(data, today) && <p>{recoveryReason(data, today)}</p>}
                <button className="primary" onClick={() => begin(ready.plan)}>
                  Всё хорошо
                </button>
                <button className="option" onClick={() => ask({ ...ready, state: "tired" })}>
                  Чувствую усталость
                </button>
                <button className="option" onClick={() => ask({ ...ready, state: "rest" })}>
                  Плохо восстановился
                </button>
                <button className="option" onClick={() => ask({ ...ready, state: "pain" })}>
                  Есть дискомфорт или боль
                </button>
              </>
            ) : (
              <>
                {ready.state === "tired" ? (
                  <>
                    <p>
                      {fatiguePreview(data, today, ready.plan)} Вес и повторения не повышаем. Оставьте
                      запас сил.
                    </p>
                    <button className="primary" onClick={() => begin(ready.plan, true)}>
                      Облегчить тренировку
                    </button>
                  </>
                ) : ready.state === "pain" ? (
                  <>
                    <h3>Где сегодня дискомфорт?</h3>
                    <small>
                      Можно выбрать несколько областей. Отметки останутся только в этом окне.
                    </small>
                    <div className="row wrap">
                      {["Плечо", "Локоть", ...regions.slice(1), "Другая область"].map((area) => {
                        const selected = ready.areas ?? [],
                          on = selected.includes(area)
                        return (
                          <button
                            key={area}
                            className={"chip " + (on ? "on" : "")}
                            aria-pressed={on}
                            onClick={() =>
                              ask({
                                ...ready,
                                areas: on ? selected.filter((a) => a !== area) : [...selected, area],
                              })
                            }
                          >
                            {area}
                          </button>
                        )
                      })}
                    </div>
                    <p role="status">
                      {!!ready.areas?.length &&
                        "Сегодня беспокоит " + ready.areas.join(", ").toLowerCase() + ". "}
                      Не тренируйтесь через боль. По этим отметкам нельзя надёжно подобрать замену.
                      Предлагаем сегодня отдохнуть.
                    </p>
                  </>
                ) : (
                  <p>Дайте себе время на восстановление.</p>
                )}
                <button
                  className={ready.state === "tired" ? "secondary" : "primary"}
                  onClick={() => {
                    if (data.settings && !isPaused(data.settings, today))
                      patch({
                        settings: {
                          ...data.settings,
                          restDays: [...(data.settings.restDays ?? []), today],
                        },
                      })
                    ask(undefined)
                    go("home")
                  }}
                >
                  Отдохнуть сегодня
                </button>
                <small>Этот день не прервёт серию. Настройки профиля сохранятся.</small>
                <button className="link" onClick={() => ask({ plan: ready.plan })}>
                  Назад
                </button>
              </>
            )}
          </Modal>
        )}
        {error && <p role="alert">{error}</p>}
        {store.recoveryKey && !error && (
          <p role="alert">
            Не удалось прочитать прошлую локальную запись. Данные оставлены на устройстве для
            восстановления. Не очищайте хранилище сайта.
          </p>
        )}
        {offline && view !== "loading" && <small className="mb-4">{status}</small>}
        {draft && view !== "active" && view !== "home" && view !== "setup" && view !== "plan" && (
          <button className="secondary w-full mb-5" onClick={() => go("active")}>
            Продолжить · {draft.title}
          </button>
        )}
        <div className="enter" key={view}>
          {view === "loading" && (
            <p>
              {offline ? "Не удалось загрузить профиль. Проверьте подключение." : "Загрузка профиля…"}
              {offline && (
                <button className="secondary ml-2" onClick={logout}>
                  Выйти
                </button>
              )}
            </p>
          )}
          {view === "home" && <Home key={today} {...props} />}
          {view === "plan" &&
            (data.settings?.needsCalibration ? <Home {...props} /> : <Plans {...props} />)}
          {view === "library" && (
            <div className="stack">
              <h1>Упражнения</h1>
              <Library data={data} />
            </div>
          )}
          {view === "nutrition" && data.settings && (
            <Nutrition
              settings={data.settings}
              rows={data.meals ?? []}
              today={today}
              save={(m) => patch({ meals: upsertMeal(current.current.data.meals, m) })}
              setGoals={(nutritionGoals) => {
                const settings = current.current.data.settings
                if (settings) patch({ settings: { ...settings, nutritionGoals } })
              }}
            />
          )}
          {view === "profile" && (
            <ProfilePage
              {...{ data, email, go, pause, logout, status }}
              unblock={(id) => {
                if (data.settings)
                  patch({
                    settings: {
                      ...data.settings,
                      blocked: data.settings.blocked?.filter((x) => x !== id),
                    },
                  })
              }}
            />
          )}
          {view === "auth" && <Auth back={() => go("home")} />}
          {view === "setup" && (
            <Setup
              data={data}
              profile={profile}
              today={today}
              save={setup}
              cancel={() => go("profile")}
            />
          )}
          {view === "active" && draft && (
            <Active w={draft} data={data} save={saveDraft} finish={finish} back={() => go("home")} />
          )}
          {view === "progress" && (
            <Progress
              {...props}
              measure={(m) =>
                patch({
                  measurements: measure(m),
                  settings:
                    m.date === today && m.weight && data.settings && profile?.name
                      ? { ...data.settings, profile: { ...profile, weight: m.weight } }
                      : data.settings,
                })
              }
            />
          )}
          {view === "report" && w && (
            <Report
              {...props}
              w={w}
              openPlan={() => go("plan")}
              correct={(updated) =>
                patch({ history: data.history.map((x) => (x.id === updated.id ? updated : x)) })
              }
              approve={(a) =>
                patch({ approvals: [a, ...data.approvals.filter((x) => x.exercise !== a.exercise)] })
              }
              back={() => go(origin)}
            />
          )}
        </div>
      </main>
    </>
  )
}
