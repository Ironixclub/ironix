import { createHash, randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { createAdminSupabase } from "./server-supabase"
import {
  isTechnicalAuthEmail,
  makeTechnicalEmail,
  normalizeUsername,
  validatePassword,
  validateUsername,
} from "./username"

export type AuthSessionPayload = {
  access_token: string
  refresh_token: string
  expires_at?: number
  expires_in: number
  token_type: string
}

export type AuthAccountSummary = {
  id: string
  username: string | null
  hasVerifiedEmail: boolean
  recoveryEmail: string | null
}

export type AuthActionResult =
  | {
      ok: true
      status: 200 | 201
      session: AuthSessionPayload
      account: AuthAccountSummary
    }
  | {
      ok: false
      status: 400 | 401 | 409 | 429 | 502 | 503
      code: string
      message: string
      retryAfterSec?: number
    }

type MemoryBucket = {
  attempts: number
  windowStartedAt: number
  blockedUntil: number
}

const memoryBuckets = new Map<string, MemoryBucket>()

export function clearMemoryRateLimitsForTest() {
  memoryBuckets.clear()
}

export function hashBucketPart(raw: string): string {
  const salt = process.env.NEXT_PUBLIC_SUPABASE_URL || "ironix-auth"
  return createHash("sha256").update(`${salt}:${raw}`).digest("hex").slice(0, 40)
}

export function extractClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")
  if (fwd) {
    const first = fwd.split(",")[0]?.trim()
    if (first) return first
  }
  const realIp = req.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp
  return "unknown"
}

export function createPublicAuthSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key || !URL.canParse(url) || !/^https?:\/\//i.test(url)) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

async function consumeRateLimit(
  admin: SupabaseClient,
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
  blockMs: number,
  nowMs = Date.now(),
): Promise<{ allowed: true } | { allowed: false; retryAfterSec: number }> {
  // Fast in-memory check first
  const mem = memoryBuckets.get(bucketKey)
  if (mem && mem.blockedUntil > nowMs) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((mem.blockedUntil - nowMs) / 1000)) }
  }

  let attempts = mem && nowMs - mem.windowStartedAt < windowMs ? mem.attempts : 0
  let windowStart = mem && nowMs - mem.windowStartedAt < windowMs ? mem.windowStartedAt : nowMs

  // Reconcile with persistent Supabase table across serverless instances
  try {
    const { data: row } = await admin
      .from("auth_rate_limits")
      .select("attempts, window_started_at, blocked_until")
      .eq("bucket_key", bucketKey)
      .maybeSingle()

    if (row) {
      const dbBlocked = row.blocked_until ? Date.parse(String(row.blocked_until)) : 0
      if (dbBlocked > nowMs) {
        memoryBuckets.set(bucketKey, {
          attempts: Number(row.attempts ?? maxAttempts),
          windowStartedAt: row.window_started_at ? Date.parse(String(row.window_started_at)) : nowMs,
          blockedUntil: dbBlocked,
        })
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((dbBlocked - nowMs) / 1000)) }
      }
      const dbWindowStart = row.window_started_at ? Date.parse(String(row.window_started_at)) : nowMs
      if (nowMs - dbWindowStart < windowMs) {
        attempts = Math.max(attempts, Number(row.attempts ?? 0))
        windowStart = Math.min(windowStart, dbWindowStart)
      }
    }
  } catch {
    // Keep memory protection active even if rate-limit table lookup fails
  }

  const nextAttempts = attempts + 1
  const blockedUntil = nextAttempts > maxAttempts ? nowMs + blockMs : 0
  memoryBuckets.set(bucketKey, {
    attempts: nextAttempts,
    windowStartedAt: windowStart,
    blockedUntil,
  })

  // Keep memory map bounded
  if (memoryBuckets.size > 5000) {
    for (const [k, v] of memoryBuckets) {
      if (nowMs - v.windowStartedAt > windowMs && v.blockedUntil <= nowMs) {
        memoryBuckets.delete(k)
      }
    }
  }

  try {
    await admin.from("auth_rate_limits").upsert(
      {
        bucket_key: bucketKey,
        attempts: nextAttempts,
        window_started_at: new Date(windowStart).toISOString(),
        blocked_until: blockedUntil ? new Date(blockedUntil).toISOString() : null,
      },
      { onConflict: "bucket_key" },
    )
  } catch {
    // Non-fatal if DB write fails; in-memory bucket still applies
  }

  if (blockedUntil > nowMs) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((blockedUntil - nowMs) / 1000)) }
  }
  return { allowed: true }
}

