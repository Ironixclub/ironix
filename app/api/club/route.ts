import { randomBytes } from "node:crypto"
import { z } from "zod"
import { sharedFlame } from "@/lib/club"
import { isoInTimezone } from "@/lib/model"
import { authenticateRequest, hydrateUserState, noStoreHeaders } from "@/lib/server-supabase"
import { computeAuthoritativeClubMetrics } from "@/lib/stats"

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_visibility"),
    visible: z.boolean().optional(),
    showName: z.boolean().optional(),
    showStreak: z.boolean().optional(),
    showFlame: z.boolean().optional(),
    showAttendance: z.boolean().optional(),
    timezone: z.string().min(1).max(64).optional(),
  }),
  z.object({ action: z.literal("create_invite") }),
  z.object({
    action: z.literal("redeem_invite"),
    code: z.string().trim().regex(/^[A-Za-z0-9]{8,24}$/),
  }),
  z.object({ action: z.literal("accept"), partnerId: z.uuid() }),
  z.object({ action: z.literal("decline"), partnerId: z.uuid() }),
  z.object({ action: z.literal("remove"), partnerId: z.uuid() }),
  z.object({ action: z.literal("block"), partnerId: z.uuid() }),
  z.object({ action: z.literal("unblock"), partnerId: z.uuid() }),
])

type ClubProfileRow = {
  owner: string
  visible: boolean
  show_name: boolean
  show_streak: boolean
  show_flame: boolean
  show_attendance: boolean
  display_name: string
  streak: number
  workouts_30d: number
  compliant_days: string[] | null
  timezone: string | null
}

export async function GET(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const [meRes, connRes, inviteRes, blockRes] = await Promise.all([
    api
      .from("club_profiles")
      .select(
        "owner,visible,show_name,show_streak,show_flame,show_attendance,display_name,streak,workouts_30d,compliant_days,timezone",
      )
      .eq("owner", user.id)
      .maybeSingle(),
    api.from("club_connections").select("sender,recipient,accepted"),
    api.from("club_invites").select("code,expires_at,used_by").eq("creator", user.id),
    api.from("club_blocks").select("blocked").eq("blocker", user.id),
  ])
  if (connRes.error || inviteRes.error || blockRes.error || meRes.error) {
    return new Response(null, { status: 502, headers: noStoreHeaders })
  }

  const partnerIds = connRes.data.map((c) => (c.sender === user.id ? c.recipient : c.sender))
  const friendProfiles = partnerIds.length
    ? await api
        .from("club_profiles")
        .select(
          "owner,visible,show_name,show_streak,show_flame,show_attendance,display_name,streak,workouts_30d,compliant_days,timezone",
        )
        .in("owner", partnerIds)
    : { data: [], error: null }
  if (friendProfiles.error) return new Response(null, { status: 502, headers: noStoreHeaders })

  const me = meRes.data as ClubProfileRow | null
  const profileMap = new Map(
    ((friendProfiles.data as ClubProfileRow[] | null) ?? []).map((p) => [p.owner, p]),
  )
  const myDays: string[] = me?.show_flame ? (me.compliant_days ?? []) : []
  const myTz = me?.timezone ?? "UTC"
  const today = isoInTimezone(new Date(), myTz)

  return Response.json(
    {
      visible: me?.visible ?? false,
      showName: me?.show_name ?? false,
      showStreak: me?.show_streak ?? false,
      showFlame: me?.show_flame ?? false,
      showAttendance: me?.show_attendance ?? false,
      displayName: me?.show_name ? (me.display_name ?? "") : "",
      streak: me?.show_streak ? (me.streak ?? 0) : 0,
      workouts30d: me?.show_attendance ? (me.workouts_30d ?? 0) : 0,
      timezone: myTz,
      invites: inviteRes.data.map((i) => ({
        code: i.code,
        expiresAt: i.expires_at,
        usedBy: i.used_by,
      })),
      members: connRes.data.map((c) => {
        const partnerId = c.sender === user.id ? c.recipient : c.sender
        const fp = profileMap.get(partnerId)
        const theirDays: string[] = fp?.visible && fp.show_flame ? (fp.compliant_days ?? []) : []
        const canFlame = Boolean(c.accepted && me?.show_flame && fp?.visible && fp.show_flame)
        return {
          id: partnerId,
          direction: c.accepted ? "accepted" : c.sender === user.id ? "outgoing" : "incoming",
          visible: fp?.visible ?? false,
          showName: fp?.show_name ?? false,
          showStreak: fp?.show_streak ?? false,
          showFlame: fp?.show_flame ?? false,
          showAttendance: fp?.show_attendance ?? false,
          displayName:
            fp?.visible && fp.show_name && fp.display_name ? fp.display_name : "Участник (скрыто)",
          streak: fp?.visible && fp.show_streak ? fp.streak : 0,
          workouts30d: fp?.visible && fp.show_attendance ? fp.workouts_30d : 0,
          compliantDays: [],
          sharedFlame: canFlame ? sharedFlame(myDays, theirDays, today) : 0,
        }
      }),
      blocked: blockRes.data.map((b) => b.blocked),
    },
    { headers: noStoreHeaders },
  )
}

