import type { AnonymizedCoachPayload } from "./cycle"

export type DeepSeekUsage = {
  promptTokens: number
  completionTokens: number
  cachedTokens: number
  estimatedCostUsd: number
}

export type DeepSeekCallResult =
  | {
      ok: true
      model: string
      data: unknown
      usage: DeepSeekUsage
      latencyMs: number
    }
  | {
      ok: false
      model: string
      errorCode:
        | "missing_api_key"
        | "http_error"
        | "insufficient_balance"
        | "rate_limited"
        | "timeout"
        | "empty_response"
        | "invalid_json"
        | "network_error"
      httpStatus?: number
      usage: DeepSeekUsage
      latencyMs: number
    }

export type DeepSeekConfig = {
  apiKey: string
  model: string
  baseUrl: string
  timeoutMs: number
  maxCostUsd: number
  maxRequestsPerUserDay: number
  thinkingEnabled: boolean
}

export function getDeepSeekConfig(): DeepSeekConfig {
  const apiKey = (process.env.DEEPSEEK_API_KEY ?? "").trim()
  const model = (process.env.DEEPSEEK_MODEL ?? "").trim() || "deepseek-flash"
  const baseUrl = (process.env.DEEPSEEK_BASE_URL ?? "").trim().replace(/\/+$/, "") || "https://api.deepseek.com"
  const timeoutMs = Math.min(90_000, Math.max(10_000, Number(process.env.DEEPSEEK_TIMEOUT_MS) || 45_000))
  const maxCostUsd = Math.min(20, Math.max(0.05, Number(process.env.DEEPSEEK_MAX_COST_USD) || 1.5))
  const maxRequestsPerUserDay = Math.min(
    30,
    Math.max(1, Number(process.env.DEEPSEEK_MAX_REQUESTS_PER_USER_DAY) || 5),
  )
  const thinkingEnabled = (process.env.DEEPSEEK_THINKING ?? "").trim().toLowerCase() === "enabled"
  return {
    apiKey,
    model,
    baseUrl,
    timeoutMs,
    maxCostUsd,
    maxRequestsPerUserDay,
    thinkingEnabled,
  }
}

export function isDeepSeekConfigured(): boolean {
  return getDeepSeekConfig().apiKey.length >= 8
}

/**
 * Official 2026 DeepSeek peak-hour window: Mon–Fri 01:00–04:00 & 06:00–10:00 UTC.
 * Off-peak hours are 50% cheaper.
 */
export function isDeepSeekPeakUtc(now = new Date()): boolean {
  const day = now.getUTCDay() // 0 = Sun, 6 = Sat
  if (day === 0 || day === 6) return false
  const hour = now.getUTCHours()
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10)
}

export function estimateDeepSeekCostUsd(
  model: string,
  usage: { promptTokens: number; completionTokens: number; cachedTokens: number },
  now = new Date(),
): number {
  const peak = isDeepSeekPeakUtc(now)
  const isPro = model.toLowerCase().includes("pro") || model.toLowerCase().includes("reasoner")
  // Rates per 1M tokens (USD) from official DeepSeek API docs
  const cacheHitRate = isPro ? (peak ? 0.044 : 0.022) : peak ? 0.006 : 0.003
  const cacheMissRate = isPro ? (peak ? 1.32 : 0.66) : peak ? 0.3 : 0.15
  const outputRate = isPro ? (peak ? 3.96 : 1.98) : peak ? 1.2 : 0.6

  const cached = Math.max(0, Math.min(usage.promptTokens, usage.cachedTokens))
  const miss = Math.max(0, usage.promptTokens - cached)
  const out = Math.max(0, usage.completionTokens)

  const cost =
    (cached * cacheHitRate + miss * cacheMissRate + out * outputRate) / 1_000_000
  return Number(cost.toFixed(6))
}

