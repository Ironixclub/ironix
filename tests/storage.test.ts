import { empty, starter } from "../lib/model"
import { createWorkout, movement } from "../lib/training"
import { target } from "../lib/program"
import { validRecord } from "../lib/validation"
import { test } from "node:test"
import assert from "node:assert/strict"
import { decodeSnapshot, read, save } from "../lib/storage"

test("unreadable guest state is backed up before a fresh start", () => {
  const key = "ironix-v1:guest"
  const raw = '{"data":'
  const values = new Map([[key, raw]])
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
    },
  })
  try {
    const fresh = read("guest", "2026-12-16")
    assert.ok(fresh.recoveryKey)
    assert.ok(fresh.data.settings)
    assert.equal(values.get(key), raw)
    save("guest", fresh)
    save("guest", fresh)
    assert.equal(values.get(fresh.recoveryKey), raw)
    assert.equal(read("guest", "2026-12-17").recoveryKey, undefined)
    assert.equal(decodeSnapshot("{}", "guest"), null)
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
    else Reflect.deleteProperty(globalThis, "localStorage")
  }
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
