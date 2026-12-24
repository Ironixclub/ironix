import { catalog, bodyweight } from "./catalog"
import type { MealRecord } from "./nutrition"
import { snapshotSchema, validRecord } from "./validation"
import { approvalRecordKey } from "./training"
import { buildMonthlyPlanSnapshot } from "./stats"
import { createClient } from "@supabase/supabase-js"
import { z } from "zod"
import {
  empty,
  hasConfiguredPlan,
  isoInTimezone,
  localTimezone,
  profileSchema,
  type Data,
  type Profile,
  type Workout,
} from "./model"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const cloud =
  url && key && URL.canParse(url) && /^https?:\/\//i.test(url) ? createClient(url, key) : null

type EntryMap = Record<string, object>

export interface Store {
  data: Data
  draft?: Workout
  pending: string[]
  synced?: boolean
  recoveryKey?: string
  dirtyRevision?: number
  draftDirty?: boolean
  draftCleared?: boolean
  setupDraftDirty?: boolean
  prefsDirty?: boolean
  planDirty?: boolean
  lastSyncedAt?: string
  activePlanVersion?: number
}

export class SyncError extends Error {
  constructor(
    public kind: "auth" | "network" | "server" | "invalid",
    message: string,
    public status?: number,
  ) {
    super(message)
    this.name = "SyncError"
  }
}

export function entries(data: Data): EntryMap {
  const map: EntryMap = {}
  if (data.settings) map.settings = data.settings
  for (const m of data.meals ?? []) map["meal:" + m.id] = m
  for (const w of data.history) map["workout:" + w.id] = w
  for (const m of data.measurements) {
    const k = "measurement:" + m.date
    map[k] = map[k] ? { ...m, ...map[k] } : m
  }
  for (const a of data.approvals) map[approvalRecordKey(a)] = a
  return map
}

export function parseEntries(map: EntryMap): Data {
  const data = empty()
  for (const [k, v] of Object.entries(map)) {
    if (k.startsWith("meal:")) (data.meals ??= []).push(v as MealRecord)
    if (k === "settings") data.settings = v as Data["settings"]
    if (k.startsWith("workout:")) data.history.push(v as Workout)
    if (k.startsWith("measurement:")) data.measurements.push(v as Data["measurements"][number])
    if (k.startsWith("approval:")) data.approvals.push(v as Data["approvals"][number])
  }
  data.history.sort((a, b) => b.started - a.started)
  data.measurements.sort((a, b) => b.date.localeCompare(a.date))
  return data
}

const storageKey = (id: string) => "ironix-v1:" + id
const setupDraftKey = (id: string) => "ironix-v1:" + id + ":setup-draft"
const GUEST_CHOICE_KEY = "ironix-v1:guest-choice"
const LOCAL_ACCOUNT_KEY = "ironix-v1:local-account"
const tourKey = (id: string) => "ironix-v1:" + id + ":tour-seen"

const setupDraftSchema = z.object({
  step: z.number().int().min(0).max(8),
  profile: profileSchema.extend({
    name: z.string().max(35),
    age: z.number().nonnegative(),
    height: z.number().nonnegative(),
    weight: z.number().nonnegative(),
    days: z.array(z.number().int().min(0).max(6)).max(7),
    gear: z.array(z.number().int().nonnegative()),
  }),
  rawFields: z.object({
    age: z.string(),
    height: z.string(),
    weight: z.string(),
    bodyFat: z.string().optional(),
  }),
  open: z.boolean(),
  updatedAt: z.number().nonnegative(),
})

export type SetupDraft = {
  step: number
  profile: Profile
  rawFields: { age: string; height: string; weight: string; bodyFat?: string }
  open: boolean
  updatedAt: number
}

export function readSetupDraft(id: string): SetupDraft | null {
  try {
    const raw = localStorage.getItem(setupDraftKey(id))
    if (!raw) return null
    const parsed = setupDraftSchema.safeParse(JSON.parse(raw))
    return parsed.success ? (parsed.data as SetupDraft) : null
  } catch {
    return null
  }
}

export function saveSetupDraft(
  id: string,
  draft: Omit<SetupDraft, "updatedAt"> & { updatedAt?: number },
): void {
  try {
    localStorage.setItem(
      setupDraftKey(id),
      JSON.stringify({ ...draft, updatedAt: draft.updatedAt ?? Date.now() }),
    )
  } catch {
    /* ignore inaccessible storage */
  }
}

export function clearSetupDraft(id: string): void {
  try {
    localStorage.removeItem(setupDraftKey(id))
  } catch {
    /* ignore inaccessible storage */
  }
}

export function decodeSnapshot(raw: string, _id?: string): Store | null {
  void _id
  try {
    const s: Store = JSON.parse(raw)
    if (!snapshotSchema.safeParse(s).success) return null
    delete s.recoveryKey
    return s
  } catch {
    return null
  }
}