async function clearRateLimit(admin: SupabaseClient, bucketKey: string) {
  memoryBuckets.delete(bucketKey)
  try {
    await admin.from("auth_rate_limits").delete().eq("bucket_key", bucketKey)
  } catch {
    // ignore
  }
}

export type AuthServiceDeps = {
  admin?: SupabaseClient | null
  publicClient?: SupabaseClient | null
  nowMs?: number
  randomId?: () => string
}

export async function registerUsernameAccount(
  input: {
    username: string
    password: string
    confirmPassword?: string
    clientIp: string
  },
  deps?: AuthServiceDeps,
): Promise<AuthActionResult> {
  const uCheck = validateUsername(input.username)
  if (!uCheck.ok) {
    return { ok: false, status: 400, code: uCheck.code, message: uCheck.message }
  }
  const pCheck =
    input.confirmPassword !== undefined
      ? validatePassword(input.password, input.confirmPassword)
      : validatePassword(input.password)
  if (!pCheck.ok) {
    return { ok: false, status: 400, code: pCheck.code, message: pCheck.message }
  }

  const admin = deps?.admin !== undefined ? deps.admin : createAdminSupabase()
  const publicClient =
    deps?.publicClient !== undefined ? deps.publicClient : createPublicAuthSupabase()
  if (!admin || !publicClient) {
    return {
      ok: false,
      status: 503,
      code: "auth_server_unconfigured",
      message: "Серверная регистрация временно недоступна: не настроен ключ сервера Supabase.",
    }
  }

  const nowMs = deps?.nowMs ?? Date.now()
  const ipBucket = `reg:ip:${hashBucketPart(input.clientIp)}`
  const ipLimit = await consumeRateLimit(admin, ipBucket, 12, 15 * 60_000, 15 * 60_000, nowMs)
  if (!ipLimit.allowed) {
    return {
      ok: false,
      status: 429,
      code: "rate_limited",
      message: "Слишком много попыток регистрации. Подождите немного и попробуйте снова.",
      retryAfterSec: ipLimit.retryAfterSec,
    }
  }

  // Fast pre-check for existing username (DB unique constraint enforces final atomicity)
  const { data: existingIdentity, error: checkErr } = await admin
    .from("user_identities")
    .select("user_id")
    .eq("username_normalized", uCheck.normalized)
    .maybeSingle()

  if (checkErr) {
    console.error("[ironix-auth] register lookup_failed", { code: checkErr.code ?? "unknown" })
    return {
      ok: false,
      status: 502,
      code: "lookup_failed",
      message: "Не удалось проверить доступность никнейма. Попробуйте позже.",
    }
  }
  if (existingIdentity) {
    return {
      ok: false,
      status: 409,
      code: "username_taken",
      message: "Этот никнейм уже занят. Выберите другой.",
    }
  }

  // Create real Supabase Auth user via server Admin API (no email sent; global confirmation setting untouched)
  const techEmail = makeTechnicalEmail((deps?.randomId ?? randomUUID)())
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: techEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      username: uCheck.username,
      username_normalized: uCheck.normalized,
      auth_kind: "username",
    },
  })

  if (createErr || !created.user) {
    console.error("[ironix-auth] register auth_create_failed", {
      code: createErr?.code ?? "unknown",
      status: createErr?.status ?? 0,
    })
    return {
      ok: false,
      status: 502,
      code: "auth_create_failed",
      message: "Не удалось создать аккаунт. Попробуйте ещё раз.",
    }
  }

  const userId = created.user.id

  // Atomically claim unique normalized username in DB; rollback auth user on race conflict
  const { error: idInsertErr } = await admin.from("user_identities").insert({
    user_id: userId,
    username: uCheck.username,
    username_normalized: uCheck.normalized,
    auth_email: techEmail,
    has_verified_email: false,
  })

  if (idInsertErr) {
    try {
      await admin.auth.admin.deleteUser(userId)
    } catch {
      /* ignore rollback error */
    }
    const isConflict =
      idInsertErr.code === "23505" ||
      String(idInsertErr.message || "").toLowerCase().includes("duplicate")
    if (!isConflict) {
      console.error("[ironix-auth] register identity_insert_failed", {
        code: idInsertErr.code ?? "unknown",
      })
    }
    return isConflict
      ? {
          ok: false,
          status: 409,
          code: "username_taken",
          message: "Этот никнейм уже занят. Выберите другой.",
        }
      : {
          ok: false,
          status: 502,
          code: "identity_insert_failed",
          message: "Не удалось сохранить аккаунт. Попробуйте ещё раз.",
        }
  }

  // Mirror username on user_profiles so profile exports & sync know the username immediately
  const { error: profileUpsertErr } = await admin.from("user_profiles").upsert(
    {
      user_id: userId,
      username: uCheck.username,
      username_normalized: uCheck.normalized,
    },
    { onConflict: "user_id" },
  )
  if (profileUpsertErr) {
    try {
      await admin.auth.admin.deleteUser(userId)
    } catch {
      /* ignore rollback error */
    }
    const isProfileConflict =
      profileUpsertErr.code === "23505" ||
      String(profileUpsertErr.message || "").toLowerCase().includes("duplicate")
    if (!isProfileConflict) {
      console.error("[ironix-auth] register profile_init_failed", {
        code: profileUpsertErr.code ?? "unknown",
      })
    }
    return isProfileConflict
      ? {
          ok: false,
          status: 409,
          code: "username_taken",
          message: "Этот никнейм уже занят. Выберите другой.",
        }
      : {
          ok: false,
          status: 502,
          code: "profile_init_failed",
          message: "Не удалось инициализировать профиль. Попробуйте ещё раз.",
        }
  }

  // Sign in immediately with real Supabase Auth session
  const { data: signed, error: signErr } = await publicClient.auth.signInWithPassword({
    email: techEmail,
    password: input.password,
  })

  if (signErr || !signed.session) {
    console.error("[ironix-auth] register post_register_signin_failed", {
      code: signErr?.code ?? "unknown",
      status: signErr?.status ?? 0,
    })
    return {
      ok: false,
      status: 502,
      code: "post_register_signin_failed",
      message: "Аккаунт создан, но не удалось открыть сессию. Попробуйте войти по вашему никнейму и паролю.",
    }
  }

  return {
    ok: true,
    status: 201,
    session: {
      access_token: signed.session.access_token,
      refresh_token: signed.session.refresh_token,
      expires_at: signed.session.expires_at,
      expires_in: signed.session.expires_in,
      token_type: signed.session.token_type,
    },
    account: {
      id: userId,
      username: uCheck.username,
      hasVerifiedEmail: false,
      recoveryEmail: null,
    },
  }
}

