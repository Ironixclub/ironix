import { validRecord } from "../../../lib/validation"
import { createClient } from "@supabase/supabase-js"
import { z } from "zod"

const requestSchema = z.object({
  owner: z.uuid(),
  rows: z.array(
    z.object({
      key: z.string().regex(/^(settings|(approval|measurement|workout):[a-zA-Z0-9-]+)$/),
      payload: z.record(z.string(), z.unknown()),
    }),
  ),
})

// The user JWT is also forwarded to Postgres so RLS applies to each query.
export async function POST(req: Request) {
  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return new Response(null, { status: 503 })
  const api = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: auth } },
  })
  const {
    data: { user },
    error,
  } = await api.auth.getUser(auth.slice(7))
  if (error || !user) return new Response(null, { status: 401 })
  const body = requestSchema.safeParse(await req.json().catch(() => null))
  if (!body.success) return new Response(null, { status: 400 })
  if (user.id !== body.data.owner) return new Response(null, { status: 403 })
  if (body.data.rows.some((row) => !validRecord(row.key, row.payload)))
    return new Response(null, { status: 400 })
  const table = () => api.from("athlete_records")
  if (body.data.rows.length) {
    const { error } = await table().upsert(
      body.data.rows.map((row) => ({ ...row, owner: user.id })),
      { onConflict: "owner,key" },
    )
    if (error) return new Response(null, { status: 502 })
  }
  const remote: Record<string, object> = {}
  for (let start = 0; ; start += 500) {
    const { data, error } = await table()
      .select("key,payload")
      .eq("owner", user.id)
      .order("key")
      .range(start, start + 499)
    if (error) return new Response(null, { status: 502 })
    for (const row of data) remote[row.key] = row.payload
    if (data.length < 500) break
  }
  return Response.json(remote, { headers: { "Cache-Control": "private, no-store" } })
}