export function hasGuestChoice(): boolean {
  try {
    if (localStorage.getItem(GUEST_CHOICE_KEY) === "1") return true
    const raw = localStorage.getItem(storageKey("guest"))
    if (!raw) return false
    const snapshot = decodeSnapshot(raw)
    if (!snapshot) return true
    return (
      hasConfiguredPlan(snapshot.data) ||
      snapshot.data.history.length > 0 ||
      snapshot.data.measurements.length > 0 ||
      (snapshot.data.meals?.length ?? 0) > 0 ||
      !!snapshot.draft
    )
  } catch {
    return false
  }
}

export function setGuestChoice(on: boolean) {
  try {
    if (on) localStorage.setItem(GUEST_CHOICE_KEY, "1")
    else localStorage.removeItem(GUEST_CHOICE_KEY)
  } catch {
    /* ignore inaccessible storage */
  }
}

export function readLocalAccount(): { email: string } | null {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNT_KEY)
    if (!raw) return null
    const parsed = z.object({ email: z.string().email() }).safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function saveLocalAccount(email: string) {
  try {
    localStorage.setItem(LOCAL_ACCOUNT_KEY, JSON.stringify({ email: email.trim().toLowerCase() }))
    localStorage.setItem(GUEST_CHOICE_KEY, "1")
  } catch {
    /* ignore inaccessible storage */
  }
}

export function readTourSeen(id: string): boolean {
  try {
    return localStorage.getItem(tourKey(id)) === "1"
  } catch {
    return false
  }
}

export function saveTourSeen(id: string) {
  try {
    localStorage.setItem(tourKey(id), "1")
  } catch {
    /* ignore inaccessible storage */
  }
}

export function clearDeviceCache(id: string) {
  try {
    localStorage.removeItem(storageKey(id))
    for (const key of ["tiles", "templates", "units"])
      localStorage.removeItem(storageKey(id) + ":fitness-1:" + key)
    localStorage.removeItem(setupDraftKey(id))
    localStorage.removeItem(tourKey(id))
    if (id === "guest") {
      localStorage.removeItem(GUEST_CHOICE_KEY)
      localStorage.removeItem(LOCAL_ACCOUNT_KEY)
    }
  } catch {
    /* ignore inaccessible storage */
  }
}

export function read(id: string, _today?: string): Store {
  void _today
  let raw: string | null = null
  try {
    raw = localStorage.getItem(storageKey(id))
  } catch {
    /* commit reports inaccessible storage */
  }
  const snapshot = raw === null ? null : decodeSnapshot(raw)
  if (snapshot) return snapshot
  return {
    data: empty(),
    pending: [],
    recoveryKey: raw === null ? undefined : storageKey(id) + ":backup:" + Date.now(),
  }
}

export function save(id: string, s: Store) {
  const { recoveryKey, ...snapshot } = s
  const key = storageKey(id)
  if (recoveryKey && !localStorage.getItem(recoveryKey)) {
    const original = localStorage.getItem(key)
    if (original !== null) localStorage.setItem(recoveryKey, original)
  }
  localStorage.setItem(key, JSON.stringify(snapshot))
}

export function update(prev: Store, next: Store, id: string): Store {
  if (id === "guest") return next
  const dataChanged = prev.data !== next.data
  const before = dataChanged ? entries(prev.data) : null
  const after = dataChanged ? entries(next.data) : null
  const changed =
    before && after ? Object.keys(after).filter((k) => before[k] !== after[k]) : []
  const draftChanged = prev.draft !== next.draft
  const draftDirty = draftChanged ? !!next.draft : prev.draftDirty
  const draftCleared = draftChanged ? !next.draft && !!prev.draft : prev.draftCleared
  const planDirty =
    changed.some((k) => k === "settings" || k.startsWith("workout:") || k.startsWith("approval:")) ||
    prev.planDirty
  const anyDirty =
    changed.length > 0 ||
    draftChanged ||
    Boolean(next.setupDraftDirty && !prev.setupDraftDirty) ||
    Boolean(next.prefsDirty && !prev.prefsDirty) ||
    Boolean(next.planDirty && !prev.planDirty)

  if (!anyDirty && prev.pending === next.pending) return next
  return {
    ...next,
    pending: [...new Set([...prev.pending, ...changed])],
    draftDirty,
    draftCleared,
    planDirty,
    dirtyRevision: (prev.dirtyRevision ?? 0) + (anyDirty ? 1 : 0),
  }
}

export function hasPendingChanges(s: Store): boolean {
  return Boolean(
    s.pending.length ||
      s.draftDirty ||
      s.draftCleared ||
      s.setupDraftDirty ||
      s.prefsDirty ||
      s.planDirty,
  )
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms))
}