export async function loginUsernameAccount(
  input: {
    identifier: string
    password: string
    clientIp: string
  },
  deps?: AuthServiceDeps,
): Promise<AuthActionResult> {
  const rawIdentifier = input.identifier.trim()
  if (!rawIdentifier || !input.password) {
    return {
      ok: false,
      status: 400,
      code: "credentials_required",
      message: "Введите никнейм и пароль.",
    }
  }
  if (input.password.length > 128) {
    return {
      ok: false,
      status: 401,
      code: "invalid_credentials",
      message: "Неверный никнейм или пароль.",
    }
  }

  const admin = deps?.admin !== undefined ? deps.admin : createAdminSupabase()
  const publicClient =
    deps?.publicClient !== undefined ? deps.publicClient : createPublicAuthSupabase()
  if (!admin || !publicClient) {
    return {
      ok: false,
      status: 503,
      code: "auth_server_unconfigured",
      message: "Серверный вход временно недоступен: не настроен ключ сервера Supabase.",
    }
  }

  const nowMs = deps?.nowMs ?? Date.now()
  const isEmailInput = rawIdentifier.includes("@")
  const normalizedKey = isEmailInput
    ? rawIdentifier.toLowerCase()
    : normalizeUsername(rawIdentifier)

  const ipBucket = `login:ip:${hashBucketPart(input.clientIp)}`
  const userBucket = `login:id:${hashBucketPart(normalizedKey)}`

  const [ipLimit, userLimit] = await Promise.all([
    consumeRateLimit(admin, ipBucket, 20, 15 * 60_000, 15 * 60_000, nowMs),
    consumeRateLimit(admin, userBucket, 8, 15 * 60_000, 15 * 60_000, nowMs),
  ])

  if (!ipLimit.allowed || !userLimit.allowed) {
    const retryAfterSec = Math.max(
      !ipLimit.allowed ? ipLimit.retryAfterSec : 0,
      !userLimit.allowed ? userLimit.retryAfterSec : 0,
    )
    return {
      ok: false,
      status: 429,
      code: "rate_limited",
      message: "Слишком много попыток входа. Подождите несколько минут и попробуйте снова.",
      retryAfterSec,
    }
  }

  // Never allow logging in directly with an internal technical email address
  if (isEmailInput && isTechnicalAuthEmail(rawIdentifier)) {
    return {
      ok: false,
      status: 401,
      code: "invalid_credentials",
      message: "Неверный никнейм или пароль.",
    }
  }

  let authEmailToUse: string | null = null
  let resolvedUsername: string | null = null
  let hasVerifiedEmail = false
  let recoveryEmail: string | null = null

  if (isEmailInput) {
    // Backward compatibility for existing email-based accounts
    authEmailToUse = rawIdentifier.toLowerCase()
    hasVerifiedEmail = true
    recoveryEmail = authEmailToUse
  } else {
    const { data: identity, error: idErr } = await admin
      .from("user_identities")
      .select("user_id, username, auth_email, has_verified_email, recovery_email")
      .eq("username_normalized", normalizedKey)
      .maybeSingle()

    if (idErr) {
      console.error("[ironix-auth] login lookup_failed", { code: idErr.code ?? "unknown" })
      return {
        ok: false,
        status: 502,
        code: "lookup_failed",
        message: "Не удалось выполнить вход. Попробуйте позже.",
      }
    }

    if (!identity) {
      // Unified error message to prevent username enumeration
      return {
        ok: false,
        status: 401,
        code: "invalid_credentials",
        message: "Неверный никнейм или пароль.",
      }
    }

    // Check current auth.users email via admin in case the user later added & confirmed a recovery email
    let liveAuthEmail = String(identity.auth_email)
    try {
      const { data: liveUser } = await admin.auth.admin.getUserById(String(identity.user_id))
      if (liveUser?.user?.email && liveUser.user.email !== liveAuthEmail) {
        liveAuthEmail = liveUser.user.email
        const verified =
          !isTechnicalAuthEmail(liveAuthEmail) && Boolean(liveUser.user.email_confirmed_at)
        await admin
          .from("user_identities")
          .update({
            auth_email: liveAuthEmail,
            has_verified_email: verified,
            recovery_email: verified ? liveAuthEmail : identity.recovery_email,
          })
          .eq("user_id", identity.user_id)
      }
    } catch {
      // Fall back to stored auth_email
    }

    authEmailToUse = liveAuthEmail
    resolvedUsername = String(identity.username)
    hasVerifiedEmail = Boolean(identity.has_verified_email) || !isTechnicalAuthEmail(liveAuthEmail)
    recoveryEmail =
      (identity.recovery_email as string | null) ??
      (!isTechnicalAuthEmail(liveAuthEmail) ? liveAuthEmail : null)
  }

  const { data: signed, error: signErr } = await publicClient.auth.signInWithPassword({
    email: authEmailToUse,
    password: input.password,
  })

  if (signErr || !signed.session || !signed.user) {
    if (signErr?.code === "email_not_confirmed") {
      return {
        ok: false,
        status: 401,
        code: "email_not_confirmed",
        message: "Подтвердите адрес электронной почты по ссылке из письма.",
      }
    }
    return {
      ok: false,
      status: 401,
      code: "invalid_credentials",
      message: "Неверный никнейм или пароль.",
    }
  }

  // Successful login resets per-identifier brute-force counter
  await clearRateLimit(admin, userBucket)

  if (!resolvedUsername) {
    const { data: idRow } = await admin
      .from("user_identities")
      .select("username, has_verified_email, recovery_email")
      .eq("user_id", signed.user.id)
      .maybeSingle()
    if (idRow) {
      resolvedUsername = String(idRow.username)
      hasVerifiedEmail = Boolean(idRow.has_verified_email) || !isTechnicalAuthEmail(signed.user.email)
      recoveryEmail =
        (idRow.recovery_email as string | null) ??
        (!isTechnicalAuthEmail(signed.user.email) ? (signed.user.email ?? null) : null)
    }
  }

  // Defensively ensure user_profiles mirrors the authoritative username without overwriting existing data
  if (resolvedUsername) {
    try {
      const { data: profRow } = await admin
        .from("user_profiles")
        .select("user_id, username_normalized")
        .eq("user_id", signed.user.id)
        .maybeSingle()
      const norm = normalizeUsername(resolvedUsername)
      if (!profRow) {
        await admin.from("user_profiles").upsert(
          { user_id: signed.user.id, username: resolvedUsername, username_normalized: norm },
          { onConflict: "user_id" },
        )
      } else if (!profRow.username_normalized) {
        await admin
          .from("user_profiles")
          .update({ username: resolvedUsername, username_normalized: norm })
          .eq("user_id", signed.user.id)
      }
    } catch {
      // Non-fatal mirror sync
    }
  }

  return {
    ok: true,
    status: 200,
    session: {
      access_token: signed.session.access_token,
      refresh_token: signed.session.refresh_token,
      expires_at: signed.session.expires_at,
      expires_in: signed.session.expires_in,
      token_type: signed.session.token_type,
    },
    account: {
      id: signed.user.id,
      username: resolvedUsername,
      hasVerifiedEmail,
      recoveryEmail,
    },
  }
}
