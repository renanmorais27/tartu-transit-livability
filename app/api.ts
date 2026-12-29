import type {
  AccessibilityAnalysis,
  Candidate,
  DistanceMode,
  GeocodeResult,
  LatLon,
  LivabilityScore,
  MatrixRow,
  Place,
  PlaceAlternatives,
  TravelMode,
  WalkRouteInfo,
} from '../shared/types'

const post = <T>(url: string, body: Record<string, unknown>) =>
  $fetch<T>(url, { method: 'POST', body })

/** Typed client for the routing backend (Nitro server routes). */
export const api = {
  livability: (candidate: LatLon, places: Place[], modes: TravelMode[]) =>
    post<LivabilityScore>('/api/livability', { candidate, places, modes }),

  alternatives: (candidate: LatLon, place: Place, day: number) =>
    post<PlaceAlternatives>('/api/alternatives', { candidate, place, day }),

  walkGeometry: (from: LatLon, to: LatLon) =>
    post<WalkRouteInfo>('/api/walk-geometry', { from, to }),

  bikeGeometry: (from: LatLon, to: LatLon) =>
    post<WalkRouteInfo>('/api/walk-geometry', { from, to, mode: 'bike' }),

  quickCheck: (point: LatLon, mode: DistanceMode) =>
    post<AccessibilityAnalysis>('/api/quick', { point, mode }),

  matrix: (candidates: Candidate[], places: Place[], modes: TravelMode[]) =>
    post<MatrixRow[]>('/api/matrix', { candidates, places, modes }),

  geocode: (q: string) => $fetch<GeocodeResult[]>('/api/geocode', { query: { q } }),

  reverse: (lat: number, lon: number) =>
    $fetch<GeocodeResult | null>('/api/reverse', { query: { lat, lon } }),
}
