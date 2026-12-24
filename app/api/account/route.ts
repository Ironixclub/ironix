import { z } from "zod"
import {
  authenticateRequest,
  createAdminSupabase,
  noStoreHeaders,
} from "@/lib/server-supabase"

const deleteBodySchema = z.object({
  confirm: z.literal("DELETE"),
})

export async function DELETE(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const parsed = deleteBodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: "confirmation_required" },
      { status: 400, headers: noStoreHeaders },
    )
  }

  // Clean up AI coach tables owned by user via RLS before calling delete_my_data()
  await Promise.all([
    api.from("ai_usage_ledger").delete().eq("user_id", user.id),
    api.from("cycle_reports").delete().eq("user_id", user.id),
    api.from("training_cycles").delete().eq("user_id", user.id),
  ])

  // Delete all user-owned data strictly through caller JWT + RLS SECURITY INVOKER function
  const { error: delErr } = await api.rpc("delete_my_data")
  if (delErr) {
    return Response.json({ error: delErr.message }, { status: 502, headers: noStoreHeaders })
  }

  // Optionally remove auth.users entry when server-only SUPABASE_SECRET_KEY is configured
  let authAccountDeleted = false
  const admin = createAdminSupabase()
  if (admin) {
    const { error: adminErr } = await admin.auth.admin.deleteUser(user.id)
    if (!adminErr) authAccountDeleted = true
  }

  return Response.json(
    { ok: true, dataDeleted: true, authAccountDeleted },
    { headers: noStoreHeaders },
  )
}
