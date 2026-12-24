import { exercise } from "./catalog"

export const DEFAULT_BARBELL_KG = 20
export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const

export type PlateCount = {
  kg: number
  count: number
}

export type PlateBreakdown = {
  status: "exact" | "bar_only" | "below_bar" | "rounded" | "invalid"
  targetKg: number
  barKg: number
  achievableKg: number
  perSideKg: number
  perSide: PlateCount[]
  lowerOption?: { totalKg: number; perSide: PlateCount[] }
  upperOption?: { totalKg: number; perSide: PlateCount[] }
  warning?: string
}

const SCALE = 1000
const toUnits = (kg: number) => Math.round(kg * SCALE)
const fromUnits = (u: number) => Number((u / SCALE).toFixed(3))

export function isBarbellExercise(exerciseId: string): boolean {
  try {
    return exercise(exerciseId).equipment.includes(1)
  } catch {
    return false
  }
}

export function normalizePlateInventory(plates?: readonly number[]): number[] {
  const source = plates && plates.length > 0 ? plates : DEFAULT_PLATES_KG
  const clean = Array.from(
    new Set(
      source
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 0.25 && n <= 50)
        .map((n) => Number(n.toFixed(3))),
    ),
  ).sort((a, b) => b - a)
  return clean.length > 0 ? clean : [...DEFAULT_PLATES_KG]
}

/**
 * Exact minimum-plate decomposition for one side of the barbell using bounded integer DP
 * (with safe greedy fallback for huge weights > 500 kg per side).
 */
function solveSideExact(sideUnits: number, plateUnits: number[]): PlateCount[] | null {
  if (sideUnits === 0) return []
  if (sideUnits < 0 || !plateUnits.length) return null

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  const step = plateUnits.reduce((acc, u) => gcd(acc, u), plateUnits[0])
  if (sideUnits % step !== 0) return null

  const target = sideUnits / step
  const scaled = plateUnits.map((u) => u / step)

  // Bound DP table size to avoid excessive memory on extreme inputs (e.g., 1500 kg).
  if (target <= 4000) {
    const INF = 1e9
    const dp = new Int32Array(target + 1).fill(INF)
    const choice = new Int32Array(target + 1).fill(-1)
    dp[0] = 0

    for (let s = 1; s <= target; s++) {
      for (let i = 0; i < scaled.length; i++) {
        const p = scaled[i]
        if (p <= s && dp[s - p] + 1 < dp[s]) {
          dp[s] = dp[s - p] + 1
          choice[s] = i
        }
      }
    }

    if (dp[target] >= INF) return null
    const counts = new Map<number, number>()
    let cur = target
    while (cur > 0) {
      const idx = choice[cur]
      if (idx < 0) return null
      const pUnits = plateUnits[idx]
      counts.set(pUnits, (counts.get(pUnits) ?? 0) + 1)
      cur -= scaled[idx]
    }
    return plateUnits
      .filter((u) => counts.has(u))
      .map((u) => ({ kg: fromUnits(u), count: counts.get(u)! }))
  }

  // Greedy decomposition for very large weights (> 500 kg per side).
  let rem = sideUnits
  const out: PlateCount[] = []
  for (const u of plateUnits) {
    const count = Math.floor(rem / u)
    if (count > 0) {
      out.push({ kg: fromUnits(u), count })
      rem -= count * u
    }
  }
  return rem === 0 ? out : null
}

function findNearestSide(
  sideUnits: number,
  plateUnits: number[],
  direction: -1 | 1,
): { sideUnits: number; perSide: PlateCount[] } | undefined {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  const step = plateUnits.reduce((acc, u) => gcd(acc, u), plateUnits[0])
  const start =
    direction < 0
      ? Math.floor(sideUnits / step) * step
      : Math.ceil(sideUnits / step) * step

  for (let i = 0; i <= 40; i++) {
    const candidate = start + direction * i * step
    if (candidate < 0) break
    const solved = solveSideExact(candidate, plateUnits)
    if (solved) return { sideUnits: candidate, perSide: solved }
  }
  return undefined
}

