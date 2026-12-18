import type { MealRecord } from "./nutrition"
import { snapshotSchema, validRecord } from "./validation"
import { createClient } from "@supabase/supabase-js"
import { empty, starter, type Data, type Workout } from "./model"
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
  for (const a of data.approvals) map["approval:" + a.exercise] = a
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
export function decodeSnapshot(raw: string, id: string): Store | null {
  try {
    const s: Store = JSON.parse(raw)
    if (!snapshotSchema.safeParse(s).success || (id === "guest" && !s.data.settings)) return null
    delete s.recoveryKey
    return s
  } catch {
    return null
  }
}
export function read(id: string, today: string): Store {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(storageKey(id))
  } catch {
    /* commit reports inaccessible storage */
  }
  const snapshot = raw === null ? null : decodeSnapshot(raw, id)
  if (snapshot) return snapshot
  const data = empty()
  if (id === "guest") data.settings = { profile: starter(today), pauses: [], archive: [] }
  return {
    data,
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
  if (id === "guest" || prev.data === next.data) return next
  const before = entries(prev.data),
    after = entries(next.data)
  const changed = Object.keys(after).filter((k) => before[k] !== after[k])
  return { ...next, pending: [...new Set([...prev.pending, ...changed])] }
}
export async function sync(id: string, s: Store, get: () => Store) {
  if (!cloud || id === "guest") return s
  const map = entries(s.data)
  const {
    data: { session },
  } = await cloud.auth.getSession()
  if (!session || session.user.id !== id) throw Error("Session unavailable")
  const res = await fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify({
      owner: id,
      includeMeals: true,
      rows: s.pending.map((key) => ({ key, payload: map[key] })),
    }),
  })
  if (!res.ok) throw Error("Sync unavailable")
  const remote: EntryMap = await res.json()
  if (
    !remote ||
    typeof remote !== "object" ||
    Array.isArray(remote) ||
    Object.entries(remote).some(([key, value]) => !validRecord(key, value))
  )
    throw Error("Invalid remote snapshot")
  const current = get(),
    latest = entries(current.data)
  const pending = current.pending.filter((k) => !s.pending.includes(k) || latest[k] !== map[k])
  for (const key of pending)
    remote[key] = key.startsWith("measurement:") ? { ...remote[key], ...latest[key] } : latest[key]
  return { ...current, data: parseEntries(remote), pending, synced: true }
}