async function postSyncOnce(token: string, body: string): Promise<Response> {
  try {
    return await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body,
    })
  } catch {
    throw new SyncError("network", "Нет связи с сервером")
  }
}

async function postSyncWithRetry(token: string, body: string): Promise<Response> {
  const delays = [0, 350, 900]
  let lastErr: unknown
  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt] > 0) await sleep(delays[attempt])
    try {
      const res = await postSyncOnce(token, body)
      if ([502, 503, 504, 429].includes(res.status) && attempt < delays.length - 1) {
        continue
      }
      return res
    } catch (err) {
      lastErr = err
      if (attempt < delays.length - 1) continue
    }
  }
  throw lastErr instanceof SyncError ? lastErr : new SyncError("network", "Нет связи с сервером")
}

export type HydratedPreferences = {
  units: "kg" | "t"
  tiles: Tile[]
  templates: Template[]
  tourSeen: boolean
  timezone: string
}

export type SyncCallbacks = {
  onHydratePreferences?: (prefs: HydratedPreferences) => void
  onHydrateSetupDraft?: (draft: SetupDraft | null) => void
  calculationSource?: "onboarding" | "calibration" | "manual_edit" | "recalibration" | "algorithm"
}

type V2SyncResponse = {
  ok: true
  syncedAt: string
  activePlanVersion?: number
  data: Data
  draft: Workout | null
  setupDraft: SetupDraft | null
  preferences: HydratedPreferences
}

function isV2Response(value: unknown): value is V2SyncResponse {
  return Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      (value as Record<string, unknown>).ok === true &&
      typeof (value as Record<string, unknown>).data === "object",
  )
}

export async function sync(
  id: string,
  s: Store,
  get: () => Store,
  callbacks?: SyncCallbacks,
): Promise<Store> {
  if (!cloud || id === "guest") return s
  const sentRevision = s.dirtyRevision ?? 0
  const map = entries(s.data)
  const {
    data: { session },
  } = await cloud.auth.getSession()
  if (!session || session.user.id !== id) throw new SyncError("auth", "Сеанс недоступен", 401)

  const tz = s.data.settings?.profile.timezone ?? localTimezone()
  const today = isoInTimezone(new Date(), tz)
  const pendingSet = new Set(s.pending)

  const changedWorkouts = s.data.history.filter((w) => pendingSet.has("workout:" + w.id))
  const changedMeasurements = s.data.measurements.filter((m) =>
    pendingSet.has("measurement:" + m.date),
  )
  const changedApprovals = s.data.approvals.filter((a) => pendingSet.has(approvalRecordKey(a)))
  const changedMeals = (s.data.meals ?? []).filter((m) => pendingSet.has("meal:" + m.id))

  const shouldSendPlan = Boolean(
    hasConfiguredPlan(s.data) && (s.planDirty || (!s.activePlanVersion && !s.synced)),
  )
  const planSnapshot = shouldSendPlan
    ? buildMonthlyPlanSnapshot(s.data, today, callbacks?.calculationSource ?? "algorithm")
    : undefined

  const setupDraftPayload = s.setupDraftDirty ? readSetupDraft(id) : undefined
  const prefsPayload = s.prefsDirty
    ? {
        units: readUnits(id),
        tiles: readTiles(id),
        templates: readTemplates(id),
        tourSeen: readTourSeen(id),
        timezone: tz,
      }
    : undefined

  const body = JSON.stringify({
    version: 2,
    owner: id,
    today,
    timezone: tz,
    ...(pendingSet.has("settings") && s.data.settings ? { settings: s.data.settings } : {}),
    ...(changedWorkouts.length ? { workouts: changedWorkouts } : {}),
    ...(s.draftCleared && !s.draft
      ? { draft: null }
      : s.draftDirty && s.draft
        ? { draft: s.draft }
        : {}),
    ...(changedMeasurements.length ? { measurements: changedMeasurements } : {}),
    ...(changedApprovals.length ? { approvals: changedApprovals } : {}),
    ...(changedMeals.length ? { meals: changedMeals } : {}),
    ...(s.setupDraftDirty ? { setupDraft: setupDraftPayload } : {}),
    ...(prefsPayload ? { preferences: prefsPayload } : {}),
    ...(planSnapshot ? { planSnapshot } : {}),
    // Include legacy rows only for backward compatibility with older mocked sync servers
    rows: s.pending.map((k) => ({ key: k, payload: map[k] })).filter((r) => r.payload !== undefined),
  })

  let res = await postSyncWithRetry(session.access_token, body)
  if (res.status === 401) {
    const refreshed = await cloud.auth.refreshSession()
    if (!refreshed.data.session || refreshed.data.session.user.id !== id) {
      throw new SyncError("auth", "Нужно снова войти в аккаунт", 401)
    }
    res = await postSyncWithRetry(refreshed.data.session.access_token, body)
  }
  if (res.status === 401 || res.status === 403)
    throw new SyncError("auth", "Доступ к аккаунту отклонён", res.status)
  if (!res.ok)
    throw new SyncError("server", "Сервер синхронизации временно недоступен", res.status)

  const json: unknown = await res.json().catch(() => {
    throw new SyncError("invalid", "Некорректный ответ сервера")
  })

  const current = get()
  const hadNewerLocalChanges = (current.dirtyRevision ?? 0) > sentRevision

  if (isV2Response(json)) {
    if (!hadNewerLocalChanges) {
      callbacks?.onHydratePreferences?.(json.preferences)
      callbacks?.onHydrateSetupDraft?.(json.setupDraft)
      return {
        ...current,
        data: json.data,
        draft: json.draft ?? undefined,
        pending: [],
        draftDirty: false,
        draftCleared: false,
        setupDraftDirty: false,
        prefsDirty: false,
        planDirty: false,
        synced: true,
        lastSyncedAt: json.syncedAt,
        activePlanVersion: json.activePlanVersion,
      }
    }

    // Newer local edits occurred while sync was in-flight: preserve local mutations and re-sync.
    const latest = entries(current.data)
    const remainingPending = current.pending.filter(
      (k) => !s.pending.includes(k) || latest[k] !== map[k],
    )
    const mergedMap = entries(json.data)
    for (const k of remainingPending) {
      if (latest[k]) {
        mergedMap[k] = k.startsWith("measurement:")
          ? { ...mergedMap[k], ...latest[k] }
          : latest[k]
      }
    }
    return {
      ...current,
      data: parseEntries(mergedMap),
      pending: remainingPending,
      synced: true,
      lastSyncedAt: json.syncedAt,
      activePlanVersion: json.activePlanVersion,
    }
  }

  // Legacy EntryMap response compatibility
  const remote = json as EntryMap
  if (
    !remote ||
    typeof remote !== "object" ||
    Array.isArray(remote) ||
    Object.entries(remote).some(([k, value]) => !validRecord(k, value))
  )
    throw new SyncError("invalid", "Некорректный снимок данных")
  const latest = entries(current.data)
  const pending = current.pending.filter((k) => !s.pending.includes(k) || latest[k] !== map[k])
  for (const k of pending)
    remote[k] = k.startsWith("measurement:") ? { ...remote[k], ...latest[k] } : latest[k]
  return {
    ...current,
    data: parseEntries(remote),
    pending,
    draftDirty: false,
    draftCleared: false,
    setupDraftDirty: false,
    prefsDirty: false,
    planDirty: false,
    synced: true,
    lastSyncedAt: new Date().toISOString(),
  }
}

