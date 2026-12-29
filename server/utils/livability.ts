import type {
  DirectionResult,
  LegDirection,
  LegResult,
  LivabilityScore,
  Place,
  PlaceAlternatives,
  PlaceResult,
  TimeMode,
  TravelMode,
  Verdict,
} from '../../shared/types'
import { ALL_TRAVEL_MODES } from '../../shared/modes'
import {
  distanceMeters,
  fallbackWalkMinutes,
  walkDurationMinutes,
  walkDurationsMinutes,
} from './walking'
import { bikeDurationMinutes, fallbackBikeMinutes } from './cycling'
import type { LatLon } from '../../shared/types'
import { tierColor } from '../../shared/color'
import { hhmmToMinutes } from '../../shared/time'
import { planAlternatives, planDirectLeg, transitStops, type DirectLeg, type WalkStop } from './transit'

const ACCESS_RADIUS_M = 800
const MAX_ACCESS_STOPS = 14

const accessCache = new Map<string, Promise<WalkStop[]>>()
const walkCache = new Map<string, Promise<number>>()
const bikeCache = new Map<string, Promise<number>>()

const pointKey = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`

function requireTransitStop(index: number) {
  const stop = transitStops[index]
  if (!stop) throw new Error(`Unknown transit stop index: ${index}`)
  return stop
}

/** Stops within walking range of a point, with OSRM walking minutes (or estimate). */
async function accessStops(point: LatLon): Promise<WalkStop[]> {
  const key = pointKey(point)
  const cached = accessCache.get(key)
  if (cached) return cached

  const promise = (async () => {
    const candidates = transitStops
      .map((stop, idx) => ({ idx, distance: distanceMeters(point, stop) }))
      .filter((item) => item.distance <= ACCESS_RADIUS_M)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, MAX_ACCESS_STOPS)
      .map((candidate) => ({
        ...candidate,
        stop: requireTransitStop(candidate.idx),
      }))

    if (candidates.length === 0) return []

    try {
      const minutes = await walkDurationsMinutes(
        point,
        candidates.map((c) => c.stop),
      )
      return candidates.map((c, i) => ({
        stopIdx: c.idx,
        walkMin: minutes[i] ?? fallbackWalkMinutes(point, c.stop),
      }))
    } catch {
      // Do not cache fallback estimates: retry OSRM on the next request.
      accessCache.delete(key)
      return candidates.map((c) => ({
        stopIdx: c.idx,
        walkMin: fallbackWalkMinutes(point, c.stop),
      }))
    }
  })()

  accessCache.set(key, promise)
  return promise
}

/** Direct walking minutes between two points (OSRM, with fallback). */
async function directWalk(a: LatLon, b: LatLon): Promise<number> {
  const key = `${pointKey(a)}|${pointKey(b)}`
  const cached = walkCache.get(key)
  if (cached) return cached

  const promise = (async () => {
    try {
      const minutes = await walkDurationMinutes(a, b)
      if (minutes != null) return minutes
    } catch {
      /* fall through to the estimate below */
    }
    // Do not cache fallback estimates: retry OSRM on the next request.
    walkCache.delete(key)
    return fallbackWalkMinutes(a, b)
  })()

  walkCache.set(key, promise)
  return promise
}

/** Direct cycling minutes between two points (OSRM bicycle, with fallback). */
async function directBike(a: LatLon, b: LatLon): Promise<number> {
  const key = `${pointKey(a)}|${pointKey(b)}`
  const cached = bikeCache.get(key)
  if (cached) return cached

  const promise = (async () => {
    try {
      const minutes = await bikeDurationMinutes(a, b)
      if (minutes != null) return minutes
    } catch {
      /* fall through to the estimate below */
    }
    // Do not cache fallback estimates: retry OSRM on the next request.
    bikeCache.delete(key)
    return fallbackBikeMinutes(a, b)
  })()

  bikeCache.set(key, promise)
  return promise
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Direct door-to-door walk or own-bike leg (no transit). */
function directLegResult(
  direction: LegDirection,
  day: number,
  mode: 'walk' | 'bike',
  minutes: number,
  targetMin: number,
  timeMode: TimeMode,
): LegResult {
  return {
    direction,
    day,
    mode,
    timeMode,
    totalMin: minutes,
    rideMin: mode === 'bike' ? minutes : 0,
    waitMin: 0,
    accessMin: 0,
    egressMin: mode === 'walk' ? minutes : 0,
    routeShort: '',
    boardStop: '',
    alightStop: '',
    transferStop: null,
    boardCoords: null,
    alightCoords: null,
    ridePath: null,
    rideSegments: null,
    rides: [],
    transferCoords: null,
    departMin: timeMode === 'arriveBy' ? targetMin - minutes : targetMin,
    arriveMin: timeMode === 'arriveBy' ? targetMin : targetMin + minutes,
    targetMin,
    options: 0,
    headwayMin: null,
  }
}

function legFromPlan(
  direction: LegDirection,
  day: number,
  plan: DirectLeg,
  walkMin: number,
  targetMin: number,
  timeMode: TimeMode,
): LegResult {
  if (!plan.found) {
    return directLegResult(direction, day, 'walk', walkMin, targetMin, timeMode)
  }
  return {
    direction,
    day,
    mode: 'bus',
    timeMode,
    totalMin: plan.totalMin,
    rideMin: plan.rideMin,
    waitMin: plan.waitMin,
    accessMin: plan.accessMin,
    egressMin: plan.egressMin,
    routeShort: plan.routeShort,
    boardStop: plan.boardStop,
    alightStop: plan.alightStop,
    transferStop: plan.transferStop,
    boardCoords: plan.boardCoords,
    alightCoords: plan.alightCoords,
    ridePath: plan.ridePath,
    rideSegments: plan.rideSegments,
    rides: plan.rides,
    transferCoords: plan.transferCoords,
    departMin: plan.departMin,
    arriveMin: plan.arriveMin,
    targetMin,
    options: plan.options,
    headwayMin: plan.headwayMin,
  }
}

/** Verdict colour for a door-to-door time (minutes). */
function verdictFor(averageMin: number): Verdict {
  const color = tierColor(averageMin)
  if (averageMin <= 12) {
    return {
      label: 'Car-free friendly',
      color,
      hint: 'Your regular places are close by walking, cycling or transit — you could live here without a car.',
    }
  }
  if (averageMin <= 20) {
    return {
      label: 'Good',
      color,
      hint: 'Most of your trips are a comfortable walk, bike ride or transit ride.',
    }
  }
  if (averageMin <= 35) {
    return {
      label: 'Workable',
      color,
      hint: 'Several trips are long by walking, cycling or transit — you would lean on the bus or bike.',
    }
  }
  return {
    label: 'Car-dependent',
    color,
    hint: 'Walking, cycling and transit times to your places are long — a car would be hard to avoid.',
  }
}

/**
 * Evaluate a candidate location against all saved places, per scheduled day/leg.
 */
export async function computeLivability(
  candidate: LatLon,
  places: Place[],
  modes: TravelMode[] = ALL_TRAVEL_MODES,
): Promise<LivabilityScore> {
  const enabled = new Set(modes.length ? modes : ALL_TRAVEL_MODES)
  const useBus = enabled.has('bus')
  const useWalk = enabled.has('walk')
  const useBike = enabled.has('bike')

  const candidateAccess = useBus ? await accessStops(candidate) : []
  const results: PlaceResult[] = []
  let weeklyTotal = 0
  let legCount = 0

  for (const place of places) {
    const [destAccess, walkOutMin, walkBackMin, bikeOutMin, bikeBackMin] = await Promise.all([
      useBus ? accessStops(place) : Promise.resolve([] as WalkStop[]),
      useWalk ? directWalk(candidate, place) : Promise.resolve(0),
      useWalk ? directWalk(place, candidate) : Promise.resolve(0),
      useBike ? directBike(candidate, place) : Promise.resolve(0),
      useBike ? directBike(place, candidate) : Promise.resolve(0),
    ])

    const legs: LegResult[] = []
    const busLegs: LegResult[] = []

    const chooseBestLeg = (
      direction: LegDirection,
      day: number,
      plan: DirectLeg | null,
      targetMin: number,
      timeMode: TimeMode,
    ) => {
      const directTimes =
        direction === 'outbound'
          ? { walk: walkOutMin, bike: bikeOutMin }
          : { walk: walkBackMin, bike: bikeBackMin }
      const planned = plan
        ? legFromPlan(direction, day, plan, directTimes.walk, targetMin, timeMode)
        : null
      if (planned?.mode === 'bus') busLegs.push(planned)

      // Direct walk and own-bike options are schedule-independent. Ties prefer
      // walking; the bus only wins when it is strictly faster than both.
      const directCandidates: LegResult[] = []
      if (useWalk) {
        directCandidates.push(
          directLegResult(direction, day, 'walk', directTimes.walk, targetMin, timeMode),
        )
      }
      if (useBike) {
        directCandidates.push(
          directLegResult(direction, day, 'bike', directTimes.bike, targetMin, timeMode),
        )
      }
      let bestDirect: LegResult | null = null
      for (const candidateLeg of directCandidates) {
        if (!bestDirect || candidateLeg.totalMin < bestDirect.totalMin) bestDirect = candidateLeg
      }

      const best =
        planned?.mode === 'bus' && (!bestDirect || planned.totalMin < bestDirect.totalMin)
          ? planned
          : bestDirect
      if (best) legs.push(best)
    }

    for (const day of place.days) {
      if (place.out) {
        const target = hhmmToMinutes(place.out.time)
        const plan = useBus
          ? planDirectLeg({
              boarding: candidateAccess,
              alighting: destAccess,
              day,
              mode: place.out.mode,
              timeMin: target,
            })
          : null
        chooseBestLeg('outbound', day, plan, target, place.out.mode)
      }
      if (place.back) {
        const target = hhmmToMinutes(place.back.time)
        const plan = useBus
          ? planDirectLeg({
              boarding: destAccess,
              alighting: candidateAccess,
              day,
              mode: place.back.mode,
              timeMin: target,
            })
          : null
        chooseBestLeg('inbound', day, plan, target, place.back.mode)
      }
    }

    const busAvgMin = busLegs.length ? mean(busLegs.map((l) => l.totalMin)) : null
    const options = busLegs.length ? Math.min(...busLegs.map((l) => l.options)) : 0

    const direction = (dir: LegDirection): DirectionResult | null => {
      let leg: LegResult | null = null
      for (const l of legs) {
        if (l.direction !== dir) continue
        if (!leg || l.totalMin < leg.totalMin) leg = l
      }
      if (!leg) {
        return { min: null, leg: null, mode: null, headwayMin: null }
      }
      return {
        min: leg.totalMin,
        leg,
        mode: leg.mode,
        headwayMin: leg.mode === 'bus' ? leg.headwayMin : null,
      }
    }

    const out = place.out ? direction('outbound') : null
    const back = place.back ? direction('inbound') : null
    const missing = (place.out != null && out?.min == null) || (place.back != null && back?.min == null)
    const roundTripMin = missing ? null : (out?.min ?? 0) + (back?.min ?? 0)

    weeklyTotal += legs.reduce((sum, l) => sum + l.totalMin, 0)
    legCount += legs.length

    results.push({
      placeId: place.id,
      name: place.name,
      icon: place.icon,
      walkMin: { out: walkOutMin, back: walkBackMin },
      bikeMin: { out: bikeOutMin, back: bikeBackMin },
      legs,
      out,
      back,
      roundTripMin,
      busAvgMin,
      options,
      hasBus: busLegs.length > 0,
    })
  }

  const averageMin = legCount ? weeklyTotal / legCount : 0

  return {
    places: results,
    weeklyTotalMin: weeklyTotal,
    averageMin,
    legCount,
    verdict: verdictFor(averageMin),
  }
}

/**
 * All bus options for a place on a given weekday, per direction, for the bottom
 * "route options" drawer.
 */
export async function placeAlternatives(
  candidate: LatLon,
  place: Place,
  day: number,
): Promise<PlaceAlternatives> {
  const [candidateAccess, destAccess] = await Promise.all([
    accessStops(candidate),
    accessStops(place),
  ])

  const out = place.out
    ? planAlternatives({
        boarding: candidateAccess,
        alighting: destAccess,
        day,
        mode: place.out.mode,
        timeMin: hhmmToMinutes(place.out.time),
      })
    : []
  const back = place.back
    ? planAlternatives({
        boarding: destAccess,
        alighting: candidateAccess,
        day,
        mode: place.back.mode,
        timeMin: hhmmToMinutes(place.back.time),
      })
    : []

  return { out, back }
}