export async function POST(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const parsed = actionSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400, headers: noStoreHeaders })
  const body = parsed.data

  if (body.action === "set_visibility") {
    // Recompute authoritative stats strictly from the caller's own server records under RLS.
    const hydrated = await hydrateUserState(api, user.id)
    if ("error" in hydrated) {
      return Response.json({ error: hydrated.error }, { status: 502, headers: noStoreHeaders })
    }
    const tz = body.timezone ?? hydrated.preferences.timezone ?? "UTC"
    const today = isoInTimezone(new Date(), tz)
    const metrics = computeAuthoritativeClubMetrics(hydrated.data, today)
    const realDisplayName = (hydrated.data.settings?.profile.name ?? "").trim().slice(0, 35)

    const hasGranular =
      body.showName !== undefined ||
      body.showStreak !== undefined ||
      body.showFlame !== undefined ||
      body.showAttendance !== undefined
    const showName = hasGranular ? !!body.showName : !!body.visible
    const showStreak = hasGranular ? !!body.showStreak : !!body.visible
    const showFlame = hasGranular ? !!body.showFlame : !!body.visible
    const showAttendance = hasGranular ? !!body.showAttendance : false
    const visible = showName || showStreak || showFlame || showAttendance

    const res = await api.from("club_profiles").upsert(
      {
        owner: user.id,
        visible,
        show_name: showName,
        show_streak: showStreak,
        show_flame: showFlame,
        show_attendance: showAttendance,
        display_name: showName ? realDisplayName : "",
        streak: showStreak ? metrics.streak : 0,
        compliant_days: showFlame ? metrics.compliantDays : [],
        workouts_30d: showAttendance ? metrics.workouts30d : 0,
        timezone: tz,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner" },
    )
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "create_invite") {
    const code = randomBytes(6).toString("hex").toUpperCase()
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString()
    const res = await api.from("club_invites").insert({ code, expires_at: expiresAt })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ code, expiresAt }, { headers: noStoreHeaders })
  }

  if (body.action === "redeem_invite") {
    const res = await api.rpc("redeem_club_invite", { p_code: body.code.toUpperCase() })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "accept") {
    const res = await api
      .from("club_connections")
      .update({ accepted: true })
      .eq("sender", body.partnerId)
      .eq("recipient", user.id)
      .eq("accepted", false)
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "decline") {
    const res = await api
      .from("club_connections")
      .delete()
      .eq("sender", body.partnerId)
      .eq("recipient", user.id)
      .eq("accepted", false)
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "remove") {
    const res = await api
      .from("club_connections")
      .delete()
      .or(
        `and(sender.eq.${user.id},recipient.eq.${body.partnerId}),and(sender.eq.${body.partnerId},recipient.eq.${user.id})`,
      )
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "block") {
    const res = await api.from("club_blocks").insert({ blocked: body.partnerId })
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  if (body.action === "unblock") {
    const res = await api
      .from("club_blocks")
      .delete()
      .eq("blocker", user.id)
      .eq("blocked", body.partnerId)
    if (res.error) return Response.json({ error: res.error.message }, { status: 400, headers: noStoreHeaders })
    return Response.json({ ok: true }, { headers: noStoreHeaders })
  }

  return new Response(null, { status: 400, headers: noStoreHeaders })
}
