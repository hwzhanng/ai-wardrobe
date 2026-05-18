export type SeasonTag = "spring" | "summer" | "autumn" | "winter";

export function seasonFromTemperature(tempC: number): SeasonTag {
  if (tempC >= 28) return "summer";
  if (tempC >= 18) return "spring";
  if (tempC >= 10) return "autumn";
  return "winter";
}

export function recommendedThicknessRange(tempC: number): { min: number; max: number } {
  if (tempC >= 30) return { min: 1, max: 2 };
  if (tempC >= 22) return { min: 1, max: 3 };
  if (tempC >= 14) return { min: 2, max: 4 };
  if (tempC >= 6) return { min: 3, max: 5 };
  return { min: 4, max: 5 };
}
