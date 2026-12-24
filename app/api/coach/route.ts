import { createHash } from "node:crypto"
import { z } from "zod"
import {
  aiCombinedCycleResponseSchema,
  buildAlgorithmicCycleAnalysis,
  buildAlgorithmicCyclePlan,
  buildAnonymizedCoachPayload,
  computeCycleFactualMetrics,
  validateAndSanitizeAiAnalysis,
  validateAndSanitizeAiPlan,
} from "@/lib/cycle"
import {
  callDeepSeekCoach,
  getDeepSeekConfig,
  isDeepSeekConfigured,
  type DeepSeekUsage,
} from "@/lib/deepseek"
import {
  isoInTimezone,
  type CycleReport,
  type Data,
  type TrainingCycle,
} from "@/lib/model"
import { calibrationStatus } from "@/lib/program"
import {
  authenticateRequest,
  hydrateUserState,
  noStoreHeaders,
  upsertPlanSnapshot,
} from "@/lib/server-supabase"
import { buildMonthlyPlanSnapshot } from "@/lib/stats"

const coachPostSchema = z.object({
  action: z.enum(["generate_initial_plan", "analyze_and_next_cycle"]),
  idempotencyKey: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._:-]{4,128}$/)
    .optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  consentGranted: z.boolean().optional(),
  forceAlgorithm: z.boolean().optional(),
})

function hashIdempotency(parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32)
}

