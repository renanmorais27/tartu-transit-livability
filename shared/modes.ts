import type { TravelMode } from './types'

export const ALL_TRAVEL_MODES: TravelMode[] = ['bus', 'walk', 'bike']

/** Normalize a requested mode list; missing/invalid/empty selections fall back to all modes. */
export function resolveTravelModes(value: unknown): TravelMode[] {
  if (!Array.isArray(value)) return [...ALL_TRAVEL_MODES]
  const selected = new Set(
    value.filter((m): m is TravelMode => m === 'bus' || m === 'walk' || m === 'bike'),
  )
  const modes = ALL_TRAVEL_MODES.filter((m) => selected.has(m))
  return modes.length ? modes : [...ALL_TRAVEL_MODES]
}
