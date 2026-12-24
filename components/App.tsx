"use client"
import { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from "react"
import { ChevronLeft, Flame, Plus, RefreshCw, UserRound } from "lucide-react"
import {
  add,
  hasConfiguredPlan,
  iso,
  mergeMeasurement,
  starter,
  type Data,
  type Measurement,
  type Plan,
  type PlanOverride,
  type Profile,
  type Station,
  type Workout,
} from "@/lib/model"
import {
  readTemplates,
  readUnits,
  saveLocal,
  type Template,
  clearDeviceCache,
  clearSetupDraft,
  cloud,
  decodeSnapshot,
  hasGuestChoice,
  read,
  readLocalAccount,
  readSetupDraft,
  readTourSeen,
  save,
  saveLocalAccount,
  saveSetupDraft,
  saveTourSeen,
  sync,
  SyncError,
  update,
  type Store,
} from "@/lib/storage"
import {
  countsAsSession,
  generate,
  isPaused,
  repeatDue,
  repeatPlan,
  scheduled,
  streak,
} from "@/lib/program"
import {
  approvalRecordKey,
  autoPauseStaleDraft,
  createWorkout,
  resumeWorkout,
  total,
} from "@/lib/training"
import { clubEnabled } from "@/lib/club"
import { Home, Plans, type Screen } from "./Home"
import { Nutrition } from "./Nutrition"
import { upsertMeal } from "@/lib/nutrition"
import { Modal, Library, type LibraryState } from "./Shared"
import { Setup } from "./Setup"
import { Active } from "./Active"
import { Progress, Report, type ProgressFilters } from "./Progress"
import { Auth, ProfilePage, Tour } from "./Account"
import { Club } from "./Club"
import { Navigation, Countdown } from "./Navigation"
import {
  Workouts,
  TemplateEditor,
  PreWorkoutModal,
  asPlan,
  planKey,
  resolveTemplate,
} from "./Workouts"

type Identity = { id: string; email: string }
type BootState =
  | { kind: "booting" }
  | { kind: "auth"; mode: "signin" | "signup"; notice: string }
  | { kind: "session"; user: Identity }

export function App({ account = false }: { account?: boolean }) {
  const [boot, setBoot] = useState<BootState>({ kind: "booting" })

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((r) => r.active?.postMessage(performance.getEntriesByType("resource").map((r) => r.name)))
        .catch(() => {})
    }

    const viewport = window.visualViewport
    const fitViewport = () => {
      if (!viewport || viewport.scale !== 1) return
      const root = document.documentElement.style
      root.setProperty("--visible-height", viewport.height + "px")
      root.setProperty(
        "--keyboard",
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px",
      )
      root.setProperty("--visual-top", viewport.offsetTop + "px")
    }
    fitViewport()
    viewport?.addEventListener("resize", fitViewport)
    viewport?.addEventListener("scroll", fitViewport)

    let urlNotice = ""
    if (account && typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search)
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
      const err = search.get("error_description") || hash.get("error_description")
      const errCode = search.get("error") || hash.get("error")
      if (err || errCode) {
        urlNotice = "Не удалось завершить вход по ссылке. Попробуйте войти снова."
        window.history.replaceState({}, "", window.location.pathname)
      }
    }

    const resolveUnauthenticated = () => {
      const localAcc = readLocalAccount()
      if (!cloud && (localAcc || hasGuestChoice())) {
        setBoot({ kind: "session", user: { id: "guest", email: localAcc?.email ?? "" } })
      } else {
        setBoot({
          kind: "auth",
          mode: account ? "signin" : "signup",
          notice: urlNotice,
        })
      }
    }

    if (!cloud) {
      queueMicrotask(resolveUnauthenticated)
      return () => {
        viewport?.removeEventListener("resize", fitViewport)
        viewport?.removeEventListener("scroll", fitViewport)
      }
    }

    let active = true
    const { data } = cloud.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (session) {
        setBoot({
          kind: "session",
          user: { id: session.user.id, email: session.user.email ?? "" },
        })
      } else if (event === "SIGNED_OUT") {
        setBoot({ kind: "auth", mode: "signup", notice: "" })
      } else {
        resolveUnauthenticated()
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
      viewport?.removeEventListener("resize", fitViewport)
      viewport?.removeEventListener("scroll", fitViewport)
    }
  }, [account])

  if (boot.kind === "booting") {
    return (
      <div className="splash" aria-busy="true">
        <img src="/brand/ironix-white.svg" alt="IRONIX" />
      </div>
    )
  }

  if (boot.kind === "auth") {
    return (
      <Auth
        initialMode={boot.mode}
        initialNotice={boot.notice}
        onLocalAuth={(email) => {
          saveLocalAccount(email)
          setBoot({ kind: "session", user: { id: "guest", email } })
        }}
      />
    )
  }

  return (
    <Session
      key={boot.user.id}
      user={boot.user}
      account={account}
      onResetToAuth={() => setBoot({ kind: "auth", mode: "signup", notice: "" })}
    />
  )
}

