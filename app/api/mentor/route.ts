import { configuredProvider, handleAI } from "../../../lib/ai-server"
export async function POST(request: Request) {
  return handleAI(request, "mentor", configuredProvider(process.env.IRONIX_AI_PROVIDER))
}

export async function GET() {
  return Response.json(
    { enabled: !!configuredProvider(process.env.IRONIX_AI_PROVIDER) },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
