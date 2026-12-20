import { configuredProvider, handleAI } from "../../../lib/ai-server"
export async function POST(request: Request) {
  return handleAI(request, "food", configuredProvider(process.env.IRONIX_AI_PROVIDER))
}
