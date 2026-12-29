import type { Candidate, EventSpec, Place, TravelMode } from '../shared/types'
import { ALL_TRAVEL_MODES, resolveTravelModes } from '../shared/modes'

export const PLACES_KEY = 'ttl.places.v2'
export const LEGACY_PLACES_KEY = 'ttl.places.v1'
export const CANDIDATES_KEY = 'ttl.candidates.v1'
export const MODES_KEY = 'ttl.modes.v1'

function normalizeEvent(value: unknown): EventSpec | null {
  if (!value || typeof value !== 'object') return null
  const event = value as Record<string, unknown>
  if (typeof event.time !== 'string') return null
  return { time: event.time, mode: event.mode === 'departAt' ? 'departAt' : 'arriveBy' }
}

function normalizePlace(value: unknown): Place | null {
  if (!value || typeof value !== 'object') return null
  const p = value as Record<string, unknown>
  if (
    typeof p.id !== 'string' ||
    typeof p.name !== 'string' ||
    typeof p.lat !== 'number' ||
    typeof p.lon !== 'number' ||
    !Array.isArray(p.days)
  ) {
    return null
  }
  const icon = typeof p.icon === 'string' ? (p.icon as Place['icon']) : 'other'
  if ('out' in p || 'back' in p) {
    return {
      id: p.id,
      name: p.name,
      icon,
      lat: p.lat,
      lon: p.lon,
      days: p.days as number[],
      out: normalizeEvent(p.out),
      back: normalizeEvent(p.back),
    }
  }
  // Legacy schedule shape (arriveBy / leaveAt strings).
  const out =
    typeof p.arriveBy === 'string' && p.arriveBy
      ? { time: p.arriveBy, mode: 'arriveBy' as const }
      : null
  const back =
    typeof p.leaveAt === 'string' && p.leaveAt
      ? { time: p.leaveAt, mode: 'departAt' as const }
      : null
  return { id: p.id, name: p.name, icon, lat: p.lat, lon: p.lon, days: p.days as number[], out, back }
}

function normalizeCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== 'object') return null
  const c = value as Record<string, unknown>
  if (typeof c.id !== 'string' || typeof c.lat !== 'number' || typeof c.lon !== 'number') return null
  return {
    id: c.id,
    name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Home',
    lat: c.lat,
    lon: c.lon,
    address: typeof c.address === 'string' && c.address.trim() ? c.address : undefined,
  }
}

export function loadPlaces(): Place[] {
  for (const key of [PLACES_KEY, LEGACY_PLACES_KEY]) {
    try {
      const raw = localStorage.getItem(key)
      if (raw === null) continue
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) continue
      return parsed.map(normalizePlace).filter((p): p is Place => p !== null)
    } catch {
      /* ignore corrupt storage */
    }
  }
  return []
}

export function savePlaces(places: Place[]): void {
  try {
    localStorage.setItem(PLACES_KEY, JSON.stringify(places))
  } catch {
    /* ignore quota errors */
  }
}

export interface StoredCandidates {
  candidates: Candidate[]
  activeId: string | null
}

export function loadCandidates(): StoredCandidates {
  try {
    const raw = localStorage.getItem(CANDIDATES_KEY)
    if (!raw) return { candidates: [], activeId: null }
    const parsed = JSON.parse(raw) as { candidates?: unknown; activeId?: unknown }
    if (!Array.isArray(parsed.candidates)) return { candidates: [], activeId: null }
    const list = parsed.candidates
      .map(normalizeCandidate)
      .filter((c): c is Candidate => c !== null)
    const activeId =
      typeof parsed.activeId === 'string' && list.some((c) => c.id === parsed.activeId)
        ? parsed.activeId
        : (list[0]?.id ?? null)
    return { candidates: list, activeId }
  } catch {
    return { candidates: [], activeId: null }
  }
}

export function saveCandidates(candidates: Candidate[], activeId: string | null): void {
  try {
    localStorage.setItem(CANDIDATES_KEY, JSON.stringify({ candidates, activeId }))
  } catch {
    /* ignore quota errors */
  }
}

export function loadModes(): TravelMode[] {
  try {
    const raw = localStorage.getItem(MODES_KEY)
    if (!raw) return [...ALL_TRAVEL_MODES]
    return resolveTravelModes(JSON.parse(raw))
  } catch {
    return [...ALL_TRAVEL_MODES]
  }
}

export function saveModes(modes: TravelMode[]): void {
  try {
    localStorage.setItem(MODES_KEY, JSON.stringify(modes))
  } catch {
    /* ignore quota errors */
  }
}
