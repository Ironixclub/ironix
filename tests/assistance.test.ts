import { test } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { catalog } from "../lib/catalog"
import { guides } from "../lib/guides"
import { gemini, handleAI, ollama, configuredProvider } from "../lib/ai-server"
import { type AIProvider, empty } from "../lib/model"
import { movement } from "../lib/training"
import { answer, taskReason, localReply } from "../lib/mentor"
import { localTopic, painMessage, estimateSchema } from "../lib/assistance"
const food = {
  status: "food" as const,
  name: "Пример",
  items: [{ name: "Рис", grams: 120 }],
  grams: 120,
  kcal: 100,
  protein: null,
  fat: null,
  carbs: 15,
  unknown: [],
  question: null,
}
const fake: AIProvider = {
  async analyzeFood() {
    return food
  },
  async consult() {
    return { topics: ["move"] }
  },
}
const q = { id: "bench", question: "Как держать гриф?" }
function req(value: unknown, opts: { client?: string; origin?: string; signal?: AbortSignal } = {}) {
  const host = "127.0.0.1:3036"
  return new Request("http://" + host, {
    method: "POST",
    body: Buffer.isBuffer(value) ? new Uint8Array(value) : JSON.stringify(value),
    signal: opts.signal,
    headers: {
      host,
      origin: opts.origin ?? "http://" + host,
      "x-ironix-client": opts.client ?? crypto.randomUUID(),
      "content-type": Buffer.isBuffer(value) ? "image/jpeg" : "application/json",
    },
  })
}
test("69 individual descriptions, dedicated movement sources and scope", () => {
  assert.equal(catalog.length, 69)
  assert.equal(new Set(catalog.map((e) => guides[e.id].move)).size, 69)
  for (const e of catalog) {
    const g = guides[e.id]
    assert.ok(g.start && g.errors && g.move && g.status && new URL(g.url).protocol === "https:")
    assert.equal(answer(e.id, ["move"]), g.move)
  }
  assert.notEqual(answer("dbrow", ["start"]), answer("machine", ["start"]))
  assert.equal(guides.push.setup, undefined)
  assert.ok(guides.machine.setup)
  assert.equal(localTopic("Болит плечо, сколько кг?"), "pain")
  assert.equal(localTopic("как убрать дефицит калорий"), "scope")
  assert.equal(answer("bench", ["move", "pain"]), painMessage)
  assert.match(answer("bench", ["move"], undefined, true), /заблокировано/)
})
test("mentor uses the actual working slot and never edits a workout", () => {
  const m = movement(empty(), "bench", { low: 8, high: 12, sets: 3, rir: 2, rest: 60 })
  m.plan![1] = {
    kg: 20,
    reps: 10,
    reason: "Сохранённая причина",
    previous: { kg: "20", reps: "9" },
    source: "history",
    progression: "reps",
  }
  m.sets[0].done = true
  m.sets.unshift({ ...m.sets[0], warmup: true, slot: undefined })
  const before = structuredClone(m)
  assert.match(taskReason(m), /Подход 2 · 20 кг · 10 повт. Сохранённая причина.*20 кг × 9/)
  assert.deepEqual(m, before)
  m.sets[2].slot = undefined
  assert.match(taskReason(m), /без исходного задания/)
  m.pain = true
  assert.equal(taskReason(m), painMessage)
})
test("server rejects foreign, oversize and malformed inputs and model output", async () => {
  assert.equal((await handleAI(req(q), "mentor")).status, 503)
  assert.equal((await handleAI(req(q, { origin: "https://other.test" }), "mentor", fake)).status, 403)
  for (const body of [
    { ...q, email: "unused" },
    { ...q, question: "a".repeat(351) },
    { ...q, id: "absent" },
  ])
    assert.equal((await handleAI(req(body), "mentor", fake)).status, 400)
  assert.equal((await handleAI(req(Buffer.alloc(1500001)), "food", fake)).status, 413)
  assert.equal((await handleAI(req(Buffer.from("bad")), "food", fake)).status, 400)
  assert.equal(estimateSchema.safeParse({ ...food, name: "<script>" }).success, false)
  assert.equal(estimateSchema.safeParse({ ...food, kcal: -1 }).success, false)
  const invalid = gemini("test", async () =>
    Response.json({
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: '{"topics":["changeWeight"]}' }] } },
      ],
    }),
  )
  assert.equal((await handleAI(req(q), "mentor", invalid)).status, 502)
  const quota = gemini("test", async () => new Response(null, { status: 429 }))
  assert.equal((await handleAI(req(q), "mentor", quota)).status, 429)
  const ctrl = new AbortController()
  ctrl.abort()
  assert.equal((await handleAI(req(q, { signal: ctrl.signal }), "mentor", fake)).status, 504)
})
test("JPEG is resized, stripped of EXIF and never included in API results", async () => {
  const input = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: "#abcdef" },
  })
    .withMetadata()
    .jpeg()
    .toBuffer()
  let examined = false
  const res = await handleAI(req(input), "food", {
    ...fake,
    async analyzeFood(bytes) {
      const meta = await sharp(bytes).metadata()
      examined = meta.width === 1024 && !meta.exif && meta.format === "jpeg"
      return food
    },
  })
  assert.ok(examined)
  assert.deepEqual(await res.json(), food)
  assert.match(res.headers.get("cache-control")!, /no-store/)
})
test("pain and diet requests never reach transport, model receives only exercise context", async () => {
  let count = 0
  const adapter = gemini("test", async (url, init) => {
    count++
    const body = JSON.parse(String(init!.body))
    const input = JSON.parse(body.contents[0].parts[0].text)
    assert.deepEqual(Object.keys(input.context).sort(), [
      "equipment",
      "exercise",
      "goal",
      "level",
      "main",
      "secondary",
    ])
    assert.ok(!String(url).includes("test"))
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"topics":["errors"]}' }] } }],
    })
  })
  for (const question of ["У меня боль", "Как похудеть?", "Почему такой вес?"])
    await handleAI(req({ ...q, question }), "mentor", adapter)
  assert.equal(count, 0)
  const resp = await handleAI(req({ ...q, goal: 5, level: 1 }), "mentor", adapter)
  assert.deepEqual(await resp.json(), { topics: ["errors"] })
  assert.equal(count, 1)
})
test("duplicate in-flight requests are isolated by client and rate limited", async () => {
  const client = crypto.randomUUID(),
    start = Promise.withResolvers<void>(),
    done = Promise.withResolvers<void>()
  const first = handleAI(req(q, { client }), "mentor", {
    ...fake,
    async consult() {
      start.resolve()
      await done.promise
      return { topics: ["start"] }
    },
  })
  await start.promise
  assert.equal((await handleAI(req(q, { client }), "mentor", fake)).status, 409)
  assert.equal((await handleAI(req(q), "mentor", fake)).status, 200)
  done.resolve()
  assert.equal((await first).status, 200)
  for (let i = 0; i < 14; i++)
    assert.equal((await handleAI(req(q, { client }), "mentor", fake)).status, 200)
  assert.equal((await handleAI(req(q, { client }), "mentor", fake)).status, 429)
})

