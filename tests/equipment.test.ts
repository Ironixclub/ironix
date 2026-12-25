import test from "node:test"
import assert from "node:assert/strict"
import { catalog } from "../lib/catalog"
import { byExercise, models, pendingExercises } from "../lib/equipment"

test("Мастера оборудования привязаны к каталогу без замены отложенных ID", () => {
  const current = new Set(catalog.map(({ id }) => id))
  for (const [id, keys] of Object.entries(byExercise)) {
    assert.ok(current.has(id), id)
    assert.equal(new Set(keys).size, keys.length)
  }
  for (const id of Object.keys(pendingExercises)) assert.ok(!current.has(id), id)
  assert.equal(Object.keys(models).length, 21)
  assert.deepEqual(
    new Set(Object.values({ ...byExercise, ...pendingExercises }).flat()),
    new Set(Object.keys(models)),
  )
  assert.deepEqual(byExercise.bench, ["B", "F"])
  assert.deepEqual(byExercise.row, ["U-ROW"])
  assert.deepEqual(byExercise.pulldown, ["U"])
  assert.equal(byExercise.legcurl, undefined)
})
