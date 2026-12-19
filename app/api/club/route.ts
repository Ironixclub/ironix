import { randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { z } from "zod"
import { iso } from "@/lib/model"
import { sharedFlame } from "@/lib/club"

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_visibility"),
    visible: z.boolean(),
    displayName: z.string().trim().max(35),
    streak: z.number().int().min(0).max(10000),
    compliantDays: z.array(z.iso.date()).max(180),
  }),
  z.object({ action: z.literal("create_invite") }),
  z.object({
    action: z.literal("redeem_invite"),
    code: z.string().trim().regex(/^[A-Za-z0-9]{8,24}$/),
  }),
  z.object({ action: z.literal("accept"), partnerId: z.uuid() }),
  z.object({ action: z.literal("remove"), partnerId: z.uuid() }),
  z.object({ action: z.literal("block"), partnerId: z.uuid() }),
  z.object({ action: z.literal("unblock"), partnerId: z.uuid() }),
])

function userClient(auth: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: auth } },
  })
}

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: Request) {
  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401, headers })
  const api = userClient(auth)
  if (!api) return new Response(null, { status: 503, headers })
  const {
    data: { user },
    error,
  } = await api.auth.getUser(auth.slice(7))
  if (error || !user) return new Response(null, { status: 401, headers })

  const [meRes, connRes, inviteRes, blockRes] = await Promise.all([
    api.from("club_profiles").select("visible,display_name,streak,compliant_days").eq("owner", user.id).maybeSingle(),
    api.from("club_connections").select("sender,recipient,accepted"),
    api.from("club_invites").select("code,expires_at,used_by").eq("creator", user.id),
    api.from("club_blocks").select("blocked").eq("blocker", user.id),
  ])
  if (connRes.error || inviteRes.error || blockRes.error || meRes.error) {
    return new Response(null, { status: 502, headers })
  }

  const partnerIds = connRes.data.map((c) => (c.sender === user.id ? c.recipient : c.sender))
  const friendProfiles = partnerIds.length
    ? await api
        .from("club_profiles")
        .select("owner,visible,display_name,streak,compliant_days")
        .in("owner", partnerIds)
    : { data: [], error: null }
  if (friendProfiles.error) return new Response(null, { status: 502, headers })

  const profileMap = new Map(friendProfiles.data.map((p) => [p.owner, p]))
  const myDays: string[] = meRes.data?.compliant_days ?? []
  const today = iso()

  return Response.json(
    {
      visible: meRes.data?.visible ?? false,
      displayName: meRes.data?.display_name ?? "",
      streak: meRes.data?.streak ?? 0,
      invites: inviteRes.data.map((i) => ({
        code: i.code,
        expiresAt: i.expires_at,
        usedBy: i.used_by,
      })),
      members: connRes.data.map((c) => {
        const partnerId = c.sender === user.id ? c.recipient : c.sender
        const fp = profileMap.get(partnerId)
        const theirDays: string[] = fp?.visible ? (fp.compliant_days ?? []) : []
        return {
          id: partnerId,
          direction: c.accepted ? "accepted" : c.sender === user.id ? "outgoing" : "incoming",
          visible: fp?.visible ?? false,
          displayName: fp?.visible && fp.display_name ? fp.display_name : "Участник (скрыто)",
          streak: fp?.visible ? fp.streak : 0,
          compliantDays: [],
          sharedFlame: c.accepted && fp?.visible ? sharedFlame(myDays, theirDays, today) : 0,
        }
      }),
      blocked: blockRes.data.map((b) => b.blocked),
    },
    { headers },
  )
}

export async function POST(req: Request) {
  const auth = req.headers.get("authorization")
  if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401, headers })
  const api = userClient(auth)
  if (!api) return new Response(null, { status: 503, headers })
  const {
    data: { user },
    error,
  } = await api.auth.getUser(auth.slice(7))
  if (error || !user) return new Response(null, { status: 401, headers })

  const parsed = actionSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400, headers })
  const body = parsed.data

  if (body.action === "set_visibility") {
    const res = await api.from("club_profiles").upsert(
      {
        owner: user.id,
        visible: body.visible,
        display_name: body.displayName,
        streak: body.streak,
        compliant_days: body.compliantDays,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner" },
    )
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  if (body.action === "create_invite") {
    const code = randomBytes(6).toString("hex").toUpperCase()
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString()
    const res = await api.from("club_invites").insert({ code, expires_at: expiresAt })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ code, expiresAt }, { headers })
  }

  if (body.action === "redeem_invite") {
    const res = await api.rpc("redeem_club_invite", { p_code: body.code.toUpperCase() })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  if (body.action === "accept") {
    const res = await api
      .from("club_connections")
      .update({ accepted: true })
      .eq("sender", body.partnerId)
      .eq("recipient", user.id)
      .eq("accepted", false)
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  if (body.action === "remove") {
    const res = await api
      .from("club_connections")
      .delete()
      .or(
        `and(sender.eq.${user.id},recipient.eq.${body.partnerId}),and(sender.eq.${body.partnerId},recipient.eq.${user.id})`,
      )
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  if (body.action === "block") {
    const res = await api.from("club_blocks").insert({ blocked: body.partnerId })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  if (body.action === "unblock") {
    const res = await api
      .from("club_blocks")
      .delete()
      .eq("blocker", user.id)
      .eq("blocked", body.partnerId)
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers })
    return Response.json({ ok: true }, { headers })
  }

  return new Response(null, { status: 400, headers })
}
