import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import sharp from "sharp"
import { catalog } from "../lib/catalog"
import { empty, starter, type Plan, type Data } from "../lib/model"
import { target, generate } from "../lib/program"
import {
  createWorkout,
  elapsedSetMs,
  nextSetOffset,
  elapsedWorkoutMs,
  pauseWorkout,
  resumeWorkout,
  total,
} from "../lib/training"
import {
  clearDeviceCache,
  readTiles,
  readTemplates,
  defaultTiles,
  saveLocal,
  decodeSnapshot,
  templateSchema,
} from "../lib/storage"
import manifest from "../public/fitness/manifest.json"

const day = "2026-12-19"
const profile = {
  ...starter(day),
  name: "Тест",
  age: 30,
  height: 180,
  weight: 70,
  style: "split" as const,
}
const fixture = (): Data => ({ ...empty(), settings: { profile, archive: [], pauses: [] } })
const custom = (): Plan => ({
  date: day,
  title: "Жим",
  unscheduled: true,
  minutes: 22,
  target: target(profile),
  ids: ["bench", "push"],
  custom: [
    { id: "bench", sets: 3, reps: 9, kg: 42.5, rest: 75 },
    { id: "push", sets: 2, reps: 8, kg: 0, rest: 0 },
  ],
})

test("Fitness glyphs cover the catalogue, decode, differ visually and fit the viewBox", async () => {
  assert.deepEqual(manifest.map((m) => m.id).sort(), catalog.map((e) => e.id).sort())
  const seen = new Set()
  for (const { id, name, path } of manifest) {
    assert.equal(catalog.find((e) => e.id === id)?.name, name)
    assert.equal(path, "exercises/" + id + ".svg")
    const pixels = await sharp(readFileSync("public/fitness/" + path))
      .resize(100, 100)
      .ensureAlpha()
      .raw()
      .toBuffer()
    seen.add(pixels.toString("base64"))
    for (let i = 0; i < 10000; i++) {
      if (i < 100 || i >= 9900 || i % 100 === 0 || i % 100 === 99) assert.ok(pixels[4 * i + 3] < 12, id)
    }
  }
  assert.equal(seen.size, catalog.length)
})

test("split starts at the selected day, existing profiles keep the original rotation", () => {
  const original = generate(profile, day, fixture())
  const moved = generate({ ...profile, splitStart: 1 }, day, fixture())
  assert.equal(moved[0].title, original[1].title)
  assert.equal(moved[1].title, original[0].title)
  assert.deepEqual(
    moved.map((p) => p.date),
    original.map((p) => p.date),
  )
})
test("custom targets are snapshotted and never complete the scheduled slot or add body mass", () => {
  const plan = custom()
  const w = createWorkout(fixture(), day, plan)
  assert.equal(w.planned, undefined)
  plan.custom![0].kg = 90
  assert.equal(w.items[0].sets[0].kg, "42.5")
  assert.equal(w.items[0].target.rest, 75)
  assert.equal(w.items[1].sets[0].kg, "0")
  for (const m of w.items) m.sets[0].done = true
  assert.equal(total(w).volume, 382.5)
  const old = { data: fixture(), pending: [], draft: w }
  assert.deepEqual(decodeSnapshot(JSON.stringify(old))?.draft?.id, w.id)
})
test("saved routines still respect pain, equipment, fatigue and missing first weight", () => {
  const data = fixture()
  data.settings!.blocked = ["bench"]
  assert.deepEqual(
    createWorkout(data, day, custom()).items.map((m) => m.id),
    ["push"],
  )
  data.settings!.blocked = []
  data.settings!.profile = { ...profile, gear: [14] }
  assert.ok(!createWorkout(data, day, custom()).items.some((m) => m.id === "bench"))
  const light = createWorkout(fixture(), day, custom(), true)
  assert.ok(light.items[0].sets.length < 3)
  assert.equal(light.items[0].sets[0].kg, "")
  const unmeasured = custom()
  delete unmeasured.custom![0].kg
  assert.equal(createWorkout(fixture(), day, unmeasured).items[0].sets[0].kg, "")
})
test("set and session clocks survive a suspended page, pause and snapshot restoration", () => {
  const w = { ...createWorkout(fixture(), day, custom()), started: 100, setOffset: 7000, restEnd: 7100 }
  assert.equal(nextSetOffset(w, 7100, 3100), 7000)
  assert.equal(nextSetOffset(w, 0, 3100), 3000)
  const paused = pauseWorkout(w, 3100)
  const stored = decodeSnapshot(JSON.stringify({ draft: paused, data: fixture(), pending: [] }))!.draft!
  assert.equal(elapsedWorkoutMs(stored, 100000), 3000)
  assert.equal(elapsedSetMs(stored, 100000), 0)
  const resumed = resumeWorkout(stored, 100000)
  assert.equal(resumed.restEnd, 104000)
  assert.equal(elapsedSetMs(resumed, 115000), 11000)
  assert.equal(elapsedWorkoutMs(resumed, 115000), 18000)
})
test("layout and templates stay owner-scoped, clear with the device and reject invalid IDs", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  const db = new Map<string, string>()
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => db.get(key) ?? null,
      setItem: (k: string, v: string) => db.set(k, v),
      removeItem: (k: string) => db.delete(k),
    },
  })
  try {
    const template = { key: "routine", title: "Жим", items: custom().custom }
    assert.ok(templateSchema.safeParse(template).success)
    saveLocal("one", "tiles", ["time", "rings"])
    saveLocal("one", "templates", [template])
    assert.deepEqual(readTemplates("one"), [template])
    assert.deepEqual(readTiles("one"), ["time", "rings"])
    assert.deepEqual(readTiles("two"), defaultTiles)
    assert.deepEqual(readTemplates("guest"), [])
    saveLocal("two", "templates", [{ ...template, items: [{ ...template.items![0], id: "missing" }] }])
    assert.deepEqual(readTemplates("two"), [])
    clearDeviceCache("one")
    assert.deepEqual(readTiles("one"), defaultTiles)
    assert.deepEqual(readTemplates("one"), [])
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
    else Reflect.deleteProperty(globalThis, "localStorage")
  }
})