export async function GET(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth
  const cfg = getDeepSeekConfig()
  const since24h = new Date(Date.now() - 86_400_000).toISOString()

  const [profileRes, ledgerRes, cyclesRes, reportsRes] = await Promise.all([
    api
      .from("user_profiles")
      .select("ai_consent_granted, ai_consent_at, barbell_kg, plate_inventory")
      .eq("user_id", user.id)
      .maybeSingle(),
    api
      .from("ai_usage_ledger")
      .select("status, estimated_cost_usd, prompt_tokens, completion_tokens, cached_tokens, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    api
      .from("training_cycles")
      .select("*")
      .eq("user_id", user.id)
      .order("cycle_number", { ascending: false })
      .limit(12),
    api
      .from("cycle_reports")
      .select("*")
      .eq("user_id", user.id)
      .order("report_date", { ascending: false })
      .limit(12),
  ])

  const ledgerRows = ledgerRes.data ?? []
  const totalSpendUsd = Number(
    ledgerRows.reduce((s, r) => s + Number(r.estimated_cost_usd ?? 0), 0).toFixed(6),
  )
  const requestsToday = ledgerRows.filter(
    (r) => r.status === "ok" && String(r.created_at) >= since24h,
  ).length

  return Response.json(
    {
      configured: isDeepSeekConfigured(),
      model: cfg.model,
      aiConsentGranted: Boolean(profileRes.data?.ai_consent_granted),
      aiConsentAt: profileRes.data?.ai_consent_at ?? null,
      budgetCapUsd: cfg.maxCostUsd,
      userSpendUsd: totalSpendUsd,
      requestsToday,
      maxRequestsPerDay: cfg.maxRequestsPerUserDay,
      cyclesCount: (cyclesRes.data ?? []).length,
      reportsCount: (reportsRes.data ?? []).length,
    },
    { headers: noStoreHeaders },
  )
}

export async function POST(req: Request) {
  const auth = await authenticateRequest(req)
  if (!auth.ok) return new Response(null, { status: auth.status, headers: noStoreHeaders })
  const { api, user } = auth

  const parsed = coachPostSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_coach_request" },
      { status: 400, headers: noStoreHeaders },
    )
  }

  const { action, consentGranted, forceAlgorithm } = parsed.data
  const cfg = getDeepSeekConfig()

  // Persist explicit AI consent update if caller passed consentGranted
  if (consentGranted !== undefined) {
    await api
      .from("user_profiles")
      .update({
        ai_consent_granted: consentGranted,
        ai_consent_at: consentGranted ? new Date().toISOString() : null,
      })
      .eq("user_id", user.id)
  }

  // 1. Hydrate authoritative user state strictly from Supabase (RLS enforced)
  const hydrated = await hydrateUserState(api, user.id)
  if ("error" in hydrated) {
    return Response.json({ error: hydrated.error }, { status: 502, headers: noStoreHeaders })
  }

  const data: Data = hydrated.data
  const settings = data.settings
  if (!settings?.profile?.name || !settings.profile.days.length) {
    return Response.json({ error: "profile_incomplete" }, { status: 400, headers: noStoreHeaders })
  }

  const tz = hydrated.preferences.timezone || settings.profile.timezone || "UTC"
  const today = parsed.data.today ?? isoInTimezone(new Date(), tz)
  const startDate = parsed.data.startDate ?? today
  const profile = settings.profile

  // 2. Enforce calibration gate before initial monthly plan generation
  const calState = calibrationStatus(data, today)
  if (action === "generate_initial_plan" && !calState.readyForPlan) {
    return Response.json(
      {
        error: "calibration_required",
        calibration: calState,
      },
      { status: 409, headers: noStoreHeaders },
    )
  }

  const existingCycles = settings.cycleHistory ?? []
  const currentCycle =
    settings.activeCycle ??
    existingCycles.find((c) => c.status === "active") ??
    existingCycles[0]

  const nextCycleNumber =
    action === "generate_initial_plan"
      ? currentCycle && currentCycle.cycleNumber === 1
        ? 1
        : (existingCycles[0]?.cycleNumber ?? 0) + 1
      : (currentCycle?.cycleNumber ?? 1) + 1

  const idempotencyKey =
    parsed.data.idempotencyKey ??
    hashIdempotency([
      action,
      nextCycleNumber,
      startDate,
      data.history.length,
      data.history[0]?.id ?? "",
      profile.days,
      profile.avoid,
      profile.style,
      profile.customSplit ?? {},
    ])

  // 3. Idempotent replay at $0 cost
  const { data: cachedLedger } = await api
    .from("ai_usage_ledger")
    .select("status, model, prompt_tokens, completion_tokens, cached_tokens, estimated_cost_usd, response_payload")
    .eq("user_id", user.id)
    .eq("action", action)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle()

  if (cachedLedger && cachedLedger.response_payload && (cachedLedger.status === "ok" || cachedLedger.status === "fallback")) {
    return Response.json(
      {
        ...(cachedLedger.response_payload as Record<string, unknown>),
        cached: true,
      },
      { headers: noStoreHeaders },
    )
  }

  // 4. Budget & rate caps check
  const since24h = new Date(Date.now() - 86_400_000).toISOString()
  const { data: ledgerRows } = await api
    .from("ai_usage_ledger")
    .select("status, estimated_cost_usd, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200)

  const totalSpendUsd = (ledgerRows ?? []).reduce(
    (sum, r) => sum + Number(r.estimated_cost_usd ?? 0),
    0,
  )
  const requestsToday = (ledgerRows ?? []).filter(
    (r) => r.status === "ok" && String(r.created_at) >= since24h,
  ).length

  const aiConsentEffective =
    consentGranted !== undefined ? consentGranted : Boolean(profile.aiConsent)

  // Compute factual metrics in pure code for cycle review
  const prevCycleStart = currentCycle?.startDate ?? profile.start
  const prevCycleEnd = currentCycle?.endDate ?? today
  const prevCycleNumber = currentCycle?.cycleNumber ?? 1
  const factualMetrics =
    action === "analyze_and_next_cycle"
      ? computeCycleFactualMetrics(data, prevCycleNumber, prevCycleStart, prevCycleEnd, today)
      : undefined

  const anonPayload = buildAnonymizedCoachPayload({
    action,
    profile,
    data,
    cycleNumber: nextCycleNumber,
    startDate,
    previousCycleMetrics: factualMetrics,
    previousCycleGoals: currentCycle?.goals,
  })

  // Decide whether to call DeepSeek or fall back safely to deterministic algorithm
  let fallbackReason = ""
  let ledgerStatus: "ok" | "fallback" | "budget_exceeded" | "rate_limited" = "ok"
  let modelUsed = ""
  let usage: DeepSeekUsage = {
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    estimatedCostUsd: 0,
  }
  let latencyMs = 0

  let chosenCycle: TrainingCycle | undefined
  let chosenReport: CycleReport | undefined

  if (forceAlgorithm) {
    fallbackReason = "algorithm_requested"
    ledgerStatus = "fallback"
  } else if (!aiConsentEffective) {
    fallbackReason = "consent_not_granted"
    ledgerStatus = "fallback"
  } else if (!isDeepSeekConfigured()) {
    fallbackReason = "deepseek_not_configured"
    ledgerStatus = "fallback"
  } else if (totalSpendUsd >= cfg.maxCostUsd) {
    fallbackReason = "budget_cap_reached"
    ledgerStatus = "budget_exceeded"
  } else if (requestsToday >= cfg.maxRequestsPerUserDay) {
    fallbackReason = "daily_rate_limit_reached"
    ledgerStatus = "rate_limited"
  } else {
    const aiRes = await callDeepSeekCoach(anonPayload)
    modelUsed = aiRes.model
    usage = aiRes.usage
    latencyMs = aiRes.latencyMs

    if (!aiRes.ok) {
      fallbackReason = aiRes.errorCode
      ledgerStatus = "fallback"
    } else if (action === "generate_initial_plan") {
      const validated = validateAndSanitizeAiPlan({
        raw: aiRes.data,
        profile,
        data,
        cycleNumber: nextCycleNumber,
        startDate,
        scheduledDates: anonPayload.scheduledDates,
      })
      if (!validated.ok) {
        fallbackReason = validated.reason
        ledgerStatus = "fallback"
      } else {
        chosenCycle = {
          id: "",
          cycleNumber: nextCycleNumber,
          status: "active",
          startDate,
          endDate: validated.plan.endDate,
          source: "deepseek",
          modelUsed,
          goals: validated.goals,
          planPayload: validated.plan,
          coachSummary: validated.plan.summary,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          cachedTokens: usage.cachedTokens,
          estimatedCostUsd: usage.estimatedCostUsd,
        }
      }
    } else {
      // Combined analyze_and_next_cycle in one validated DeepSeek call
      const combined = aiCombinedCycleResponseSchema.safeParse(aiRes.data)
      if (!combined.success) {
        fallbackReason = "combined_schema_mismatch"
        ledgerStatus = "fallback"
      } else {
        const valAnalysis = validateAndSanitizeAiAnalysis(combined.data.analysis, factualMetrics!)
        const valPlan = validateAndSanitizeAiPlan({
          raw: combined.data.nextPlan,
          profile,
          data,
          cycleNumber: nextCycleNumber,
          startDate,
          scheduledDates: anonPayload.scheduledDates,
        })
        if (!valAnalysis.ok || !valPlan.ok) {
          fallbackReason = !valAnalysis.ok ? valAnalysis.reason : (valPlan as { ok: false; reason: string }).reason
          ledgerStatus = "fallback"
        } else {
          chosenReport = {
            id: "",
            cycleId: currentCycle?.id ?? "",
            cycleNumber: prevCycleNumber,
            reportDate: today,
            factualMetrics: factualMetrics!,
            aiAnalysis: valAnalysis.analysis,
            source: "deepseek",
            modelUsed,
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            cachedTokens: usage.cachedTokens,
            estimatedCostUsd: usage.estimatedCostUsd,
          }
          chosenCycle = {
            id: "",
            cycleNumber: nextCycleNumber,
            status: "active",
            startDate,
            endDate: valPlan.plan.endDate,
            source: "deepseek",
            modelUsed,
            goals: valPlan.goals,
            planPayload: valPlan.plan,
            coachSummary: valPlan.plan.summary,
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            cachedTokens: usage.cachedTokens,
            estimatedCostUsd: usage.estimatedCostUsd,
          }
        }
      }
    }
  }

  // Safe deterministic fallback if AI didn't produce a validated result
  if (!chosenCycle) {
    const algo = buildAlgorithmicCyclePlan({
      profile,
      data,
      cycleNumber: nextCycleNumber,
      startDate,
    })
    chosenCycle = algo.cycle
    if (action === "analyze_and_next_cycle" && !chosenReport) {
      chosenReport = {
        id: "",
        cycleId: currentCycle?.id ?? "",
        cycleNumber: prevCycleNumber,
        reportDate: today,
        factualMetrics: factualMetrics!,
        aiAnalysis: buildAlgorithmicCycleAnalysis(factualMetrics!),
        source: "algorithm",
      }
    }
  }

  // 5. Persist everything cleanly to Supabase (RLS owner-scoped)
  // Mark any previously active cycle as completed when advancing to a higher cycle number
  if (currentCycle && currentCycle.id && currentCycle.cycleNumber < chosenCycle.cycleNumber) {
    await api
      .from("training_cycles")
      .update({ status: "completed" })
      .eq("id", currentCycle.id)
      .eq("user_id", user.id)
  }

  // Build & persist normalized training_plans version reflecting this cycle
  const updatedData: Data = {
    ...data,
    settings: {
      ...settings,
      needsCalibration: false,
      activeCycle: chosenCycle,
      profile: { ...profile, start: startDate },
    },
  }
  const snapshot = buildMonthlyPlanSnapshot(
    updatedData,
    startDate,
    action === "analyze_and_next_cycle" ? "recalibration" : "calibration",
  )

  let persistedPlanId: string | null = null
  let persistedPlanVersion: number | undefined
  if (snapshot) {
    const planUpsert = await upsertPlanSnapshot(api, user.id, snapshot)
    if (!planUpsert.error) {
      persistedPlanId = planUpsert.planId ?? null
      persistedPlanVersion = planUpsert.version
      chosenCycle.planVersion = persistedPlanVersion
    }
  }

  // Upsert training_cycles row
  const { data: cycleRow, error: cycleErr } = await api
    .from("training_cycles")
    .upsert(
      {
        user_id: user.id,
        cycle_number: chosenCycle.cycleNumber,
        status: "active",
        start_date: chosenCycle.startDate,
        end_date: chosenCycle.endDate,
        plan_id: persistedPlanId,
        plan_version: persistedPlanVersion ?? null,
        source: chosenCycle.source,
        model_used: chosenCycle.modelUsed ?? "",
        goals: chosenCycle.goals,
        plan_payload: chosenCycle.planPayload,
        coach_summary: chosenCycle.coachSummary.slice(0, 4000),
        prompt_tokens: chosenCycle.promptTokens ?? 0,
        completion_tokens: chosenCycle.completionTokens ?? 0,
        cached_tokens: chosenCycle.cachedTokens ?? 0,
        estimated_cost_usd: chosenCycle.estimatedCostUsd ?? 0,
      },
      { onConflict: "user_id,cycle_number" },
    )
    .select("id, created_at")
    .single()

  if (cycleErr || !cycleRow) {
    return Response.json(
      { error: cycleErr?.message ?? "cycle_persist_failed" },
      { status: 502, headers: noStoreHeaders },
    )
  }
  chosenCycle.id = String(cycleRow.id)
  chosenCycle.createdAt = String(cycleRow.created_at)

  // Ensure a cycle row exists to attach cycle_report to (for accounts migrating from pre-cycle history)
  if (chosenReport) {
    let reportCycleId = currentCycle?.id
    if (!reportCycleId) {
      const { data: prevRow } = await api
        .from("training_cycles")
        .upsert(
          {
            user_id: user.id,
            cycle_number: prevCycleNumber,
            status: "completed",
            start_date: prevCycleStart,
            end_date: prevCycleEnd,
            source: "algorithm",
            goals: currentCycle?.goals ?? {},
            plan_payload: currentCycle?.planPayload ?? {},
            coach_summary: "Завершённый цикл",
          },
          { onConflict: "user_id,cycle_number" },
        )
        .select("id")
        .single()
      reportCycleId = prevRow?.id ? String(prevRow.id) : chosenCycle.id
    }
    chosenReport.cycleId = reportCycleId

    const { data: repRow } = await api
      .from("cycle_reports")
      .upsert(
        {
          cycle_id: reportCycleId,
          user_id: user.id,
          report_date: chosenReport.reportDate,
          factual_metrics: chosenReport.factualMetrics,
          ai_analysis: chosenReport.aiAnalysis,
          source: chosenReport.source,
          model_used: chosenReport.modelUsed ?? "",
          prompt_tokens: chosenReport.promptTokens ?? 0,
          completion_tokens: chosenReport.completionTokens ?? 0,
          cached_tokens: chosenReport.cachedTokens ?? 0,
          estimated_cost_usd: chosenReport.estimatedCostUsd ?? 0,
        },
        { onConflict: "cycle_id" },
      )
      .select("id")
      .single()

    if (repRow?.id) chosenReport.id = String(repRow.id)
  }

  // Update user_profiles so needs_calibration=false and program_start=startDate persist cleanly
  await api
    .from("user_profiles")
    .update({
      needs_calibration: false,
      program_start: startDate,
    })
    .eq("user_id", user.id)

  const responsePayload = {
    ok: true as const,
    action,
    source: chosenCycle.source,
    modelUsed: modelUsed || null,
    ...(fallbackReason ? { fallbackReason } : {}),
    cycle: chosenCycle,
    ...(chosenReport ? { report: chosenReport } : {}),
    usage,
    latencyMs,
    cached: false,
  }

  // Record audit & idempotency entry in ai_usage_ledger
  await api.from("ai_usage_ledger").upsert(
    {
      user_id: user.id,
      action,
      idempotency_key: idempotencyKey,
      status: ledgerStatus,
      model: modelUsed || "",
      prompt_tokens: usage.promptTokens,
      completion_tokens: usage.completionTokens,
      cached_tokens: usage.cachedTokens,
      estimated_cost_usd: usage.estimatedCostUsd,
      latency_ms: latencyMs,
      error_code: fallbackReason,
      response_payload: responsePayload,
    },
    { onConflict: "user_id,action,idempotency_key" },
  )

  return Response.json(responsePayload, { headers: noStoreHeaders })
}
