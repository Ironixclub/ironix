import { z } from "zod"
import { extractClientIp, loginUsernameAccount } from "@/lib/auth-server"
import { noStoreHeaders } from "@/lib/server-supabase"

const loginBodySchema = z.object({
  username: z.string().max(254).optional(),
  identifier: z.string().max(254).optional(),
  password: z.string().max(200),
})

export async function POST(req: Request) {
  const parsed = loginBodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_payload", message: "Введите username и пароль." },
      { status: 400, headers: noStoreHeaders },
    )
  }

  const identifier = (parsed.data.identifier ?? parsed.data.username ?? "").trim()
  const result = await loginUsernameAccount({
    identifier,
    password: parsed.data.password,
    clientIp: extractClientIp(req),
  })

  if (!result.ok) {
    const headers: Record<string, string> = { ...noStoreHeaders }
    if (result.retryAfterSec) headers["Retry-After"] = String(result.retryAfterSec)
    return Response.json(
      { error: result.code, message: result.message },
      { status: result.status, headers },
    )
  }

  return Response.json(
    {
      ok: true,
      session: result.session,
      account: result.account,
    },
    { status: result.status, headers: noStoreHeaders },
  )
}