test("local questions prioritize pain, explicit constraints and the actual assignment", () => {
  assert.equal(localReply("bench", "При боли как добавить кг?"), painMessage)
  assert.match(localReply("bench", "Как установить сиденье?")!, /модель неизвестна/)
  assert.match(localReply("bench", "Почему такой вес?")!, /нет задания/)
  assert.match(localReply("bench", "Не смог выполнить все повторения")!, /реальные повторения/)
  assert.match(localReply("bench", "Чем заменить?", undefined, false, ["Жим"])!, /Жим/)
  assert.equal(localReply("bench", "Какой сегодня месяц?"), undefined)
})
test("server model selection is opt-in, loopback-only with structured validated output", async () => {
  assert.equal(configuredProvider("gemini"), undefined)
  assert.equal(configuredProvider(undefined), undefined)
  const provider = ollama(async (url, init) => {
    assert.equal(url, "http://127.0.0.1:11434/api/chat")
    assert.equal(init?.redirect, "error")
    const body = JSON.parse(String(init?.body))
    assert.ok(body.format.properties)
    const image = body.messages[1].images?.[0]
    if (image) assert.equal(image, "AQID")
    return Response.json({
      done: true,
      message: { content: JSON.stringify(image ? food : { topics: ["start"] }) },
    })
  })
  const signal = new AbortController().signal
  assert.deepEqual(await provider.consult({ id: "bench", question: "Как начать?" }, signal), {
    topics: ["start"],
  })
  assert.deepEqual(await provider.analyzeFood(Buffer.from([1, 2, 3]), signal), food)
  await assert.rejects(
    ollama(async () => Response.json({ done: true, message: { content: "{}" } })).consult(
      { id: "bench", question: "test" },
      signal,
    ),
  )
})
