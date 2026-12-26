import { z } from "zod"
import { extractClientIp, registerUsernameAccount } from "@/lib/auth-server"
import { noStoreHeaders } from "@/lib/server-supabase"

const registerBodySchema = z.object({
  username: z.string().max(64),
  password: z.string().max(200),
  confirmPassword: z.string().max(200).optional(),
})

export async function POST(req: Request) {
  const parsed = registerBodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_payload", message: "Проверьте введённые поля." },
      { status: 400, headers: noStoreHeaders },
    )
  }

  const result = await registerUsernameAccount({
    username: parsed.data.username,
    password: parsed.data.password,
    confirmPassword: parsed.data.confirmPassword,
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
