/**
 * Shared colour scales for travel time / proximity.
 *
 * `tierColor` is the discrete palette (green → red) used by the proximity
 * rating and the verdict; `timeColor` is the continuous scale used by the rail
 * and the map. Keep both here so every surface agrees.
 */

export const TIER_COLORS = {
  best: '#16a34a',
  good: '#0d9488',
  fair: '#d97706',
  poor: '#dc2626',
} as const

/** Discrete tier colour for a door-to-door time (minutes). */
export function tierColor(minutes: number): string {
  if (minutes <= 12) return TIER_COLORS.best
  if (minutes <= 20) return TIER_COLORS.good
  if (minutes <= 35) return TIER_COLORS.fair
  return TIER_COLORS.poor
}

/** Continuous green→red colour for a door-to-door time in minutes. */
export function timeColor(minutes: number): string {
  const t = Math.max(0, Math.min(1, minutes / 40))
  const hue = 140 - 140 * t // 140 = green, 0 = red
  return `hsl(${Math.round(hue)}, 65%, 42%)`
}

/** Soft background tint of the same scale, for heatmap cells. */
export function timeTint(minutes: number, alpha = 0.14): string {
  const t = Math.max(0, Math.min(1, minutes / 40))
  const hue = 140 - 140 * t
  return `hsla(${Math.round(hue)}, 65%, 42%, ${alpha})`
}
