import type { LatLon } from '../../shared/types'
import { fetchUpstream } from './http'

const OSRM_TIMEOUT_MS = 5_000

export type OsrmProfile = 'foot' | 'bike'

interface OsrmBaseResponse {
  code: string
}

interface OsrmRouteResponse extends OsrmBaseResponse {
  routes?: Array<{
    duration?: number
    geometry?: { coordinates?: [number, number][] }
  }>
}

interface OsrmTableResponse extends OsrmBaseResponse {
  distances?: (number | null)[][]
  durations?: (number | null)[][]
}

const coord = (p: LatLon) => `${p.lon},${p.lat}`

async function osrmRequest<T extends OsrmBaseResponse>(url: string, label: string): Promise<T> {
  const res = await fetchUpstream(url, {}, OSRM_TIMEOUT_MS)
  if (!res.ok) throw new Error(`${label} request failed: HTTP ${res.status}`)
  const data = (await res.json()) as T
  if (data.code !== 'Ok') throw new Error(`${label} returned ${data.code}`)
  return data
}

export async function osrmTableDistances(
  base: string,
  profile: OsrmProfile,
  origin: LatLon,
  destinations: LatLon[],
  label: string,
): Promise<(number | null)[]> {
  if (destinations.length === 0) return []
  const coords = [origin, ...destinations].map(coord).join(';')
  const url = `${base}/table/v1/${profile}/${coords}?sources=0&annotations=distance`
  const data = await osrmRequest<OsrmTableResponse>(url, label)
  const row = data.distances?.[0]
  if (!Array.isArray(row)) throw new Error(`${label} returned no distance table`)
  return destinations.map((_, i) => {
    const d = row[i + 1]
    return typeof d === 'number' && Number.isFinite(d) ? d : null
  })
}

export async function osrmTableDurationsMinutes(
  base: string,
  profile: OsrmProfile,
  origin: LatLon,
  destinations: LatLon[],
  label: string,
): Promise<(number | null)[]> {
  if (destinations.length === 0) return []
  const coords = [origin, ...destinations].map(coord).join(';')
  const url = `${base}/table/v1/${profile}/${coords}?sources=0&annotations=duration`
  const data = await osrmRequest<OsrmTableResponse>(url, label)
  const row = data.durations?.[0]
  if (!Array.isArray(row)) throw new Error(`${label} returned no duration table`)
  return destinations.map((_, i) => {
    const seconds = row[i + 1]
    return typeof seconds === 'number' && Number.isFinite(seconds) ? seconds / 60 : null
  })
}

export async function osrmRouteCoordinates(
  base: string,
  profile: OsrmProfile,
  origin: LatLon,
  destination: LatLon,
  label: string,
): Promise<LatLon[] | null> {
  const url =
    `${base}/route/v1/${profile}/${coord(origin)};${coord(destination)}` +
    '?overview=full&geometries=geojson&steps=false'
  const data = await osrmRequest<OsrmRouteResponse>(url, label)
  const coords = data.routes?.[0]?.geometry?.coordinates
  if (!Array.isArray(coords)) return null
  return coords.map(([lon, lat]) => ({ lat, lon }))
}

export async function osrmRouteDurationMinutes(
  base: string,
  profile: OsrmProfile,
  origin: LatLon,
  destination: LatLon,
  label: string,
): Promise<number | null> {
  const url = `${base}/route/v1/${profile}/${coord(origin)};${coord(destination)}?overview=false`
  const data = await osrmRequest<OsrmRouteResponse>(url, label)
  const seconds = data.routes?.[0]?.duration
  return typeof seconds === 'number' && Number.isFinite(seconds) ? seconds / 60 : null
}

/** Cache route geometry per directional coordinate pair; failures are retried later. */
export function createGeometryCache(
  loader: (origin: LatLon, destination: LatLon) => Promise<LatLon[] | null>,
): (origin: LatLon, destination: LatLon) => Promise<LatLon[] | null> {
  const cache = new Map<string, Promise<LatLon[] | null>>()
  return (origin, destination) => {
    const key = `${origin.lat.toFixed(5)},${origin.lon.toFixed(5)}|${destination.lat.toFixed(5)},${destination.lon.toFixed(5)}`
    const cached = cache.get(key)
    if (cached) return cached
    // Only keep successful geometry: a failed or empty lookup must be retried
    // once OSRM is back, instead of poisoning the cache forever.
    const promise = loader(origin, destination).then(
      (geometry) => {
        if (!geometry) cache.delete(key)
        return geometry
      },
      (error) => {
        cache.delete(key)
        throw error
      },
    )
    cache.set(key, promise)
    return promise
  }
}
