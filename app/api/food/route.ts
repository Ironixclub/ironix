import { gemini, handleAI } from "../../../lib/ai-server"
export async function POST(request: Request) {
  const key = process.env.GEMINI_API_KEY
  return handleAI(request, "food", key ? gemini(key) : undefined)
}
