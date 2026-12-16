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