// Device-first preferences (also synced to user_profiles / workout_templates when authenticated).
export const defaultTiles = ["rings", "volume", "time", "history"] as const
export const tileNames = {
  rings: "За неделю",
  volume: "Объём",
  time: "Время",
  history: "Занятия",
  streak: "Серия",
  sets: "Подходы",
}
export type Tile = keyof typeof tileNames
const layoutSchema = z
  .array(z.enum(Object.keys(tileNames) as Tile[]))
  .refine((a) => new Set(a).size === a.length)
export function readTiles(id: string): Tile[] {
  return readLocal(id, "tiles", layoutSchema) ?? [...defaultTiles]
}
function readLocal<T>(id: string, key: string, schema: z.ZodType<T>) {
  try {
    const text = localStorage.getItem(storageKey(id) + ":fitness-1:" + key)
    if (text) return schema.parse(JSON.parse(text))
  } catch {
    return undefined
  }
}
export function saveLocal(id: string, key: "tiles" | "templates" | "units", value: unknown) {
  localStorage.setItem(storageKey(id) + ":fitness-1:" + key, JSON.stringify(value))
}
export function readUnits(id: string) {
  return readLocal(id, "units", z.enum(["kg", "t"])) ?? "kg"
}

const itemSchema = z
  .object({
    id: z.enum(catalog.map((e) => e.id)),
    sets: z.number().int().min(1).max(12),
    rest: z.number().int().min(0).max(900),
    reps: z.number().int().min(1).max(999).optional(),
    kg: z.number().min(0).max(1500).optional(),
    stationId: z.string().optional(),
  })
  .refine((x) => x.kg !== 0 || bodyweight(x.id))
export const templateSchema = z.object({
  key: z.string(),
  title: z.string().trim().min(1).max(60),
  items: z
    .array(itemSchema)
    .min(1)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
  date: z.iso.date().optional(),
})
export type Template = z.infer<typeof templateSchema>
export function readTemplates(id: string) {
  return readLocal(id, "templates", z.array(templateSchema)) ?? []
}