const SYSTEM_PROMPT_INITIAL_PLAN = `Ты — персональный силовой тренер IRONIX. Составь безопасную 4-недельную программу тренировок на русском языке строго в формате JSON.

ПРАВИЛА БЕЗОПАСНОСТИ И ДАННЫХ:
1. Используй ТОЛЬКО упражнения из переданного списка allowedCatalog (строго точные строковые id).
2. НИКОГДА не назначай упражнения из blockedExerciseIds и не затрагивай группы из avoidMuscles.
3. Если athlete.isMinor=true или athlete.cautiousMode=true: максимум 2–3 рабочих подхода, 8–15 повторений, RIR >= 3, без работы до отказа, без скачков веса (>5%).
4. Учитывай calibrationBaselines: неделя 1 начинается на уровне калибровки или чуть мягче; недели 2–4 дают плавную прогрессию повторений или минимального шага (+2,5–5% максимум). Если для упражнения нет базового веса, поставь kg: null.
5. Учитывай schedule.weekdays, schedule.sessionMinutes, schedule.splitStyle, schedule.customSplit и schedule.variety (stable = стабильные упражнения, varied = разумное чередование).
6. Используй ровно даты из scheduledDates (все 4 недели).
7. Не обещай гарантированный рост или +30%. Цели — только реалистичный ориентир.

ВЕРНИ СТРОГО ВАЛИДНЫЙ JSON БЕЗ MARKDOWN-ОБЁРТКИ ПО ПРИМЕРУ:
{
  "summary": "Краткое объяснение логики программы на 4 недели (1–3 предложения).",
  "progressionRule": "Правило прогрессии по повторениям и запасу RIR.",
  "goals": {
    "strengthGuidance": "Реалистичный ориентир по рабочим весам или повторениям.",
    "focusGuidance": "Ориентир по распределению нагрузки."
  },
  "days": [
    {
      "weekNumber": 1,
      "date": "2026-12-28",
      "title": "Верх тела",
      "reason": "Фокус на технике и стартовых весах.",
      "isDeload": false,
      "exercises": [
        {
          "id": "dbbench",
          "sets": 3,
          "repsLow": 8,
          "repsHigh": 12,
          "kg": 15,
          "rest": 90,
          "rir": 2,
          "note": "Спокойный темп"
        }
      ]
    }
  ]
}`

const SYSTEM_PROMPT_ANALYZE_AND_NEXT = `Ты — персональный силовой тренер IRONIX. Проанализируй готовый фактический отчёт за завершённый месячный цикл и в том же ответе составь следующую 4-недельную программу на русском языке строго в формате JSON.

ПРАВИЛА АНАЛИЗА:
1. Опирайся ТОЛЬКО на числа из previousCycleMetrics. Не выдумывай результаты и не смешивай несопоставимые упражнения.
2. Если в insufficientData отмечена нехватка данных, честно отрази это в выводах.
3. Тон строго нейтральный и поддерживающий: НИКОГДА не обвиняй пользователя в лени, недостатке белка, сне или усилиях без данных.
4. НИКОГДА не рекомендуй тренировки через боль, экстремальные диеты или резкое повышение нагрузки (даже если пользователь превысил ориентир).
5. Учитывай painEvents (если была боль, предложи безопасную коррекцию и альтернативы) и пропуски (без «догонялок»).

ПРАВИЛА НОВОГО ПЛАНА:
1. Используй ТОЛЬКО id из allowedCatalog, не включай blockedExerciseIds и avoidMuscles.
2. Покрой все 4 недели по датам из scheduledDates. При необходимости сделай неделю 1 или 4 разгрузочной (isDeload: true).
3. Если athlete.isMinor=true или athlete.cautiousMode=true: sets <= 3, reps 8–15, rir >= 3.

ВЕРНИ СТРОГО ВАЛИДНЫЙ JSON БЕЗ MARKDOWN-ОБЁРТКИ ПО ПРИМЕРУ:
{
  "analysis": {
    "summary": "Объективное резюме месяца.",
    "observations": ["Факт 1 из метрик", "Факт 2"],
    "possibleCauses": ["Нейтральная гипотеза 1 без обвинений"],
    "recommendations": ["Практическая рекомендация 1"],
    "nextCycleFocus": "Главный акцент следующего месяца.",
    "safetyNotes": ["Напоминание о технике и восстановлении."]
  },
  "nextPlan": {
    "summary": "Логика следующего 4-недельного цикла.",
    "progressionRule": "Плавная прогрессия.",
    "goals": {
      "strengthGuidance": "Реалистичный ориентир.",
      "focusGuidance": "Приоритет групп."
    },
    "days": [
      {
        "weekNumber": 1,
        "date": "2027-01-25",
        "title": "Верх тела",
        "reason": "Плавный старт нового цикла.",
        "isDeload": false,
        "exercises": [
          {
            "id": "dbbench",
            "sets": 3,
            "repsLow": 8,
            "repsHigh": 12,
            "kg": 15,
            "rest": 90,
            "rir": 2
          }
        ]
      }
    ]
  }
}`

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error("empty_content")
  try {
    return JSON.parse(trimmed)
  } catch {
    // Strip optional ```json ... ``` fence if model wraps it
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim())
    }
    const first = trimmed.indexOf("{")
    const last = trimmed.lastIndexOf("}")
    if (first >= 0 && last > first) {
      return JSON.parse(trimmed.slice(first, last + 1))
    }
    throw new Error("invalid_json")
  }
}

