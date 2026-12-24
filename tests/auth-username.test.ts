import { test } from "node:test"
import assert from "node:assert/strict"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
  isTechnicalAuthEmail,
  makeTechnicalEmail,
  normalizeUsername,
  validatePassword,
  validateUsername,
} from "../lib/username"
import {
  clearMemoryRateLimitsForTest,
  loginUsernameAccount,
  registerUsernameAccount,
} from "../lib/auth-server"

test("username and password validation enforce case-insensitive rules and reserved names", () => {
  const ok = validateUsername("  @Alex_Fit-01  ")
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.username, "Alex_Fit-01")
    assert.equal(ok.normalized, "alex_fit-01")
  }
  assert.equal(normalizeUsername("  Alex_Fit "), "alex_fit")

  for (const bad of ["", "ab", "a".repeat(25), "_bad", "bad_", "bad..name", "bad name", "a@b.com", "кириллица", "admin", "IRONIX"]) {
    assert.equal(validateUsername(bad).ok, false, `Expected invalid username: ${bad}`)
  }

  assert.equal(validatePassword("1234567").ok, false)
  assert.equal(validatePassword("        ").ok, false)
  assert.equal(validatePassword("ValidPass123", "OtherPass123").ok, false)
  assert.equal(validatePassword("ValidPass123", "ValidPass123").ok, true)

  const tech = makeTechnicalEmail("12345678-1234-4123-8123-123456789abc")
  assert.equal(isTechnicalAuthEmail(tech), true)
  assert.equal(isTechnicalAuthEmail("user@example.com"), false)
})

function makeMockAuthClients() {
  const identities = new Map<
    string,
    {
      user_id: string
      username: string
      username_normalized: string
      auth_email: string
      has_verified_email: boolean
      recovery_email: string | null
    }
  >()
  const usersByEmail = new Map<string, { id: string; email: string; password: string }>()
  const deletedUserIds: string[] = []
  let nextSeq = 1
  let forceIdentityConflictOnce = false

  const admin = {
    auth: {
      admin: {
        async createUser(args: { email: string; password: string; email_confirm?: boolean }) {
          assert.equal(args.email_confirm, true, "Server createUser must set email_confirm: true without sending mail")
          assert.equal(isTechnicalAuthEmail(args.email), true)
          const id = `00000000-0000-4000-8000-${String(nextSeq++).padStart(12, "0")}`
          usersByEmail.set(args.email, { id, email: args.email, password: args.password })
          return { data: { user: { id, email: args.email } }, error: null }
        },
        async deleteUser(id: string) {
          deletedUserIds.push(id)
          for (const [k, v] of usersByEmail) {
            if (v.id === id) usersByEmail.delete(k)
          }
          return { data: {}, error: null }
        },
        async getUserById(id: string) {
          for (const u of usersByEmail.values()) {
            if (u.id === id) return { data: { user: { id: u.id, email: u.email } }, error: null }
          }
          return { data: { user: null }, error: null }
        },
      },
    },
    from(table: string) {
      return {
        select() {
          return {
            eq(col: string, val: string) {
              return {
                async maybeSingle() {
                  if (table === "user_identities") {
                    for (const row of identities.values()) {
                      if ((col === "username_normalized" && row.username_normalized === val) || (col === "user_id" && row.user_id === val)) {
                        return { data: row, error: null }
                      }
                    }
                  }
                  return { data: null, error: null }
                },
              }
            },
          }
        },
        async insert(row: Record<string, unknown>) {
          if (table === "user_identities") {
            const norm = String(row.username_normalized)
            if (forceIdentityConflictOnce) {
              forceIdentityConflictOnce = false
              return { error: { code: "23505", message: "duplicate key" } }
            }
            if (identities.has(norm)) {
              return { error: { code: "23505", message: "duplicate key" } }
            }
            identities.set(norm, {
              user_id: String(row.user_id),
              username: String(row.username),
              username_normalized: norm,
              auth_email: String(row.auth_email),
              has_verified_email: Boolean(row.has_verified_email),
              recovery_email: null,
            })
          }
          return { error: null }
        },
        async upsert() {
          return { error: null }
        },
        update() {
          return { eq: async () => ({ error: null }) }
        },
        delete() {
          return { eq: async () => ({ error: null }) }
        },
      }
    },
  } as unknown as SupabaseClient

  const publicClient = {
    auth: {
      async signInWithPassword(args: { email: string; password: string }) {
        const u = usersByEmail.get(args.email)
        if (!u || u.password !== args.password) {
          return { data: { session: null, user: null }, error: { code: "invalid_credentials" } }
        }
        return {
          data: {
            user: { id: u.id, email: u.email },
            session: {
              access_token: `at-${u.id}`,
              refresh_token: `rt-${u.id}`,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              expires_in: 3600,
              token_type: "bearer",
            },
          },
          error: null,
        }
      },
    },
  } as unknown as SupabaseClient

  return {
    admin,
    publicClient,
    deletedUserIds,
    setForceConflictOnce: () => {
      forceIdentityConflictOnce = true
    },
  }
}