export function calculateBarbellPlates(
  targetKg: number,
  barKg = DEFAULT_BARBELL_KG,
  availablePlates?: readonly number[],
): PlateBreakdown {
  if (!Number.isFinite(targetKg) || targetKg <= 0 || !Number.isFinite(barKg) || barKg <= 0) {
    return {
      status: "invalid",
      targetKg: Number.isFinite(targetKg) ? targetKg : 0,
      barKg: Number.isFinite(barKg) && barKg > 0 ? barKg : DEFAULT_BARBELL_KG,
      achievableKg: 0,
      perSideKg: 0,
      perSide: [],
      warning: "Укажите корректный вес больше 0 кг.",
    }
  }

  const plates = normalizePlateInventory(availablePlates)
  const plateUnits = plates.map(toUnits)
  const targetU = toUnits(targetKg)
  const barU = toUnits(barKg)

  if (targetU < barU) {
    return {
      status: "below_bar",
      targetKg,
      barKg,
      achievableKg: barKg,
      perSideKg: 0,
      perSide: [],
      upperOption: { totalKg: barKg, perSide: [] },
      warning: `Вес ${fmtKg(targetKg)} кг меньше пустого грифа (${fmtKg(barKg)} кг). Выберите более лёгкий гриф или гантели.`,
    }
  }

  if (targetU === barU) {
    return {
      status: "bar_only",
      targetKg,
      barKg,
      achievableKg: barKg,
      perSideKg: 0,
      perSide: [],
    }
  }

  const diffU = targetU - barU
  // For exact symmetry, (target - bar) must be divisible by 2 in milligram units.
  const exactSideU = diffU % 2 === 0 ? diffU / 2 : -1
  const exact = exactSideU >= 0 ? solveSideExact(exactSideU, plateUnits) : null

  if (exact) {
    return {
      status: "exact",
      targetKg,
      barKg,
      achievableKg: targetKg,
      perSideKg: fromUnits(exactSideU),
      perSide: exact,
    }
  }

  const sideFloatU = diffU / 2
  const lower = findNearestSide(Math.floor(sideFloatU), plateUnits, -1)
  const upper = findNearestSide(Math.ceil(sideFloatU), plateUnits, 1)

  const lowerOpt = lower
    ? { totalKg: fromUnits(barU + lower.sideUnits * 2), perSide: lower.perSide }
    : undefined
  const upperOpt = upper
    ? { totalKg: fromUnits(barU + upper.sideUnits * 2), perSide: upper.perSide }
    : undefined

  // Choose closer achievable weight (tie-breaker: lower for safety).
  const best =
    lowerOpt && upperOpt
      ? Math.abs(targetKg - lowerOpt.totalKg) <= Math.abs(upperOpt.totalKg - targetKg)
        ? lowerOpt
        : upperOpt
      : (lowerOpt ?? upperOpt)

  const optionsText = [lowerOpt?.totalKg, upperOpt?.totalKg]
    .filter((v): v is number => v !== undefined)
    .map((v) => fmtKg(v) + " кг")
    .join(" или ")

  return {
    status: "rounded",
    targetKg,
    barKg,
    achievableKg: best?.totalKg ?? barKg,
    perSideKg: best ? fromUnits(toUnits(best.totalKg - barKg) / 2) : 0,
    perSide: best?.perSide ?? [],
    ...(lowerOpt ? { lowerOption: lowerOpt } : {}),
    ...(upperOpt ? { upperOption: upperOpt } : {}),
    warning: `Точно собрать ${fmtKg(targetKg)} кг доступными блинами нельзя. Ближайший вариант: ${optionsText || fmtKg(barKg) + " кг"}.`,
  }
}

export function fmtKg(n: number): string {
  return String(Number(n.toFixed(2))).replace(".", ",")
}

export function formatPlatesPerSide(perSide: PlateCount[]): string {
  if (!perSide.length) return "пустой гриф"
  return (
    perSide
      .map((p) => (p.count > 1 ? `${p.count}×${fmtKg(p.kg)}` : fmtKg(p.kg)))
      .join(" + ") + " кг"
  )
}