export async function callDeepSeekCoach(
  payload: AnonymizedCoachPayload,
  options?: {
    config?: Partial<DeepSeekConfig>
    fetchImpl?: FetchLike
    now?: Date
  },
): Promise<DeepSeekCallResult> {
  const cfg = { ...getDeepSeekConfig(), ...(options?.config ?? {}) }
  const fetchFn = options?.fetchImpl ?? fetch
  const zeroUsage: DeepSeekUsage = {
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    estimatedCostUsd: 0,
  }

  if (!cfg.apiKey || cfg.apiKey.length < 8) {
    return {
      ok: false,
      model: cfg.model,
      errorCode: "missing_api_key",
      usage: zeroUsage,
      latencyMs: 0,
    }
  }

  const systemPrompt =
    payload.action === "analyze_and_next_cycle"
      ? SYSTEM_PROMPT_ANALYZE_AND_NEXT
      : SYSTEM_PROMPT_INITIAL_PLAN

  const userContent = JSON.stringify(payload)
  const endpoint = `${cfg.baseUrl}/chat/completions`

  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
    max_tokens: payload.action === "analyze_and_next_cycle" ? 6144 : 4608,
    thinking: { type: cfg.thinkingEnabled ? "enabled" : "disabled" },
  }
  if (!cfg.thinkingEnabled) {
    body.temperature = 0.2
  }

  const startedAt = Date.now()
  let totalPrompt = 0
  let totalCompletion = 0
  let totalCached = 0

  // At most 1 single retry ONLY on empty response or 5xx transient error (never infinite, never on 401/402/429).
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs)
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      clearTimeout(timer)

      if (res.status === 402) {
        return {
          ok: false,
          model: cfg.model,
          errorCode: "insufficient_balance",
          httpStatus: 402,
          usage: {
            promptTokens: totalPrompt,
            completionTokens: totalCompletion,
            cachedTokens: totalCached,
            estimatedCostUsd: estimateDeepSeekCostUsd(
              cfg.model,
              {
                promptTokens: totalPrompt,
                completionTokens: totalCompletion,
                cachedTokens: totalCached,
              },
              options?.now,
            ),
          },
          latencyMs: Date.now() - startedAt,
        }
      }
      if (res.status === 429) {
        return {
          ok: false,
          model: cfg.model,
          errorCode: "rate_limited",
          httpStatus: 429,
          usage: zeroUsage,
          latencyMs: Date.now() - startedAt,
        }
      }
      if (!res.ok) {
        if (res.status >= 500 && attempt === 0) continue
        return {
          ok: false,
          model: cfg.model,
          errorCode: "http_error",
          httpStatus: res.status,
          usage: zeroUsage,
          latencyMs: Date.now() - startedAt,
        }
      }

      const json = (await res.json()) as {
        model?: string
        choices?: { message?: { content?: string | null } }[]
        usage?: {
          prompt_tokens?: number
          completion_tokens?: number
          prompt_cache_hit_tokens?: number
          prompt_tokens_details?: { cached_tokens?: number }
        }
      }

      const u = json.usage ?? {}
      const pTok = Number(u.prompt_tokens ?? 0)
      const cTok = Number(u.completion_tokens ?? 0)
      const hitTok = Number(
        u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0,
      )
      totalPrompt += pTok
      totalCompletion += cTok
      totalCached += hitTok

      const resolvedModel = json.model || cfg.model
      const usage: DeepSeekUsage = {
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        cachedTokens: totalCached,
        estimatedCostUsd: estimateDeepSeekCostUsd(
          resolvedModel,
          {
            promptTokens: totalPrompt,
            completionTokens: totalCompletion,
            cachedTokens: totalCached,
          },
          options?.now,
        ),
      }

      const content = json.choices?.[0]?.message?.content ?? ""
      if (!content.trim()) {
        if (attempt === 0) continue
        return {
          ok: false,
          model: resolvedModel,
          errorCode: "empty_response",
          usage,
          latencyMs: Date.now() - startedAt,
        }
      }

      try {
        const parsed = extractJsonObject(content)
        return {
          ok: true,
          model: resolvedModel,
          data: parsed,
          usage,
          latencyMs: Date.now() - startedAt,
        }
      } catch {
        return {
          ok: false,
          model: resolvedModel,
          errorCode: "invalid_json",
          usage,
          latencyMs: Date.now() - startedAt,
        }
      }
    } catch (err) {
      clearTimeout(timer)
      const isAbort = err instanceof Error && err.name === "AbortError"
      if (isAbort) {
        return {
          ok: false,
          model: cfg.model,
          errorCode: "timeout",
          usage: {
            promptTokens: totalPrompt,
            completionTokens: totalCompletion,
            cachedTokens: totalCached,
            estimatedCostUsd: estimateDeepSeekCostUsd(
              cfg.model,
              {
                promptTokens: totalPrompt,
                completionTokens: totalCompletion,
                cachedTokens: totalCached,
              },
              options?.now,
            ),
          },
          latencyMs: Date.now() - startedAt,
        }
      }
      if (attempt === 0) continue
      return {
        ok: false,
        model: cfg.model,
        errorCode: "network_error",
        usage: zeroUsage,
        latencyMs: Date.now() - startedAt,
      }
    }
  }

  return {
    ok: false,
    model: cfg.model,
    errorCode: "network_error",
    usage: zeroUsage,
    latencyMs: Date.now() - startedAt,
  }
}
