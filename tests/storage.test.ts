import { empty, starter, mergeMeasurement, parseMeasurement } from "../lib/model"
import { createWorkout, movement } from "../lib/training"
import { calibration, calibrationStatus, target } from "../lib/program"
import { validRecord } from "../lib/validation"
import { test } from "node:test"
import assert from "node:assert/strict"
import {
  decodeSnapshot,
  read,
  save,
  hasGuestChoice,
  setGuestChoice,
  clearDeviceCache,
  entries,
  readSetupDraft,
  saveLocal,
  readTiles,
  readTemplates,
  readUnits,
  saveSetupDraft,
  clearSetupDraft,
  update,
  hasPendingChanges,
} from "../lib/storage"
import { approvalRecordKey } from "../lib/training"

test("unreadable guest state is backed up before a fresh start without fabricating starter profile", () => {
  const key = "ironix-v1:guest"
  const raw = '{"data":'
  const values = new Map([[key, raw]])
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    },
  })
  try {
    const clean = read("fresh-user", "2026-12-16")
    assert.equal(clean.data.settings, undefined)
    assert.equal(hasGuestChoice(), true)
    setGuestChoice(true)
    assert.equal(hasGuestChoice(), true)
    const fresh = read("guest", "2026-12-16")
    assert.ok(fresh.recoveryKey)
    assert.equal(fresh.data.settings, undefined)
    assert.equal(values.get(key), raw)
    save("guest", fresh)
    save("guest", fresh)
    assert.equal(values.get(fresh.recoveryKey), raw)
    assert.equal(read("guest", "2026-12-17").recoveryKey, undefined)
    assert.equal(decodeSnapshot("{}", "guest"), null)
    clearDeviceCache("guest")
    assert.equal(hasGuestChoice(), false)
    assert.equal(read("guest", "2026-12-17").data.settings, undefined)
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
    else Reflect.deleteProperty(globalThis, "localStorage")
  }
})

test("station-scoped approval keys stay compatible with database constraint", () => {
  const legacy = { workout: "w1", exercise: "bench", kg: 50 }
  assert.equal(approvalRecordKey(legacy), "approval:bench")
  assert.ok(validRecord("approval:bench", legacy))

  const scoped = {
    workout: "w2",
    exercise: "bench",
    kg: 52.5,
    stationId: "st-4",
    loadMode: "machine_stack" as const,
  }
  const scopedKey = approvalRecordKey(scoped)
  assert.equal(scopedKey, "approval:bench--st-4--machine-stack")
  assert.match(scopedKey, /^approval:[0-9a-zA-Z-]+$/)
  assert.ok(validRecord(scopedKey, scoped))
  assert.equal(validRecord("approval:bench", scoped), false)

  const data = { ...empty(), approvals: [legacy, scoped] }
  const map = entries(data)
  assert.equal(Object.keys(map).length, 2)
  assert.deepEqual(map["approval:bench"], legacy)
  assert.deepEqual(map[scopedKey], scoped)
})

test("guest alpha drafts allow partial entry and reject malformed completed sets", () => {
  const today = "2026-12-16"
  const profile = starter(today)
  const data = { ...empty(), settings: { profile, archive: [], pauses: [] } }
  const draft = createWorkout(data, today)
  const move = movement(data, "bench", target(profile))
  draft.items = [move]
  move.sets[0].kg = "12,"
  const decode = () => decodeSnapshot(JSON.stringify({ data, draft, pending: [] }), "guest")
  assert.deepEqual(decode()?.draft?.items, [move])
  move.sets[0].done = true
  assert.equal(decode(), null)
  Object.assign(move.sets[0], { kg: "12,5", reps: "8" })
  assert.ok(decode())
  assert.equal(validRecord("workout:" + draft.id, draft), false)
  draft.end = Date.now()
  assert.ok(validRecord("workout:" + draft.id, draft))
  assert.equal(validRecord("workout:other", draft), false)
  move.id = "missing"
  assert.equal(decode(), null)
  assert.equal(validRecord("workout:" + draft.id, draft), false)
})

test("local snapshots and sync validate new fields without changing old profile choices", () => {
  const date = "2026-12-17"
  const profile = {
    ...starter(date),
    name: "Тест",
    age: 28,
    height: 172,
    weight: 70,
    goal: 5,
    style: "groups" as const,
    gear: [15, 32],
    regions: ["Колено" as const],
    elbow: true,
    focus: ["chest" as const],
    otherGear: "Скамья",
  }
  const settings = {
    profile,
    archive: [],
    pauses: [],
    restDays: [date],
    remindAfter: date,
    blocked: ["bench"],
  }
  const data = { ...empty(), settings }
  const m = movement(data, "seated-leg-curl", target(profile))
  m.kgStep = 1.25
  Object.assign(m.sets[0], { kg: "12,5", reps: "10", done: true, warmup: true })
  const draft = { ...createWorkout(data, date), calibration: true, repeat: true, items: [m] }
  const raw = JSON.stringify({ data, draft, pending: [] })
  const saved = decodeSnapshot(raw, "guest")
  assert.deepEqual(saved?.data.settings, settings)
  assert.deepEqual(saved?.draft?.items, [m])
  assert.ok(validRecord("settings", settings))
  assert.ok(validRecord("workout:" + draft.id, { ...draft, end: Date.now() }))
  assert.equal(decodeSnapshot(raw.replace('"warmup":true', '"warmup":"true"'), "guest"), null)
  assert.equal(
    validRecord("settings", { ...settings, profile: { ...profile, regions: ["chest"] } }),
    false,
  )
  assert.equal(validRecord("workout:" + draft.id, { ...draft, end: Date.now(), light: "false" }), false)
})

