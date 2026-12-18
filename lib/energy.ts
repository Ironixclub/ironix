import type { Profile } from "./model"

// Health Canada, Dietary reference intakes, adults 19+.
// https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html
// Rows by PAL, columns: constant, age (years), height (cm), weight (kg).
const equations = {
  male: [
    [753.07, -10.83, 6.5, 14.1],
    [581.47, -10.83, 8.3, 14.94],
    [1004.82, -10.83, 6.52, 15.91],
    [-517.88, -10.83, 15.61, 19.11],
  ],
  female: [
    [584.9, -7.01, 5.72, 11.71],
    [575.77, -7.01, 6.6, 12.14],
    [710.25, -7.01, 6.54, 12.34],
    [511.83, -7.01, 9.07, 12.56],
  ],
} as const
export function energyEstimate(
  { age, height, weight }: Pick<Profile, "age" | "height" | "weight">,
  sex: string,
  category: string,
  confirmed: boolean,
) {
  if (!confirmed || (sex !== "male" && sex !== "female") || !/^[0-3]$/.test(category)) return
  if (
    !Number.isInteger(age) ||
    age < 19 ||
    age > 100 ||
    !(height >= 80 && height <= 250 && weight >= 20 && weight <= 400)
  )
    return
  const [base, years, cm, kg] = equations[sex][Number(category)]
  const estimate = base + years * age + cm * height + kg * weight
  return estimate > 0 ? Math.round(estimate / 50) * 50 : undefined
}
