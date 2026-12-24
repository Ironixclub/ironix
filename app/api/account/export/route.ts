import { authenticateRequest, noStoreHeaders } from "@/lib/server-supabase"
import { isTechnicalAuthEmail } from "@/lib/username"

export async function GET(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const [
    profile,
    stations,
    templates,
    measurements,
    measurementRevisions,
    calibrations,
    calibrationEntries,
    trainingPlans,
    planWeeks,
    planDays,
    planExercises,
    workouts,
    workoutExercises,
    workoutSets,
    approvals,
    meals,
    clubProfile,
    clubConnections,
    clubInvites,
    clubBlocks,
    trainingCycles,
    cycleReports,
    aiUsageLedger,
    identity,
  ] = await Promise.all([
    api.from("user_profiles").select("*").eq("user_id", user.id).maybeSingle(),
    api.from("user_stations").select("*").eq("user_id", user.id),
    api.from("workout_templates").select("*").eq("user_id", user.id),
    api.from("body_measurements").select("*").eq("user_id", user.id).order("measured_date"),
    api.from("measurement_revisions").select("*").eq("user_id", user.id).order("recorded_at"),
    api.from("calibrations").select("*").eq("user_id", user.id).order("started_at"),
    api.from("calibration_entries").select("*").eq("user_id", user.id),
    api.from("training_plans").select("*").eq("user_id", user.id).order("version"),
    api.from("plan_weeks").select("*").eq("user_id", user.id),
    api.from("plan_days").select("*").eq("user_id", user.id).order("scheduled_date"),
    api.from("plan_exercises").select("*").eq("user_id", user.id),
    api.from("workouts").select("*").eq("user_id", user.id).order("started_at"),
    api.from("workout_exercises").select("*").eq("user_id", user.id),
    api.from("workout_sets").select("*").eq("user_id", user.id),
    api.from("progression_approvals").select("*").eq("user_id", user.id),
    api.from("meals").select("*").eq("user_id", user.id),
    api.from("club_profiles").select("*").eq("owner", user.id).maybeSingle(),
    api.from("club_connections").select("*"),
    api.from("club_invites").select("*").eq("creator", user.id),
    api.from("club_blocks").select("*").eq("blocker", user.id),
    api.from("training_cycles").select("*").eq("user_id", user.id).order("cycle_number"),
    api.from("cycle_reports").select("*").eq("user_id", user.id).order("report_date"),
    api.from("ai_usage_ledger").select("id,action,status,model,prompt_tokens,completion_tokens,cached_tokens,estimated_cost_usd,latency_ms,created_at").eq("user_id", user.id).order("created_at"),
    api.from("user_identities").select("username,has_verified_email,recovery_email,created_at").eq("user_id", user.id).maybeSingle(),
  ])

  const publicEmail = user.email && !isTechnicalAuthEmail(user.email) ? user.email : null

  const payload = {
    exportedAt: new Date().toISOString(),
    schemaVersion: 2,
    accountId: user.id,
    username: identity.data?.username ?? (user.user_metadata?.username as string | undefined) ?? null,
    email: publicEmail,
    hasVerifiedEmail: Boolean(identity.data?.has_verified_email || publicEmail),
    profile: profile.data,
    stations: stations.data ?? [],
    templates: templates.data ?? [],
    measurements: measurements.data ?? [],
    measurementRevisions: measurementRevisions.data ?? [],
    calibrations: calibrations.data ?? [],
    calibrationEntries: calibrationEntries.data ?? [],
    trainingPlans: trainingPlans.data ?? [],
    planWeeks: planWeeks.data ?? [],
    planDays: planDays.data ?? [],
    planExercises: planExercises.data ?? [],
    workouts: workouts.data ?? [],
    workoutExercises: workoutExercises.data ?? [],
    workoutSets: workoutSets.data ?? [],
    approvals: approvals.data ?? [],
    meals: meals.data ?? [],
    trainingCycles: trainingCycles.data ?? [],
    cycleReports: cycleReports.data ?? [],
    aiUsageLedger: aiUsageLedger.data ?? [],
    club: {
      profile: clubProfile.data,
      connections: clubConnections.data ?? [],
      invites: clubInvites.data ?? [],
      blocks: clubBlocks.data ?? [],
    },
  }

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      ...noStoreHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="ironix-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  })
}