test("draft saves the exact plan and partial input separately, legacy records need neither", () => {
  const date = "2026-12-16",
    profile = starter(date)
  const data = { ...empty(), settings: { profile, archive: [], pauses: [] } }
  const m = movement(data, "bench", target(profile))
  const draft = {
    ...createWorkout(data, date),
    items: [m],
    entry: { id: "bench", index: 0, kg: "12,", reps: "8" },
  }
  const decode = () => decodeSnapshot(JSON.stringify({ data, draft, pending: [] }), "guest")
  assert.deepEqual(decode()?.draft?.entry, draft.entry)
  assert.deepEqual(decode()?.draft?.items[0].plan, m.plan)
  assert.equal(decode()?.draft?.items[0].sets[0].done, false)
  m.plan![0].reps = 0
  assert.equal(decode(), null)
  assert.equal(
    validRecord("workout:" + draft.id, { ...draft, end: Date.now(), entry: undefined }),
    false,
  )
  delete m.plan
  m.sets.forEach((s) => delete s.slot)
  const old = { ...draft, entry: undefined }
  assert.deepEqual(
    decodeSnapshot(JSON.stringify({ data, draft: old, pending: [] }), "guest")?.draft?.items,
    [m],
  )
})

test("daily measurements preserve existing fields, percentages and legacy profiles", () => {
  const date = "2026-12-17",
    profile = { ...starter(date), elbow: true, regions: ["Колено" as const] }
  const data = {
    ...empty(),
    settings: { profile, archive: [], pauses: [] },
    measurements: [{ date, weight: 80, hip: 90 }],
  }
  const load = () => decodeSnapshot(JSON.stringify({ data, pending: [] }), "guest")!
  assert.deepEqual(load().data.settings!.profile, profile)
  for (const v of ["18,25", "18.25"]) assert.equal(parseMeasurement("bodyFat", v), 18.25)
  for (const v of ["0", "-1", "100", "0,", "1e1", "", "12..5"])
    assert.equal(parseMeasurement("bodyFat", v), undefined)
  let rows = mergeMeasurement(data.measurements, { date, bodyFat: 18.25 })
  rows = mergeMeasurement(rows, { date, weight: 81 })
  rows = mergeMeasurement(rows, { date, bodyFat: 18.5, weight: undefined })
  rows = mergeMeasurement(rows, { date: "2026-12-16", chest: 99 })
  assert.deepEqual(rows[0], { date, weight: 81, hip: 90, bodyFat: 18.5 })
  assert.equal(rows.length, 2)
  assert.ok(validRecord("measurement:" + date, rows[0]))
  assert.ok(!validRecord("measurement:" + date, { date, bodyFat: 100 }))
  assert.deepEqual(
    decodeSnapshot(JSON.stringify({ data: { ...data, measurements: rows }, pending: [] }), "guest")!
      .data.measurements,
    rows,
  )
})

test("setup draft is stored separately per user and cleared only on explicit reset or cache clear", () => {
  const values = new Map<string, string>()
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    },
  })
  try {
    const today = "2026-12-19"
    const guestDraft = {
      step: 2,
      profile: { ...starter(today), name: "Гость-черновик", age: 25, height: 175, weight: 70 },
      rawFields: { age: "25", height: "175", weight: "70" },
      open: true,
      updatedAt: 1000,
    }
    const userADraft = {
      step: 4,
      profile: { ...starter(today), name: "Аккаунт A", age: 30, height: 182, weight: 80 },
      rawFields: { age: "30", height: "182", weight: "80" },
      open: false,
      updatedAt: 2000,
    }
    saveSetupDraft("guest", guestDraft)
    saveSetupDraft("user-a", userADraft)

    // Saved plan store remains untouched by setup draft
    assert.equal(values.get("ironix-v1:guest"), undefined)
    assert.equal(values.get("ironix-v1:user-a"), undefined)
    assert.deepEqual(readSetupDraft("guest"), guestDraft)
    assert.deepEqual(readSetupDraft("user-a"), userADraft)
    assert.equal(readSetupDraft("user-b"), null)

    // Explicit clear removes only targeted user's setup draft
    clearSetupDraft("guest")
    assert.equal(readSetupDraft("guest"), null)
    assert.deepEqual(readSetupDraft("user-a"), userADraft)

    // clearDeviceCache also cleans setup draft for that account
    clearDeviceCache("user-a")
    assert.equal(readSetupDraft("user-a"), null)

    // Corrupt draft safely yields null
    values.set("ironix-v1:guest:setup-draft", "{broken")
    assert.equal(readSetupDraft("guest"), null)
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
    else Reflect.deleteProperty(globalThis, "localStorage")
  }
})

