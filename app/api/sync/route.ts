import {
  authenticateRequest,
  noStoreHeaders,
  syncUserBackend,
  type V2SyncInput,
} from "@/lib/server-supabase"
import { syncRequestSchema, validRecord } from "@/lib/validation"
import type { Approval, Measurement, Settings, Workout } from "@/lib/model"
import type { MealRecord } from "@/lib/nutrition"

// User JWT is forwarded to Postgres so RLS applies to every single query.
export async function POST(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const parsed = syncRequestSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_sync_payload" },
      { status: 400, headers: noStoreHeaders },
    )
  }

  if (user.id !== parsed.data.owner) {
    return new Response(null, { status: 403, headers: noStoreHeaders })
  }

  // Structured v2 backend sync
  if ("version" in parsed.data && parsed.data.version === 2) {
    const result = await syncUserBackend(api, user.id, parsed.data as V2SyncInput)
    if (!result.ok) {
      return Response.json(
        { error: result.error },
        { status: result.status, headers: noStoreHeaders },
      )
    }
    return Response.json(result, { headers: noStoreHeaders })
  }

  // Legacy KV sync compatibility path (also dual-writes valid records into normalized tables)
  const legacy = parsed.data
  const rows = legacy.rows ?? []
  if (rows.some((row) => !validRecord(row.key, row.payload))) {
    return new Response(null, { status: 400, headers: noStoreHeaders })
  }

  const v2Input: V2SyncInput = {
    version: 2,
    owner: user.id,
    workouts: [],
    measurements: [],
    approvals: [],
    meals: [],
  }
  for (const row of rows) {
    if (row.key === "settings") v2Input.settings = row.payload as unknown as Settings
    else if (row.key.startsWith("workout:")) v2Input.workouts!.push(row.payload as unknown as Workout)
    else if (row.key.startsWith("measurement:"))
      v2Input.measurements!.push(row.payload as unknown as Measurement)
    else if (row.key.startsWith("approval:"))
      v2Input.approvals!.push(row.payload as unknown as Approval)
    else if (row.key.startsWith("meal:")) v2Input.meals!.push(row.payload as unknown as MealRecord)
  }

  if (rows.length) {
    const syncRes = await syncUserBackend(api, user.id, v2Input)
    if (!syncRes.ok) {
      return Response.json(
        { error: syncRes.error },
        { status: syncRes.status, headers: noStoreHeaders },
      )
    }
  }

  const table = () => api.from("athlete_records")
  const remote: Record<string, object> = {}
  const includeMeals = "includeMeals" in legacy ? Boolean(legacy.includeMeals) : false
  for (let start = 0; ; start += 500) {
    const { data, error } = await table()
      .select("key,payload")
      .eq("owner", user.id)
      .order("key")
      .range(start, start + 499)
    if (error) return new Response(null, { status: 502, headers: noStoreHeaders })
    for (const row of data) {
      if (includeMeals || !row.key.startsWith("meal:")) remote[row.key] = row.payload
    }
    if (data.length < 500) break
  }
  return Response.json(remote, { headers: noStoreHeaders })
}
