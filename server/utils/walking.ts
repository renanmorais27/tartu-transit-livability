import type { LatLon } from '../../shared/types'
import { OSRM_BASE } from './config'
import {
  createGeometryCache,
  osrmRouteCoordinates,
  osrmRouteDurationMinutes,
  osrmTableDistances,
  osrmTableDurationsMinutes,
} from './osrm'

const EARTH_RADIUS_M = 6_371_008.8

const toRad = (degrees: number) => (degrees * Math.PI) / 180

/**
 * Straight-line (great-circle) distance, used as a cheap prefilter before
 * OSRM walking routing and as the offline fallback.
 */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Total length of a polyline (metres), e.g. an OSRM walking geometry. */
export function polylineDistanceMeters(points: LatLon[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]
    const current = points[i]
    if (previous && current) total += distanceMeters(previous, current)
  }
  return total
}

/** Walking distances from `origin` to each destination (null when unreachable). */
export function walkDistancesMeters(
  origin: LatLon,
  destinations: LatLon[],
): Promise<(number | null)[]> {
  return osrmTableDistances(OSRM_BASE, 'foot', origin, destinations, 'OSRM table')
}

/** Walk-route geometry (lat/lon) from origin to destination, or null if absent. */
export function walkRouteCoordinates(
  origin: LatLon,
  destination: LatLon,
): Promise<LatLon[] | null> {
  return osrmRouteCoordinates(OSRM_BASE, 'foot', origin, destination, 'OSRM route')
}

/** Walking minutes from one point to many points (OSRM table, durations). */
export function walkDurationsMinutes(
  origin: LatLon,
  points: LatLon[],
): Promise<(number | null)[]> {
  return osrmTableDurationsMinutes(OSRM_BASE, 'foot', origin, points, 'OSRM table')
}

/** Walking minutes between two points (OSRM route duration). */
export function walkDurationMinutes(
  origin: LatLon,
  destination: LatLon,
): Promise<number | null> {
  return osrmRouteDurationMinutes(OSRM_BASE, 'foot', origin, destination, 'OSRM route')
}

/** Rough walking minutes when the router is unavailable (≈4.8 km/h + 1.3 detour). */
export function fallbackWalkMinutes(a: LatLon, b: LatLon): number {
  return (distanceMeters(a, b) * 1.3) / 80
}

/** Walking route geometry (lat/lon) between two points, for drawing journeys. */
export const walkRouteGeometry = createGeometryCache(walkRouteCoordinates)