test("legacy meals, owner isolation, optional references and template preferences round-trip", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    },
  })
  try {
    const date = "2026-12-17"
    const profile = { ...starter(date), name: "Тест", age: 31, weight: 70, height: 170, elbow: true }
    const meal = {
      id: crypto.randomUUID(),
      name: "Каша",
      time: "09:15",
      date,
      unit: "g" as const,
      amount: 113,
      values: { protein: 10.25 },
      per100: true,
      ingredients: [],
      created: 1,
      updated: 1,
      estimate: false,
    }
    const data = { ...empty(), settings: { profile, archive: [], pauses: [] }, meals: [meal] }
    const legacy = { data, pending: [] }
    const template = { key: "a", title: "Тест", items: [{ id: "bench", sets: 3, rest: 90 }] }
    for (const owner of ["guest", "test-a"]) {
      save(owner, legacy)
      saveLocal(owner, "templates", [template])
      saveLocal(owner, "tiles", ["volume", "sets"])
      saveLocal(owner, "units", "t")
      assert.deepEqual(read(owner, date).data, data)
      assert.deepEqual(readTemplates(owner), [template])
      assert.deepEqual(readTiles(owner), ["volume", "sets"])
      assert.equal(readUnits(owner), "t")
    }
    assert.deepEqual(readTemplates("test-b"), [])
    assert.equal(read("test-b", date).data.meals, undefined)
    assert.equal(readUnits("test-b"), "kg")
    const changed = { ...data.settings, profile: { ...profile, sex: "male", buildView: "m1" } }
    assert.ok(validRecord("settings", changed))
    assert.ok(!validRecord("settings", { ...changed, profile: { ...changed.profile, sex: "other" } }))
    assert.ok(validRecord("meal:" + meal.id, meal))
    assert.deepEqual(
      decodeSnapshot(JSON.stringify({ ...legacy, data: { ...data, settings: changed } }))?.data
        .settings,
      changed,
    )
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
    else Reflect.deleteProperty(globalThis, "localStorage")
  }
})

test("update tracks draftDirty, draftCleared, planDirty, and dirtyRevision for cloud users", () => {
  const today = "2026-12-24"
  const profile = { ...starter(today), name: "Атлет", age: 28, height: 175, weight: 72 }
  const baseData = { ...empty(), settings: { profile, archive: [], pauses: [] } }
  const s0 = { data: empty(), pending: [] as string[] }

  const s1 = update(s0, { ...s0, data: baseData }, "user-1")
  assert.equal(s1.dirtyRevision, 1)
  assert.equal(s1.planDirty, true)
  assert.ok(s1.pending.includes("settings"))
  assert.equal(hasPendingChanges(s1), true)

  const draft = createWorkout(baseData, today)
  const s2 = update(s1, { ...s1, draft }, "user-1")
  assert.equal(s2.dirtyRevision, 2)
  assert.equal(s2.draftDirty, true)
  assert.equal(s2.draftCleared, false)

  const s3 = update(s2, { ...s2, draft: undefined }, "user-1")
  assert.equal(s3.dirtyRevision, 3)
  assert.equal(s3.draftDirty, false)
  assert.equal(s3.draftCleared, true)

  // Guest mode never queues cloud sync flags
  const g1 = update(s0, { ...s0, data: baseData, draft }, "guest")
  assert.equal(g1.dirtyRevision, undefined)
  assert.equal(hasPendingChanges(g1), false)
})

test("calibration part 1 completion unlocks part 2 without marking calibration fully complete", () => {
  const today = "2026-12-26"
  const profile = { ...starter(today), name: "Алексей", age: 28, height: 178, weight: 76, days: [0, 2, 4] }
  const data0 = {
    ...empty(),
    settings: {
      profile,
      archive: [],
      pauses: [],
      needsCalibration: true,
      calibrationMode: "dedicated" as const,
    },
  }
  const st0 = calibrationStatus(data0, today)
  assert.equal(st0.part1Done, false)
  assert.equal(st0.nextPart, 1)
  assert.equal(st0.readyForPlan, false)

  const plan1 = calibration(profile, today, data0)
  const cal1 = {
    ...createWorkout(data0, today, plan1),
    calibration: true,
    calibrationPart: 1 as const,
    end: Date.now(),
  }
  const data1 = { ...data0, history: [cal1] }
  const st1 = calibrationStatus(data1, today)
  assert.equal(st1.part1Done, true)
  assert.equal(st1.part2Done, false)
  assert.equal(st1.part2Required, true)
  assert.equal(st1.nextPart, 2)
  assert.equal(st1.readyForPlan, false)
})
