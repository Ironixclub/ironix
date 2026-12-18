import { gemini, handleAI } from "../../../lib/ai-server"
export async function POST(request: Request) {
  const key = process.env.GEMINI_API_KEY
  return handleAI(request, "mentor", key ? gemini(key) : undefined)
}

export async function GET() {
  return Response.json(
    { enabled: !!process.env.GEMINI_API_KEY },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
