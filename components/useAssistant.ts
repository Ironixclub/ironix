import { useEffect, useRef, useState } from "react"
import type { ZodType } from "zod"
import { modelErrors } from "@/lib/assistance"

let clientId = ""
export function useAssistant(probe = true) {
  const [disabled, disable] = useState(false)
  useEffect(() => {
    const ctrl = new AbortController()
    if (probe && navigator.onLine)
      void fetch("/api/mentor?status=1", {
        credentials: "omit",
        cache: "no-store",
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => {
          if (!ctrl.signal.aborted && v?.enabled === false) disable(true)
        })
        .catch(() => {})
    return () => ctrl.abort()
  }, [probe])
  const current = useRef<AbortController | null>(null)
  const [busy, waiting] = useState(false),
    [error, warn] = useState("")
  useEffect(() => () => current.current?.abort(), [])
  function cancel() {
    current.current?.abort()
    current.current = null
    waiting(false)
  }
  async function send<T>(
    path: "mentor" | "food",
    body: Blob | string,
    schema: ZodType<T>,
  ): Promise<T | undefined> {
    if (current.current) return
    if (!navigator.onLine) {
      warn(modelErrors.offline)
      return
    }
    if (disabled) {
      warn(modelErrors.unavailable)
      return
    }
    const ctrl = new AbortController()
    current.current = ctrl
    waiting(true)
    warn("")
    clientId ||= crypto.randomUUID()
    let timeout = false
    const timer = setTimeout(() => {
      timeout = true
      ctrl.abort()
    }, 24000)
    try {
      const r = await fetch("/api/" + path, {
        method: "POST",
        body,
        credentials: "omit",
        cache: "no-store",
        signal: ctrl.signal,
        headers: {
          "Content-Type": typeof body === "string" ? "application/json" : "image/jpeg",
          "x-ironix-client": clientId,
        },
      })
      const raw = await r.json()
      if (ctrl.signal.aborted) return
      if (!r.ok) {
        warn(Object.hasOwn(modelErrors, raw?.error) ? modelErrors[raw.error] : modelErrors.api)
        return
      }
      const value = schema.safeParse(raw)
      if (!value.success) {
        warn(modelErrors.invalid)
        return
      }
      return value.data
    } catch (e) {
      if (!ctrl.signal.aborted || timeout)
        warn(
          timeout
            ? modelErrors.timeout
            : !navigator.onLine
              ? modelErrors.offline
              : e instanceof SyntaxError
                ? modelErrors.invalid
                : modelErrors.api,
        )
    } finally {
      clearTimeout(timer)
      if (current.current === ctrl) {
        current.current = null
        waiting(false)
      }
    }
  }
  return { disabled, send, error, warn, busy, cancel }
}
