import type { AccessibilityAnalysis, DistanceMode, LatLon, Rating, Stop } from '../../shared/types'
import { TIER_COLORS } from '../../shared/color'
import { distanceMeters, walkDistancesMeters, walkRouteCoordinates } from './walking'

/** Stops within this straight-line radius are candidates for walking analysis. */
const CANDIDATE_BUFFER_M = 1200
/** Keep the table request comfortably below the server's coordinate budget. */
const MAX_CANDIDATES = 100

/** Proximity rating anchored on the ~400 m / 5-minute walk standard. */
export function ratingFor(distance: number): Rating {
  if (distance <= 250) {
    return {
      label: 'Excellent',
      color: TIER_COLORS.best,
      hint: 'A bus stop is practically at your doorstep.',
    }
  }
  if (distance <= 400) {
    return {
      label: 'Good',
      color: TIER_COLORS.good,
      hint: 'A bus stop is within a comfortable 5-minute walk.',
    }
  }
  if (distance <= 750) {
    return {
      label: 'Moderate',
      color: TIER_COLORS.fair,
      hint: 'A bus stop is roughly a 5–10 minute walk away.',
    }
  }
  return {
    label: 'Poor',
    color: TIER_COLORS.poor,
    hint: 'The nearest bus stop is more than a 10-minute walk away.',
  }
}

/** Straight-line proximity analysis (quick check, offline mode). */
export function analyzeStraight(point: LatLon, stops: Stop[]): AccessibilityAnalysis {
  let nearest: { stop: Stop; distance: number } | null = null
  let within250 = 0
  let within500 = 0
  let within1000 = 0

  for (const stop of stops) {
    const distance = distanceMeters(point, stop)

    if (!nearest || distance < nearest.distance) nearest = { stop, distance }
    if (distance <= 250) within250++
    if (distance <= 500) within500++
    if (distance <= 1000) within1000++
  }

  return {
    point,
    nearest,
    counts: { within250, within500, within1000 },
    rating: ratingFor(nearest ? nearest.distance : Number.POSITIVE_INFINITY),
    distanceKind: 'straight',
    route: null,
    fellBack: false,
  }
}

/**
 * Nearest stop, counts and route geometry based on walking (street) distance.
 * Throws when the router is unavailable so the caller can fall back.
 */
export async function analyzeWalking(
  point: LatLon,
  stops: Stop[],
): Promise<AccessibilityAnalysis> {
  const ranked = stops
    .map((stop) => ({ stop, straight: distanceMeters(point, stop) }))
    .sort((a, b) => a.straight - b.straight)

  // Anything that could be within 1 km walking must be within 1 km straight-line,
  // so a 1.2 km buffer is a safe superset. If the area is very sparse, fall back to
  // routing the nearest handful so we can still report a walking distance.
  let candidates = ranked.filter((item) => item.straight <= CANDIDATE_BUFFER_M)
  if (candidates.length === 0) candidates = ranked.slice(0, 10)
  candidates = candidates.slice(0, MAX_CANDIDATES)

  const candidateStops = candidates.map((item) => item.stop)
  const walking = await walkDistancesMeters(point, candidateStops)

  let nearest: { stop: Stop; distance: number } | null = null
  let within250 = 0
  let within500 = 0
  let within1000 = 0

  for (let i = 0; i < candidateStops.length; i++) {
    const distance = walking[i]
    const stop = candidateStops[i]
    if (distance == null || !stop) continue
    if (!nearest || distance < nearest.distance) nearest = { stop, distance }
    if (distance <= 250) within250++
    if (distance <= 500) within500++
    if (distance <= 1000) within1000++
  }

  if (!nearest) throw new Error('No stop reachable by walking')

  let route: LatLon[] | null = null
  try {
    route = await walkRouteCoordinates(point, nearest.stop)
  } catch (error) {
    console.warn('OSRM route geometry unavailable:', error)
  }

  return {
    point,
    nearest,
    counts: { within250, within500, within1000 },
    rating: ratingFor(nearest.distance),
    distanceKind: 'walking',
    route,
    fellBack: false,
  }
}

/**
 * Run the requested distance mode. Walking mode falls back to straight-line
 * (with `fellBack: true`) if the router is not available.
 */
export async function analyze(
  point: LatLon,
  stops: Stop[],
  mode: DistanceMode,
): Promise<AccessibilityAnalysis> {
  if (mode === 'straight') return analyzeStraight(point, stops)
  try {
    return await analyzeWalking(point, stops)
  } catch (error) {
    console.warn('Walking routing unavailable — falling back to straight-line:', error)
    return { ...analyzeStraight(point, stops), fellBack: true }
  }
}