test("register & login adapter enforces case-insensitive uniqueness, rollback on race, unified errors, and brute-force rate limits", async () => {
  clearMemoryRateLimitsForTest()
  const { admin, publicClient, deletedUserIds, setForceConflictOnce } = makeMockAuthClients()

  // 1. Register new username account
  const reg = await registerUsernameAccount(
    {
      username: "Alex_Runner",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      clientIp: "10.0.0.1",
    },
    { admin, publicClient },
  )
  assert.equal(reg.ok, true)
  if (reg.ok) {
    assert.equal(reg.status, 201)
    assert.equal(reg.account.username, "Alex_Runner")
    assert.equal(reg.account.hasVerifiedEmail, false)
    assert.ok(reg.session.access_token.startsWith("at-"))
  }

  // 2. Duplicate username in different case is rejected with 409
  const dup = await registerUsernameAccount(
    {
      username: "alex_runner",
      password: "AnotherPassword123!",
      confirmPassword: "AnotherPassword123!",
      clientIp: "10.0.0.2",
    },
    { admin, publicClient },
  )
  assert.equal(dup.ok, false)
  if (!dup.ok) {
    assert.equal(dup.status, 409)
    assert.equal(dup.code, "username_taken")
  }

  // 3. Race conflict on DB unique index rolls back auth user via deleteUser
  setForceConflictOnce()
  const raced = await registerUsernameAccount(
    {
      username: "Race_User",
      password: "AnotherPassword123!",
      confirmPassword: "AnotherPassword123!",
      clientIp: "10.0.0.3",
    },
    { admin, publicClient },
  )
  assert.equal(raced.ok, false)
  if (!raced.ok) assert.equal(raced.status, 409)
  assert.equal(deletedUserIds.length, 1, "Orphaned auth user must be deleted on username race conflict")

  // 4. Case-insensitive login succeeds
  const loginOk = await loginUsernameAccount(
    {
      identifier: "ALEX_RUNNER",
      password: "StrongPassword123!",
      clientIp: "10.0.0.1",
    },
    { admin, publicClient },
  )
  assert.equal(loginOk.ok, true)
  if (loginOk.ok) {
    assert.equal(loginOk.account.username, "Alex_Runner")
  }

  // 5. Direct login with technical @u.ironix.club email is rejected
  const techLogin = await loginUsernameAccount(
    {
      identifier: "u.1234@u.ironix.club",
      password: "StrongPassword123!",
      clientIp: "10.0.0.4",
    },
    { admin, publicClient },
  )
  assert.equal(techLogin.ok, false)
  if (!techLogin.ok) assert.equal(techLogin.status, 401)

  // 6. Wrong password and unknown user return identical 401 code/message
  const wrongPass = await loginUsernameAccount(
    { identifier: "alex_runner", password: "WrongPassword!", clientIp: "10.0.0.5" },
    { admin, publicClient },
  )
  const unknownUser = await loginUsernameAccount(
    { identifier: "nobody_here", password: "WrongPassword!", clientIp: "10.0.0.6" },
    { admin, publicClient },
  )
  assert.equal(wrongPass.ok, false)
  assert.equal(unknownUser.ok, false)
  if (!wrongPass.ok && !unknownUser.ok) {
    assert.equal(wrongPass.status, 401)
    assert.equal(unknownUser.status, 401)
    assert.equal(wrongPass.message, unknownUser.message)
  }

  // 7. Brute-force rate limiting triggers 429 after 8 failed attempts
  clearMemoryRateLimitsForTest()
  let lastStatus = 0
  for (let i = 0; i < 9; i++) {
    const res = await loginUsernameAccount(
      { identifier: "alex_runner", password: "WrongPassword!", clientIp: "10.0.0.99" },
      { admin, publicClient },
    )
    assert.equal(res.ok, false)
    if (!res.ok) lastStatus = res.status
  }
  assert.equal(lastStatus, 429)
})
