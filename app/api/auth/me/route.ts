import { authenticateRequest, createAdminSupabase, noStoreHeaders } from "@/lib/server-supabase"
import { isTechnicalAuthEmail } from "@/lib/username"

export async function GET(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const { data: identity } = await api
    .from("user_identities")
    .select("username, auth_email, has_verified_email, recovery_email")
    .eq("user_id", user.id)
    .maybeSingle()

  const realEmail = user.email && !isTechnicalAuthEmail(user.email) ? user.email : null
  const emailConfirmed = Boolean(realEmail && user.email_confirmed_at)

  // Keep user_identities synchronized if user later added and confirmed a real email
  if (identity && realEmail && emailConfirmed && identity.auth_email !== realEmail) {
    const admin = createAdminSupabase()
    if (admin) {
      await admin
        .from("user_identities")
        .update({
          auth_email: realEmail,
          has_verified_email: true,
          recovery_email: realEmail,
        })
        .eq("user_id", user.id)
    }
  }

  const metaUsername =
    typeof user.user_metadata?.username === "string" && user.user_metadata.username.trim()
      ? user.user_metadata.username.trim()
      : null

  return Response.json(
    {
      id: user.id,
      username: (identity?.username as string | null) ?? metaUsername,
      hasVerifiedEmail: emailConfirmed || Boolean(identity?.has_verified_email && realEmail),
      recoveryEmail: emailConfirmed ? realEmail : null,
      pendingEmail:
        typeof user.new_email === "string" && !isTechnicalAuthEmail(user.new_email)
          ? user.new_email
          : null,
    },
    { headers: noStoreHeaders },
  )
}
