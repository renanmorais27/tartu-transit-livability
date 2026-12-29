/**
 * Address search via Photon (komoot's OpenStreetMap geocoder).
 * Free, no API key. Results are biased towards Tartu.
 */
import type { GeocodeResult } from '../../shared/types'
import { PHOTON_HOST } from './config'
import { fetchUpstream } from './http'

interface PhotonFeature {
  geometry?: { coordinates?: unknown }
  properties?: Record<string, unknown>
}

const PHOTON = `${PHOTON_HOST}/api/`
const PHOTON_REVERSE = `${PHOTON_HOST}/reverse`
const PHOTON_TIMEOUT_MS = 8_000
const PHOTON_USER_AGENT = 'tartu-transit-livability/0.1.0'
const TARTU = { lat: 58.3776, lon: 26.729 }
/** Estonia bounding box: minLon, minLat, maxLon, maxLat. */
const ESTONIA_BBOX = '21.7,57.5,28.3,59.7'

function prop(props: Record<string, unknown>, key: string): string {
  const value = props[key]
  return typeof value === 'string' ? value : ''
}

function toResult(feature: PhotonFeature): GeocodeResult | null {
  const coords = feature.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null

  const lon = Number(coords[0])
  const lat = Number(coords[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null

  const p = feature.properties ?? {}
  const street = prop(p, 'street') || prop(p, 'name')
  const number = prop(p, 'housenumber')
  const city = prop(p, 'city') || prop(p, 'locality')
  const country = prop(p, 'country')

  const name = [street, number].filter(Boolean).join(' ').trim()
  const label = [name || prop(p, 'name'), city, country].filter(Boolean).join(', ')
  if (!label) return null

  return { name: name || label, label, lat, lon }
}

async function photonRequest(url: string, failureLabel: string): Promise<PhotonFeature[]> {
  const res = await fetchUpstream(
    url,
    { headers: { 'User-Agent': PHOTON_USER_AGENT } },
    PHOTON_TIMEOUT_MS,
  )
  if (!res.ok) throw new Error(`${failureLabel}: HTTP ${res.status}`)
  const data = (await res.json()) as { features?: PhotonFeature[] }
  return data.features ?? []
}

export async function searchAddress(query: string): Promise<GeocodeResult[]> {
  const q = query.trim()
  if (q.length < 3) return []

  const url =
    `${PHOTON}?q=${encodeURIComponent(q)}&limit=6&lang=en&bbox=${ESTONIA_BBOX}` +
    `&lat=${TARTU.lat}&lon=${TARTU.lon}&location_bias_scale=0.3`

  const features = await photonRequest(url, 'Geocoding failed')
  const seen = new Set<string>()
  const results: GeocodeResult[] = []

  for (const feature of features) {
    const result = toResult(feature)
    if (!result) continue
    const key = result.label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    results.push(result)
  }

  return results
}

/** Reverse-geocode a map point into a short address (e.g. "Kastani 8"). */
export async function reverseAddress(lat: number, lon: number): Promise<GeocodeResult | null> {
  const url = `${PHOTON_REVERSE}?lat=${lat}&lon=${lon}&limit=1&lang=en`
  const features = await photonRequest(url, 'Reverse geocoding failed')
  for (const feature of features) {
    const result = toResult(feature)
    if (result) return result
  }
  return null
}