function Session({
  user: { id, email },
  account,
  onResetToAuth,
}: {
  user: Identity
  account: boolean
  onResetToAuth: () => void
}) {
  const guest = id === "guest"
  const [today, day] = useState(() => iso())
  const [store, render] = useState<Store>(() => {
    const loaded = read(id, today)
    if (loaded.draft) {
      const checked = autoPauseStaleDraft(loaded.draft, today)
      if (checked !== loaded.draft) {
        const next = { ...loaded, draft: checked }
        try {
          save(id, next)
        } catch {
          /* ignore */
        }
        return next
      }
    }
    return loaded
  })
  const current = useRef(store)
  const configured = hasConfiguredPlan(store.data)
  const [showTour, setShowTour] = useState(() => !configured && !readTourSeen(id))
  const [screen, setScreen] = useState<Screen>(() => {
    if (account && guest && cloud) return "auth"
    if (readSetupDraft(id)?.open) return "setup"
    if (!configured && readTourSeen(id)) return "setup"
    return "home"
  })
  const [templates, setTemplates] = useState(() => readTemplates(id))
  const [units, setUnits] = useState(() => readUnits(id))
  const [editorError, templateWarning] = useState("")
  const [editor, editTemplate] = useState<Template>()
  const [launch, countdown] = useState<{ plan?: Plan; light: boolean; minutes: number }>()
  const [metric, showMetric] = useState<"time" | "volume" | "week">()
  const [selectedDay, selectDay] = useState<string>()
  const [weekDate, setWeekDate] = useState<string>()
  const previous = useRef<Screen[]>([])
  const [filters, remember] = useState<LibraryState>()
  const [progressFilters, keepProgress] = useState<ProgressFilters>()
  const [foodDate, selectFoodDate] = useState<string>()
  const positions = useRef<Partial<Record<Screen, number>>>({})
  const header = useRef<HTMLElement>(null)
  const [friends, enableFriends] = useState(false)

  useEffect(() => {
    const service = cloud
    if (!clubEnabled || !service || guest) return
    const controller = new AbortController()
    void service.auth
      .getSession()
      .then(async ({ data }) => {
        if (!data.session || controller.signal.aborted) return
        const response = await fetch("/api/club", {
          headers: { Authorization: "Bearer " + data.session.access_token },
          signal: controller.signal,
        })
        if (response.ok && Array.isArray((await response.json()).members) && !controller.signal.aborted)
          enableFriends(true)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [guest, id])

  const [profileOverlay, setProfileOverlay] = useState(false)
  const [prep, setPrep] = useState<{ plan?: Plan } | null>(null)
  const [conflictPlan, setConflictPlan] = useState<{ plan?: Plan } | null>(null)
  const unsaved = useRef(false)
  const syncRunner = useRef<(() => Promise<void>) | null>(null)
  const [error, warn] = useState(""),
    [syncState, setSyncState] = useState<"local" | "syncing" | "synced" | "pending" | "error">(
      guest ? "local" : "syncing",
    ),
    [syncError, setSyncError] = useState(""),
    [result, show] = useState(""),
    [origin, from] = useState<Screen>("home")

  const { data, draft } = store
  const lockedUntilCalibration = !configured || !!data.settings?.needsCalibration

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

  const change = useCallback(
    (part: Partial<Store>) => {
      const next = update(current.current, { ...current.current, ...part }, id)
      commit(next)
      if (!guest && next.pending.length) {
        setSyncState("pending")
      }
    },
    [commit, guest, id],
  )

  const patch = useCallback(
    (part: Partial<Data>) => {
      change({ data: { ...current.current.data, ...part } })
    },
    [change],
  )

  function go(s: Screen, back = false) {
    if (s === "profile") {
      setProfileOverlay(true)
      return
    }
    if (s === "progress" && lockedUntilCalibration) {
      setScreen("home")
      return
    }
    if (s === screen) {
      window.scrollTo(0, 0)
      return
    }
    if (!back && !["report", "active", "setup", "auth", "profile"].includes(screen))
      previous.current = [...previous.current.slice(-15), screen]
    positions.current[screen] = window.scrollY
    if (s === "setup") {
      const existing = readSetupDraft(id)
      if (existing && !existing.open) {
        saveSetupDraft(id, { ...existing, open: true, updatedAt: Date.now() })
      }
    }
    setScreen(s)
  }

  useLayoutEffect(() => {
    window.scrollTo(0, launch ? 0 : (positions.current[screen] ?? 0))
    const compact = () => header.current?.classList.toggle("compact", window.scrollY > 48)
    compact()
    window.addEventListener("scroll", compact, { passive: true })
    return () => window.removeEventListener("scroll", compact)
  }, [screen, launch])

  function storeTemplates(next: Template[]) {
    try {
      saveLocal(id, "templates", next)
      setTemplates(next)
      templateWarning("")
      editTemplate(undefined)
    } catch {
      templateWarning("Не удалось записать шаблон. Проверьте свободное место.")
    }
  }

  useEffect(() => {
    function handleVisibility() {
      const d = current.current.draft
      if (document.visibilityState === "hidden") {
        if (d && !d.pausedAt && !d.end) {
          commit({ ...current.current, draft: { ...d, lastActiveAt: Date.now() } })
        } else if (unsaved.current) {
          commit(current.current)
        }
      } else if (d && !d.pausedAt && !d.end) {
        const nowToday = iso()
        const checked = autoPauseStaleDraft(d, nowToday)
        if (checked !== d) {
          commit({ ...current.current, draft: checked })
        }
      }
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
      const nowToday = iso()
      day(nowToday)
      const d = current.current.draft
      if (d && !d.pausedAt && !d.end) {
        const checked = autoPauseStaleDraft(d, nowToday)
        if (checked !== d) commit({ ...current.current, draft: checked })
      }
      if (busy || guest || stopped) return
      busy = true
      setSyncState("syncing")
      setSyncError("")
      try {
        const next = await sync(id, current.current, () => current.current)
        if (!stopped) {
          commit(next)
          setSyncState(next.pending.length ? "pending" : "synced")
        }
      } catch (err) {
        if (!stopped) {
          setSyncState("error")
          setSyncError(err instanceof SyncError ? err.message : "Нет связи с сервером")
        }
      } finally {
        busy = false
      }
    }

    syncRunner.current = refresh
    void refresh()
    const timer = setInterval(() => {
      if (current.current.pending.length || !current.current.synced || guest) void refresh()
      else day(iso())
    }, 30000)

    document.addEventListener("visibilitychange", handleVisibility)
    window.addEventListener("pagehide", handleVisibility)
    window.addEventListener("storage", reload)
    window.addEventListener("online", refresh)
    window.addEventListener("focus", refresh)
    return () => {
      stopped = true
      syncRunner.current = null
      clearInterval(timer)
      document.removeEventListener("visibilitychange", handleVisibility)
      window.removeEventListener("pagehide", handleVisibility)
      window.removeEventListener("storage", reload)
      window.removeEventListener("online", refresh)
      window.removeEventListener("focus", refresh)
    }
  }, [guest, id, store.pending.length, commit])

  const profile = data.settings?.profile
  const generated = useMemo(
    () => (configured && profile ? generate(profile, today, data) : []),
    [configured, data, profile, today],
  )

  const plans = generated.map((p) => {
    const template = resolveTemplate(templates, planKey(p), p.date)
    return template && !data.history.some((w) => w.planned === p.date)
      ? asPlan(template, data, today, p)
      : p
  })
  function templateFor(plan: Plan) {
    const original = generated.find((p) => p.date === plan.date)
    if (original) return resolveTemplate(templates, planKey(original), plan.date)
  }

  function start(plan?: Plan) {
    if (current.current.draft) {
      setConflictPlan({ plan })
      return
    }
    setPrep({ plan: plan && plan.date !== today && !plan.calibration ? { ...plan, unscheduled: true } : plan })
  }

  function begin(plan: Plan | undefined, light: boolean, minutes: number) {
    setPrep(null)
    positions.current[screen] = window.scrollY
    countdown({ plan, light, minutes })
  }

  function report(w: Workout) {
    show(w.id)
    from(screen === "active" ? "home" : screen)
    go("report")
  }

  function settleAndSaveDraft(curDraft: Workout, curData: Data): { w: Workout; nextData: Data } {
    const now = Date.now()
    const settled = curDraft.pausedAt !== undefined ? resumeWorkout(curDraft, now) : curDraft
    const w: Workout = {
      ...settled,
      entry: undefined,
      resting: undefined,
      pausedAt: undefined,
      autoPaused: undefined,
      restPausedMs: undefined,
      end: now,
      restEnd: 0,
      items: settled.items.filter((m) => m.pain || m.sets.some((s) => s.done)),
    }
    const nextData: Data = {
      ...curData,
      settings:
        w.calibration && !w.repeat && curData.settings
          ? {
              ...curData.settings,
              needsCalibration: false,
              profile: { ...curData.settings.profile, start: add(today, 1) },
            }
          : curData.settings,
      history: [w, ...curData.history.filter((x) => x.id !== w.id)],
    }
    return { w, nextData }
  }

  function finish() {
    const curDraft = current.current.draft
    if (!curDraft) return
    const { w, nextData } = settleAndSaveDraft(curDraft, current.current.data)
    change({ draft: undefined, data: nextData })
    report(w)
  }

  function finishAndStartNext(nextPlan?: Plan) {
    const curDraft = current.current.draft
    if (!curDraft) return
    const doneSets = total(curDraft).sets
    const nextData =
      doneSets > 0 ? settleAndSaveDraft(curDraft, current.current.data).nextData : current.current.data
    change({ draft: undefined, data: nextData })
    setConflictPlan(null)
    setPrep({ plan: nextPlan })
  }

  function discardAndStartNext(nextPlan?: Plan) {
    change({ draft: undefined })
    setConflictPlan(null)
    setPrep({ plan: nextPlan })
  }

  function saveDraft(w?: Workout) {
    const stamped =
      w && w.pausedAt === undefined && w.end === undefined
        ? { ...w, lastActiveAt: Date.now() }
        : w
    const curData = current.current.data
    const settings = curData.settings,
      blocked = settings?.blocked ?? []
    const pain = stamped?.items.filter((m) => m.pain && !blocked.includes(m.id)).map((m) => m.id)
    if (pain?.length)
      change({
        draft: stamped,
        data: {
          ...curData,
          settings: {
            ...(settings ?? { profile: starter(today), archive: [], pauses: [] }),
            blocked: [...blocked, ...pain],
          },
        },
      })
    else change({ draft: stamped })
  }

  function measure(m: Measurement) {
    return mergeMeasurement(current.current.data.measurements, m)
  }

  function setup(p: Profile, mode: "gradual" | "dedicated", bodyFat?: number) {
    selectDay(today)
    const curData = current.current.data
    const s = curData.settings,
      wasConfigured = hasConfiguredPlan(curData),
      archive =
        s && wasConfigured
          ? [
              ...s.archive,
              ...scheduled(s.profile, s.profile.start, add(today, -1)).filter(
                (d) => curData.history.some((w) => w.planned === d) || countsAsSession(curData, d),
              ),
            ]
          : (s?.archive ?? [])
    const nextData: Data = {
      ...curData,
      settings: {
        ...s,
        profile: p,
        needsCalibration: mode === "dedicated",
        calibrationMode: mode,
        blocked: s?.blocked,
        archive,
        pauses: s?.pauses ?? [],
      },
      measurements:
        !wasConfigured || p.weight !== s?.profile.weight || bodyFat !== undefined
          ? measure({
              date: today,
              ...(!wasConfigured || p.weight !== s?.profile.weight ? { weight: p.weight } : {}),
              ...(bodyFat !== undefined ? { bodyFat } : {}),
            })
          : curData.measurements,
    }
    change({ data: nextData })
    clearSetupDraft(id)
    go("home")
  }

  function pauseProgram() {
    const s = current.current.data.settings
    if (!s || !hasConfiguredPlan(current.current.data)) return
    const pauses = [...s.pauses],
      a = pauses.at(-1)
    if (a && !a.to) {
      pauses.pop()
      if (a.from < today) pauses.push({ ...a, to: add(today, -1) })
    } else pauses.push({ from: today })
    patch({ settings: { ...s, pauses } })
  }

  function saveStations(stations: Station[], defaultStations?: Record<string, string>) {
    const s = current.current.data.settings ?? {
      profile: starter(today),
      archive: [],
      pauses: [],
    }
    patch({
      settings: {
        ...s,
        stations,
        ...(defaultStations ? { defaultStations } : {}),
      },
    })
  }

  function savePlanOverride(date: string, override?: PlanOverride) {
    const s = current.current.data.settings
    if (!s) return
    const next = { ...(s.planOverrides ?? {}) }
    if (override) next[date] = override
    else delete next[date]
    patch({ settings: { ...s, planOverrides: next } })
  }

  function reschedulePlan(originalDate: string, targetDate?: string) {
    const s = current.current.data.settings
    if (!s) return
    const next = { ...(s.rescheduled ?? {}) }
    if (targetDate && targetDate !== originalDate) next[originalDate] = targetDate
    else delete next[originalDate]
    patch({ settings: { ...s, rescheduled: next } })
  }

  async function logout() {
    if (!cloud) {
      clearDeviceCache(id)
      onResetToAuth()
      return
    }
    const { error } = await cloud.auth.signOut({ scope: "local" })
    if (error) warn("Не удалось завершить сеанс. Повторите позже.")
  }

  function clearLocal() {
    clearDeviceCache(id)
    setProfileOverlay(false)
    setTemplates([])
    setUnits("kg")
    if (guest) {
      onResetToAuth()
    } else {
      const fresh = { data: { history: [], measurements: [], approvals: [] }, pending: [] }
      current.current = fresh
      render(fresh)
      void syncRunner.current?.()
    }
  }

  const retrySync = () => {
    void syncRunner.current?.()
  }

  const statusLabel = guest
    ? "На устройстве"
    : syncState === "syncing"
      ? "Синхронизация…"
      : syncState === "error"
        ? "Ошибка синхронизации" + (syncError ? " · " + syncError : "")
        : syncState === "pending" || store.pending.length
          ? "На устройстве · ожидает синхронизации"
          : "Сохранено в аккаунте"

  const props = {
    owner: id,
    units,
    templateFor,
    editTemplate,
    selectedDay: selectedDay ?? today,
    selectDay,
    openMetric: (value: "volume" | "time" | "week", date: string) => {
      if (lockedUntilCalibration) return
      keepProgress(undefined)
      setWeekDate(date)
      positions.current.progress = 0
      showMetric(value)
      go("progress")
    },
    data,
    today,
    plans,
    draft,
    configured,
    lockedUntilCalibration,
    go,
    start,
    report,
    pauseProgram,
    saveStations,
    savePlanOverride,
    reschedulePlan,
    postpone: () => {
      const s = current.current.data.settings
      if (s) patch({ settings: { ...s, remindAfter: add(today, 7) } })
    },
    skipCalibration: () => {
      const s = current.current.data.settings
      if (s) patch({ settings: { ...s, needsCalibration: false, calibrationMode: "gradual" } })
    },
    review:
      configured && profile && !draft && repeatDue(data, today)
        ? repeatPlan(profile, today, data)
        : undefined,
  }

  const needsInitialSync = !guest && !store.synced && !configured && data.history.length === 0
  const view = needsInitialSync
    ? "loading"
    : screen === "active" && !draft
      ? "workouts"
      : screen === "progress" && lockedUntilCalibration
        ? "home"
        : screen === "club" && !friends
          ? "home"
          : screen

  const isFocus = view === "active" || view === "setup" || view === "auth" || view === "loading"
  const w = data.history.find((x) => x.id === result)
  const realStreak = configured && !lockedUntilCalibration ? streak(data, today) : 0

  if (showTour) {
    return (
      <Tour
        onFinish={() => {
          saveTourSeen(id)
          setShowTour(false)
          if (!configured) setScreen("setup")
        }}
      />
    )
  }

  if (view === "auth") {
    return (
      <Auth
        back={() => go("home")}
        backLabel="Назад"
        initialMode="signin"
        onLocalAuth={(nextEmail) => {
          saveLocalAccount(nextEmail)
          go("home")
        }}
      />
    )
  }

  if (launch)
    return (
      <Countdown
        title={launch.plan?.title ?? "Свободная тренировка"}
        cancel={() => countdown(undefined)}
        complete={() => {
          countdown(undefined)
          if (current.current.draft) {
            setConflictPlan({ plan: launch.plan })
            return
          }
          change({
            draft: createWorkout(
              current.current.data,
              today,
              launch.plan,
              launch.light,
              launch.minutes,
            ),
          })
          positions.current.active = 0
          setScreen("active")
        }}
      />
    )

  return (
    <div className={isFocus ? "appFrame focusMode" : "appFrame"}>
      <div>
        {view !== "active" && (
          <header ref={header} className={isFocus ? "simpleHeader" : "appHeader"}>
            <div className="shell top">
              {view === "setup" || view === "home" ? (
                <img className="logo" src="/brand/ironix-logo.svg" alt="IRONIX" />
              ) : view === "workouts" || view === "club" ? (
                <h1>{view === "workouts" ? "Тренировка" : "Друзья"}</h1>
              ) : (
                <button
                  className="circle"
                  onClick={() => {
                    go(view === "report" ? origin : (previous.current.pop() ?? "home"), true)
                  }}
                  aria-label="Назад"
                >
                  <ChevronLeft />
                </button>
              )}
              <div className="headerActions">
                {configured && !lockedUntilCalibration && view === "home" && (
                  <button
                    className="chain"
                    onClick={() => go("progress")}
                    aria-label={"Серия тренировок · " + realStreak}
                  >
                    <Flame fill="currentColor" />
                    {realStreak}
                  </button>
                )}
                {view === "workouts" && (
                  <button
                    className="circle"
                    aria-label="Создать тренировку"
                    onClick={() => editTemplate({ key: "", title: "", items: [] })}
                  >
                    <Plus />
                  </button>
                )}
                <button
                  className="account"
                  aria-label="Открыть профиль"
                  onClick={() => setProfileOverlay(true)}
                >
                  <span className="avatar">
                    {configured && profile?.name ? profile.name[0].toUpperCase() : <UserRound />}
                  </span>
                </button>
              </div>
            </div>
          </header>
        )}

        <main className={view === "active" ? "shell activeMain" : "shell"}>
          {error && (
            <div className="alertBox" role="alert" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}
          {store.recoveryKey && !error && (
            <div className="alertBox" role="alert" style={{ marginBottom: 14 }}>
              Не удалось прочитать прошлую локальную запись. Исходная копия оставлена на устройстве для
              восстановления. Не очищайте хранилище сайта.
            </div>
          )}
          {!guest && view !== "loading" && view !== "active" && syncState === "error" && (
            <div className="syncBanner error" role="status">
              <span>{statusLabel}</span>
              <button className="link" onClick={retrySync}>
                <RefreshCw size={15} />
                Повторить
              </button>
            </div>
          )}
          {!guest && view !== "loading" && view !== "active" && syncState === "pending" && (
            <div className="syncBanner" role="status">
              <span>{statusLabel}</span>
              <button className="link" onClick={retrySync}>
                <RefreshCw size={15} />
                Синхронизировать
              </button>
            </div>
          )}

          <div className="enter" key={view}>
            {view === "loading" && (
              <section className="panel content stack narrow" style={{ marginTop: 24 }}>
                {syncState === "error" ? (
                  <>
                    <h2>Не удалось загрузить профиль</h2>
                    <p role="alert">{syncError || "Проверьте подключение к интернету."}</p>
                    <div className="row wrap">
                      <button className="primary" onClick={retrySync}>
                        <RefreshCw />
                        Повторить
                      </button>
                      <button className="secondary" onClick={logout}>
                        Выйти
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2>Загрузка профиля…</h2>
                    <small>Синхронизируем данные вашего аккаунта.</small>
                  </>
                )}
              </section>
            )}

            {view === "home" && <Home key={today} {...props} hasSetupDraft={!!readSetupDraft(id)} />}
            {view === "workouts" && (
              <Workouts
                {...props}
                plans={generated}
                templates={templates}
                discardDraft={() => change({ draft: undefined })}
                finishDraft={finish}
              />
            )}
            {view === "library" && (
              <>
                <h1 className="libraryHeading">Гайды упражнений</h1>
                <Library data={data} initial={filters} remember={remember} />
              </>
            )}
            {view === "nutrition" && (
              <Nutrition
                date={foodDate ?? today}
                select={selectFoodDate}
                settings={data.settings ?? { profile: starter(today), archive: [], pauses: [] }}
                today={today}
                rows={data.meals ?? []}
                save={(m) => patch({ meals: upsertMeal(current.current.data.meals, m) })}
                setGoals={(nutritionGoals) => {
                  const settings = current.current.data.settings
                  if (settings) patch({ settings: { ...settings, nutritionGoals } })
                }}
              />
            )}
            {view === "plan" && <Plans {...props} />}
            {view === "club" && clubEnabled && <Club data={data} />}
            {view === "setup" && (
              <Setup
                userId={id}
                data={data}
                profile={configured ? profile : undefined}
                today={today}
                save={setup}
                cancel={() => {
                  go("home")
                }}
              />
            )}
            {view === "active" && draft && (
              <Active
                w={draft}
                data={data}
                save={saveDraft}
                saveStations={saveStations}
                finish={finish}
                back={() => go("workouts")}
              />
            )}
            {view === "progress" && (
              <Progress
                metric={metric}
                weekDate={weekDate}
                initial={progressFilters}
                remember={keepProgress}
                {...props}
                measure={(m) => {
                  const curS = current.current.data.settings
                  patch({
                    measurements: measure(m),
                    settings:
                      m.date === today && m.weight && curS && hasConfiguredPlan(current.current.data)
                        ? { ...curS, profile: { ...curS.profile, weight: m.weight } }
                        : curS,
                  })
                }}
              />
            )}
            {view === "report" && w && (
              <Report
                {...props}
                w={w}
                openPlan={() => go("plan")}
                correct={(updated) =>
                  patch({
                    history: current.current.data.history.map((x) =>
                      x.id === updated.id ? updated : x,
                    ),
                  })
                }
                approve={(a) =>
                  patch({
                    approvals: [
                      a,
                      ...current.current.data.approvals.filter(
                        (x) => approvalRecordKey(x) !== approvalRecordKey(a),
                      ),
                    ],
                  })
                }
                back={() => go(origin)}
              />
            )}
          </div>
        </main>

        {!isFocus && (
          <Navigation
            view={view}
            go={go}
            showProgress={!lockedUntilCalibration}
            hasDraft={!!draft}
          />
        )}
      </div>

      {editor && (
        <TemplateEditor
          initial={editor}
          errorMessage={editorError}
          today={today}
          data={data}
          close={() => {
            editTemplate(undefined)
            templateWarning("")
          }}
          remove={() => storeTemplates(templates.filter((t) => t.key !== editor.key))}
          commit={(t) =>
            storeTemplates([
              t,
              ...templates.filter(
                (x) => (!x.date || x.date >= today) && (x.key !== t.key || (!!t.date && !x.date)),
              ),
            ])
          }
        />
      )}

      {profileOverlay && (
        <Modal title="Профиль" close={() => setProfileOverlay(false)}>
          <ProfilePage
            data={data}
            email={email}
            go={(target) => {
              setProfileOverlay(false)
              if (view === "setup" && target !== "setup") {
                const existing = readSetupDraft(id)
                if (existing) saveSetupDraft(id, { ...existing, open: false, updatedAt: Date.now() })
              }
              go(target)
            }}
            pause={pauseProgram}
            logout={logout}
            status={statusLabel}
            syncState={syncState}
            retrySync={retrySync}
            saveStations={saveStations}
            clearLocal={clearLocal}
            inOverlay
            onReturnToSetup={view === "setup" ? () => setProfileOverlay(false) : undefined}
            units={units}
            friends={friends}
            changeUnits={(v) => {
              try {
                saveLocal(id, "units", v)
                setUnits(v)
              } catch {
                warn("Не удалось сохранить единицы измерения.")
              }
            }}
            changeProfile={(p) => {
              const s = current.current.data.settings
              if (s)
                patch({
                  settings: { ...s, profile: p },
                  ...(p.weight !== s.profile.weight
                    ? { measurements: measure({ date: today, weight: p.weight }) }
                    : {}),
                })
            }}
            unblock={(blockedId) => {
              const s = current.current.data.settings
              if (s)
                patch({
                  settings: {
                    ...s,
                    blocked: s.blocked?.filter((x) => x !== blockedId),
                  },
                })
            }}
          />
        </Modal>
      )}

      {conflictPlan && draft && (
        <Modal title="Есть незавершённая тренировка" close={() => setConflictPlan(null)}>
          <p>
            Сейчас открыто занятие «{draft.title}» (подходов записано: {total(draft).sets}). Выберите,
            что сделать перед стартом новой тренировки.
          </p>
          <button
            className="primary"
            onClick={() => {
              setConflictPlan(null)
              go("active")
            }}
          >
            Продолжить «{draft.title}»
          </button>
          {total(draft).sets > 0 && (
            <button className="secondary" onClick={() => finishAndStartNext(conflictPlan.plan)}>
              Сохранить текущую и начать новую
            </button>
          )}
          <button className="outline danger" onClick={() => discardAndStartNext(conflictPlan.plan)}>
            Удалить черновик и начать новую
          </button>
        </Modal>
      )}

      {prep && (
        <PreWorkoutModal
          plan={prep.plan}
          data={data}
          today={today}
          close={() => setPrep(null)}
          onStart={begin}
          onRestDay={() => {
            const s = current.current.data.settings
            if (s && !isPaused(s, today))
              patch({
                settings: {
                  ...s,
                  restDays: [...(s.restDays ?? []), today],
                },
              })
            setPrep(null)
            go("home")
          }}
        />
      )}
    </div>
  )
}
