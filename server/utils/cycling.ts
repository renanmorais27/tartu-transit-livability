import type { LatLon } from '../../shared/types'
import { OSRM_BIKE_BASE } from './config'
import { distanceMeters } from './walking'
import {
  createGeometryCache,
  osrmRouteCoordinates,
  osrmRouteDurationMinutes,
} from './osrm'

/** Cycling route geometry (lat/lon) from origin to destination, or null if absent. */
export function bikeRouteCoordinates(
  origin: LatLon,
  destination: LatLon,
): Promise<LatLon[] | null> {
  return osrmRouteCoordinates(OSRM_BIKE_BASE, 'bike', origin, destination, 'OSRM bike route')
}

/** Cycling minutes between two points (OSRM bicycle route duration). */
export function bikeDurationMinutes(
  origin: LatLon,
  destination: LatLon,
): Promise<number | null> {
  return osrmRouteDurationMinutes(
    OSRM_BIKE_BASE,
    'bike',
    origin,
    destination,
    'OSRM bike route',
  )
}

/** Rough cycling minutes when the router is unavailable (≈15 km/h + 1.25 detour). */
export function fallbackBikeMinutes(a: LatLon, b: LatLon): number {
  return (distanceMeters(a, b) * 1.25) / 250
}

/** Cycling route geometry (lat/lon) between two points, for drawing journeys. */
export const bikeRouteGeometry = createGeometryCache(bikeRouteCoordinates)
