import type { LatLon, RideSegment, RideStep, RouteAlternative } from '../../shared/types'
import transitData from '../data/transit.json'

interface RawTrip {
  r: number
  s: string
  sh: number
  t: [number, number, number][] // [stopIdx, depMin, arrMin]
}

interface TransitData {
  generatedAt: string
  routes: { id: string; short: string; long: string; color: string }[]
  stops: { id: string; name: string; lat: number; lon: number }[]
  services: Record<string, number[]>
  shapes: [number, number][][]
  trips: RawTrip[]
}

const data = transitData as unknown as TransitData

export interface TransitStop {
  id: string
  name: string
  lat: number
  lon: number
}

export const transitStops: TransitStop[] = data.stops
export const transitRoutes = data.routes

interface Trip {
  routeIdx: number
  serviceId: string
  shapeIdx: number
  stops: [number, number, number][]
}

const trips: Trip[] = data.trips.map((t) => ({
  routeIdx: t.r,
  serviceId: t.s,
  shapeIdx: t.sh ?? -1,
  stops: t.t,
}))

const shapes: [number, number][][] = data.shapes ?? []

/** stopIdx → indices of trips that call there (each trip listed once per stop). */
const stopTrips: number[][] = data.stops.map(() => [])
trips.forEach((trip, tripIdx) => {
  const seen = new Set<number>()
  for (const [stopIdx] of trip.stops) {
    if (seen.has(stopIdx)) continue
    seen.add(stopIdx)
    stopTrips[stopIdx]?.push(tripIdx)
  }
})

export function runsOn(serviceId: string, day: number): boolean {
  const bits = data.services[serviceId]
  return !!bits && bits[day] === 1
}

export interface WalkStop {
  stopIdx: number
  walkMin: number
}

export interface DirectLegQuery {
  boarding: WalkStop[]
  alighting: WalkStop[]
  /** 0=Mon … 6=Sun */
  day: number
  mode: 'arriveBy' | 'departAt'
  /** Deadline (arriveBy) or departure time (departAt), in minutes. */
  timeMin: number
  /** Window used to count flexible alternatives (default 90 min). */
  flexibilityWindowMin?: number
}

export interface DirectLeg {
  found: boolean
  totalMin: number
  rideMin: number
  waitMin: number
  accessMin: number
  egressMin: number
  routeShort: string
  boardStop: string
  alightStop: string
  boardCoords: LatLon | null
  alightCoords: LatLon | null
  ridePath: LatLon[] | null
  /** Name of the transfer stop, or null for a direct trip. */
  transferStop: string | null
  /** Per-bus ride geometry (1 for direct, 2 for one transfer). */
  rideSegments: RideSegment[] | null
  /** Ordered bus rides with stops and durations. */
  rides: RideStep[]
  transferCoords: LatLon | null
  timeMode: 'arriveBy' | 'departAt'
  /** Actual time you leave the origin. */
  departMin: number | null
  /** Actual time you reach the destination. */
  arriveMin: number | null
  options: number
  headwayMin: number | null
}

const NO_LEG: DirectLeg = {
  found: false,
  totalMin: 0,
  rideMin: 0,
  waitMin: 0,
  accessMin: 0,
  egressMin: 0,
  routeShort: '',
  boardStop: '',
  alightStop: '',
  boardCoords: null,
  alightCoords: null,
  ridePath: null,
  transferStop: null,
  rideSegments: null,
  rides: [],
  transferCoords: null,
  timeMode: 'arriveBy',
  departMin: null,
  arriveMin: null,
  options: 0,
  headwayMin: null,
}

function nearestVertex(shape: [number, number][], lat: number, lon: number): number {
  let bestIdx = 0
  let bestDist = Number.POSITIVE_INFINITY
  for (const [i, point] of shape.entries()) {
    const dLat = point[0] - lat
    const dLon = point[1] - lon
    const d = dLat * dLat + dLon * dLon
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  return bestIdx
}

/** Slice a trip's shape between the boarding and alighting stops. */
function sliceRide(shapeIdx: number, boardIdx: number, alightIdx: number): LatLon[] | null {
  const board = transitStops[boardIdx]
  const alight = transitStops[alightIdx]
  if (!board || !alight) return null

  const shape = shapes[shapeIdx]
  if (!shape || shape.length < 2) {
    return [
      { lat: board.lat, lon: board.lon },
      { lat: alight.lat, lon: alight.lon },
    ]
  }

  let b = nearestVertex(shape, board.lat, board.lon)
  let a = nearestVertex(shape, alight.lat, alight.lon)
  if (a < b) {
    const tmp = b
    b = a
    a = tmp
  }

  const points: LatLon[] = [{ lat: board.lat, lon: board.lon }]
  for (const point of shape.slice(b, a + 1)) {
    points.push({ lat: point[0], lon: point[1] })
  }
  points.push({ lat: alight.lat, lon: alight.lon })
  return points
}

/**
 * Scheduled headway (median gap) and last departure of a route at a stop, for the same
 * direction (shape) on that weekday.
 */
function routeServiceAt(
  routeIdx: number,
  shapeIdx: number,
  stopIdx: number,
  day: number,
): { headwayMin: number | null; lastDepartMin: number | null } {
  const times: number[] = []
  for (const idx of stopTrips[stopIdx] ?? []) {
    const trip = trips[idx]
    if (!trip) continue
    if (trip.routeIdx !== routeIdx) continue
    if (shapeIdx >= 0 && trip.shapeIdx !== shapeIdx) continue
    if (!runsOn(trip.serviceId, day)) continue
    for (const [sIdx, dep] of trip.stops) {
      if (sIdx === stopIdx) {
        times.push(dep)
        break
      }
    }
  }
  if (times.length === 0) return { headwayMin: null, lastDepartMin: null }
  times.sort((a, b) => a - b)
  const lastDepartMin = times[times.length - 1] ?? null
  if (times.length < 2) return { headwayMin: null, lastDepartMin }
  const gaps: number[] = []
  for (let i = 1; i < times.length; i++) {
    const current = times[i]
    const previous = times[i - 1]
    if (current != null && previous != null) gaps.push(current - previous)
  }
  gaps.sort((a, b) => a - b)
  const mid = Math.floor(gaps.length / 2)
  let headwayMin: number | null = null
  if (gaps.length % 2) {
    headwayMin = gaps[mid] ?? null
  } else {
    const lower = gaps[mid - 1]
    const upper = gaps[mid]
    if (lower != null && upper != null) headwayMin = (lower + upper) / 2
  }
  return { headwayMin, lastDepartMin }
}

function tripHeadway(tripIdx: number, stopIdx: number, day: number): number | null {
  const chosen = trips[tripIdx]
  if (!chosen) return null
  return routeServiceAt(chosen.routeIdx, chosen.shapeIdx, stopIdx, day).headwayMin
}

const MIN_TRANSFER_MIN = 3

interface FirstHop {
  depA: number
  arrX: number
  access: number
  boardIdx: number
  tripIdx: number
}

interface SecondHop {
  depB: number
  arrD: number
  egress: number
  alightIdx: number
  tripIdx: number
}

/** Best single-transfer itinerary (1 change, min transfer time), or null. */
function planTransferLeg(
  boarding: WalkStop[],
  alightMap: Map<number, number>,
  day: number,
  mode: 'arriveBy' | 'departAt',
  timeMin: number,
  window: number,
): DirectLeg | null {
  // Stops from which a destination is reachable on some trip that day.
  const canReachDest = new Set<number>()
  for (const dIdx of alightMap.keys()) {
    for (const tripIdx of stopTrips[dIdx] ?? []) {
      const trip = trips[tripIdx]
      if (!trip || !runsOn(trip.serviceId, day)) continue
      let firstAlight = -1
      for (const [i, stop] of trip.stops.entries()) {
        if (alightMap.has(stop[0])) {
          firstAlight = i
          break
        }
      }
      if (firstAlight > 0) {
        for (const stop of trip.stops.slice(0, firstAlight)) canReachDest.add(stop[0])
      }
    }
  }
  if (canReachDest.size === 0) return null

  // First hops: boarding stop → transfer stop X.
  const firstByStop = new Map<number, FirstHop[]>()
  for (const board of boarding) {
    for (const tripIdx of stopTrips[board.stopIdx] ?? []) {
      const trip = trips[tripIdx]
      if (!trip || !runsOn(trip.serviceId, day)) continue
      const seq = trip.stops
      for (const [p, boardCall] of seq.entries()) {
        if (boardCall[0] !== board.stopIdx) continue
        const depA = boardCall[1]
        if (mode === 'departAt' && depA < timeMin + board.walkMin) continue
        for (const nextCall of seq.slice(p + 1)) {
          const X = nextCall[0]
          if (!canReachDest.has(X)) continue
          let list = firstByStop.get(X)
          if (!list) {
            list = []
            firstByStop.set(X, list)
          }
          list.push({
            depA,
            arrX: nextCall[2],
            access: board.walkMin,
            boardIdx: board.stopIdx,
            tripIdx,
          })
        }
      }
    }
  }
  if (firstByStop.size === 0) return null

  // Second hops: transfer stop X → destination stop.
  const secondByStop = new Map<number, SecondHop[]>()
  for (const X of firstByStop.keys()) {
    const list: SecondHop[] = []
    for (const tripIdx of stopTrips[X] ?? []) {
      const trip = trips[tripIdx]
      if (!trip || !runsOn(trip.serviceId, day)) continue
      const seq = trip.stops
      for (const [p, transferCall] of seq.entries()) {
        if (transferCall[0] !== X) continue
        const depB = transferCall[1]
        for (const nextCall of seq.slice(p + 1)) {
          const egress = alightMap.get(nextCall[0])
          if (egress == null) continue
          list.push({ depB, arrD: nextCall[2], egress, alightIdx: nextCall[0], tripIdx })
        }
      }
    }
    if (list.length) secondByStop.set(X, list)
  }

  let chosen: DirectLeg | null = null
  const feasibleFirstTrips = new Set<number>()

  for (const [X, firstHops] of firstByStop) {
    const seconds = secondByStop.get(X)
    if (!seconds) continue

    seconds.sort((a, b) => a.depB - b.depB)
    const n = seconds.length
    const suffixArrive = new Array<number>(n)
    const suffixArg = new Array<number>(n)
    let minArrive = Number.POSITIVE_INFINITY
    let arg = -1
    for (let i = n - 1; i >= 0; i--) {
      const option = seconds[i]
      if (!option) continue
      const value = option.arrD + option.egress
      if (value < minArrive) {
        minArrive = value
        arg = i
      }
      suffixArrive[i] = minArrive
      suffixArg[i] = arg
    }

    for (const first of firstHops) {
      const ready = first.arrX + MIN_TRANSFER_MIN
      let lo = 0
      let hi = n
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        const option = seconds[mid]
        if (option && option.depB < ready) lo = mid + 1
        else hi = mid
      }
      if (lo >= n) continue

      const suffixIdx = suffixArg[lo]
      if (suffixIdx == null) continue
      const second = seconds[suffixIdx]
      if (!second) continue
      const arrival = second.arrD + second.egress
      if (mode === 'arriveBy' && arrival > timeMin) continue

      const originDepart = first.depA - first.access
      const ride1 = first.arrX - first.depA
      const ride2 = second.arrD - second.depB
      const transferWait = second.depB - first.arrX
      const total = first.access + ride1 + transferWait + ride2 + second.egress

      if (mode === 'arriveBy') {
        if (arrival >= timeMin - window) feasibleFirstTrips.add(first.tripIdx)
      } else if (originDepart <= timeMin + window) {
        feasibleFirstTrips.add(first.tripIdx)
      }

      const better =
        !chosen ||
        (mode === 'arriveBy'
          ? originDepart > (chosen.departMin ?? -Number.POSITIVE_INFINITY) ||
            (originDepart === chosen.departMin && total < chosen.totalMin)
          : arrival < (chosen.arriveMin ?? Number.POSITIVE_INFINITY) ||
            (arrival === chosen.arriveMin && total < chosen.totalMin))
      if (!better) continue

      const firstTrip = trips[first.tripIdx]
      const secondTrip = trips[second.tripIdx]
      if (!firstTrip || !secondTrip) continue
      const firstRouteIdx = firstTrip.routeIdx
      const secondRouteIdx = secondTrip.routeIdx
      const firstRouteShort = transitRoutes[firstRouteIdx]?.short || '?'
      const secondRouteShort = transitRoutes[secondRouteIdx]?.short || '?'
      const boardCoords = transitStops[first.boardIdx] ?? null
      const transferCoords = transitStops[X] ?? null
      const alightCoords = transitStops[second.alightIdx] ?? null
      const pathA =
        sliceRide(firstTrip.shapeIdx, first.boardIdx, X) ??
        (boardCoords && transferCoords ? [boardCoords, transferCoords] : [])
      const pathB =
        sliceRide(secondTrip.shapeIdx, X, second.alightIdx) ??
        (transferCoords && alightCoords ? [transferCoords, alightCoords] : [])

      chosen = {
        found: true,
        totalMin: total,
        rideMin: ride1 + ride2,
        waitMin: transferWait,
        accessMin: first.access,
        egressMin: second.egress,
        routeShort: `${firstRouteShort} → ${secondRouteShort}`,
        boardStop: transitStops[first.boardIdx]?.name || '',
        alightStop: transitStops[second.alightIdx]?.name || '',
        boardCoords,
        alightCoords,
        ridePath: [...pathA, ...pathB],
        rideSegments: [
          { points: pathA, route: firstRouteShort },
          { points: pathB, route: secondRouteShort },
        ],
        rides: [
          {
            routeShort: firstRouteShort,
            fromStop: boardCoords?.name || '',
            toStop: transferCoords?.name || '',
            rideMin: ride1,
          },
          {
            routeShort: secondRouteShort,
            fromStop: transferCoords?.name || '',
            toStop: alightCoords?.name || '',
            rideMin: ride2,
          },
        ],
        transferCoords,
        transferStop: transitStops[X]?.name || '',
        timeMode: mode,
        departMin: originDepart,
        arriveMin: arrival,
        options: 0,
        headwayMin: null,
      }
    }
  }

  if (!chosen) return null
  chosen.options = feasibleFirstTrips.size
  return chosen
}

/**
 * Best connection between boarding and alighting stops for a weekday and time,
 * allowing either a direct bus or a single transfer (min transfer time).
 *
 * - arriveBy: latest departure that still arrives by `timeMin` (timed to the bus).
 * - departAt: you can leave at or after `timeMin`; pick the earliest arrival (tie-break:
 *   least total), so a gap in service doesn't inflate the trip.
 */
export function planDirectLeg(query: DirectLegQuery): DirectLeg {
  const { boarding, alighting, day, mode, timeMin } = query
  const window = query.flexibilityWindowMin ?? 90

  const alightMap = new Map<number, number>()
  for (const a of alighting) {
    const prev = alightMap.get(a.stopIdx)
    if (prev == null || a.walkMin < prev) alightMap.set(a.stopIdx, a.walkMin)
  }

  let best: {
    total: number
    ride: number
    wait: number
    access: number
    egress: number
    routeIdx: number
    tripIdx: number
    boardIdx: number
    alightIdx: number
    depA: number
    arrB: number
  } | null = null

  const optionTrips = new Set<number>()

  for (const board of boarding) {
    const tripIdxs = stopTrips[board.stopIdx]
    if (!tripIdxs) continue

    for (const tripIdx of tripIdxs) {
      const trip = trips[tripIdx]
      if (!trip || !runsOn(trip.serviceId, day)) continue
      const seq = trip.stops

      for (const [p, boardCall] of seq.entries()) {
        if (boardCall[0] !== board.stopIdx) continue
        const depA = boardCall[1]
        if (mode === 'departAt' && depA < timeMin + board.walkMin) continue

        let counted = false
        for (const nextCall of seq.slice(p + 1)) {
          const egress = alightMap.get(nextCall[0])
          if (egress == null) continue
          const arrB = nextCall[2]

          let total: number
          let wait: number
          if (mode === 'arriveBy') {
            if (arrB + egress > timeMin) continue
            total = board.walkMin + (arrB - depA) + egress
            wait = 0
            if (!counted && arrB + egress >= timeMin - window) {
              optionTrips.add(tripIdx)
              counted = true
            }
          } else {
            // departAt: leave no earlier than `timeMin`, timed to catch this bus.
            total = board.walkMin + (arrB - depA) + egress
            wait = 0
            if (!counted && depA <= timeMin + window) {
              optionTrips.add(tripIdx)
              counted = true
            }
          }

          const leaveBy = depA - board.walkMin
          const arrival = arrB + egress
          const isBetter =
            !best ||
            (mode === 'arriveBy'
              ? leaveBy > best.depA - best.access ||
                (leaveBy === best.depA - best.access && total < best.total)
              : arrival < best.arrB + best.egress ||
                (arrival === best.arrB + best.egress && total < best.total))

          if (isBetter) {
            best = {
              total,
              ride: arrB - depA,
              wait,
              access: board.walkMin,
              egress,
              routeIdx: trip.routeIdx,
              tripIdx,
              boardIdx: board.stopIdx,
              alightIdx: nextCall[0],
              depA,
              arrB,
            }
          }
        }
      }
    }
  }

  let directLeg: DirectLeg | null = null
  if (best) {
    const headwayMin = tripHeadway(best.tripIdx, best.boardIdx, day)

    const directPath = sliceRide(trips[best.tripIdx]?.shapeIdx ?? -1, best.boardIdx, best.alightIdx)
    directLeg = {
      found: true,
      totalMin: best.total,
      rideMin: best.ride,
      waitMin: best.wait,
      accessMin: best.access,
      egressMin: best.egress,
      routeShort: transitRoutes[best.routeIdx]?.short || '?',
      boardStop: transitStops[best.boardIdx]?.name || '',
      alightStop: transitStops[best.alightIdx]?.name || '',
      boardCoords: transitStops[best.boardIdx] ?? null,
      alightCoords: transitStops[best.alightIdx] ?? null,
      ridePath: directPath,
      rideSegments: directPath
        ? [{ points: directPath, route: transitRoutes[best.routeIdx]?.short || '?' }]
        : null,
      rides: [
        {
          routeShort: transitRoutes[best.routeIdx]?.short || '?',
          fromStop: transitStops[best.boardIdx]?.name || '',
          toStop: transitStops[best.alightIdx]?.name || '',
          rideMin: best.ride,
        },
      ],
      transferCoords: null,
      transferStop: null,
      timeMode: mode,
      departMin: best.depA - best.access,
      arriveMin: best.arrB + best.egress,
      options: optionTrips.size,
      headwayMin,
    }
  }

  const transferLeg = planTransferLeg(boarding, alightMap, day, mode, timeMin, window)

  if (!directLeg) return transferLeg ?? { ...NO_LEG }
  if (!transferLeg) return directLeg

  if (mode === 'arriveBy') {
    if (transferLeg.departMin! > directLeg.departMin!) return transferLeg
    if (transferLeg.departMin! < directLeg.departMin!) return directLeg
    return transferLeg.totalMin < directLeg.totalMin ? transferLeg : directLeg
  }
  if (transferLeg.arriveMin! < directLeg.arriveMin!) return transferLeg
  if (transferLeg.arriveMin! > directLeg.arriveMin!) return directLeg
  return transferLeg.totalMin < directLeg.totalMin ? transferLeg : directLeg
}

/**
 * All route options for a query: direct routes (grouped by line, each with best timing,
 * headway, count and last departure) plus the best one-transfer option.
 */
export function planAlternatives(query: DirectLegQuery): RouteAlternative[] {
  const { boarding, alighting, day, mode, timeMin } = query
  const window = query.flexibilityWindowMin ?? 90

  const alightMap = new Map<number, number>()
  for (const a of alighting) {
    const prev = alightMap.get(a.stopIdx)
    if (prev == null || a.walkMin < prev) alightMap.set(a.stopIdx, a.walkMin)
  }

  interface RouteAcc {
    routeIdx: number
    bestTotal: number
    bestDepart: number
    bestArrive: number
    bestBoardIdx: number
    bestAlightIdx: number
    bestAccess: number
    bestEgress: number
    bestTripIdx: number
    trips: Set<number>
  }
  const byRoute = new Map<number, RouteAcc>()

  for (const board of boarding) {
    for (const tripIdx of stopTrips[board.stopIdx] ?? []) {
      const trip = trips[tripIdx]
      if (!trip || !runsOn(trip.serviceId, day)) continue
      const seq = trip.stops
      for (const [p, boardCall] of seq.entries()) {
        if (boardCall[0] !== board.stopIdx) continue
        const depA = boardCall[1]
        if (mode === 'departAt' && (depA < timeMin + board.walkMin || depA > timeMin + window)) {
          continue
        }
        for (const nextCall of seq.slice(p + 1)) {
          const egress = alightMap.get(nextCall[0])
          if (egress == null) continue
          const arrB = nextCall[2]
          const arrival = arrB + egress
          if (mode === 'arriveBy' && (arrival > timeMin || arrival < timeMin - window)) continue

          const total = board.walkMin + (arrB - depA) + egress
          let acc = byRoute.get(trip.routeIdx)
          if (!acc) {
            acc = {
              routeIdx: trip.routeIdx,
              bestTotal: total,
              bestDepart: depA - board.walkMin,
              bestArrive: arrival,
              bestBoardIdx: board.stopIdx,
              bestAlightIdx: nextCall[0],
              bestAccess: board.walkMin,
              bestEgress: egress,
              bestTripIdx: tripIdx,
              trips: new Set(),
            }
            byRoute.set(trip.routeIdx, acc)
          }
          acc.trips.add(tripIdx)
          const departMin = depA - board.walkMin
          const arriveMin = arrival
          const better =
            mode === 'arriveBy'
              ? departMin > acc.bestDepart ||
                (departMin === acc.bestDepart && total < acc.bestTotal)
              : arriveMin < acc.bestArrive ||
                (arriveMin === acc.bestArrive && total < acc.bestTotal)
          if (better) {
            acc.bestTotal = total
            acc.bestDepart = departMin
            acc.bestArrive = arriveMin
            acc.bestBoardIdx = board.stopIdx
            acc.bestAlightIdx = nextCall[0]
            acc.bestAccess = board.walkMin
            acc.bestEgress = egress
            acc.bestTripIdx = tripIdx
          }
        }
      }
    }
  }

  const alternatives: RouteAlternative[] = []
  for (const acc of byRoute.values()) {
    const trip = trips[acc.bestTripIdx]
    if (!trip) continue
    const service = routeServiceAt(acc.routeIdx, trip.shapeIdx, acc.bestBoardIdx, day)
    const boardStop = transitStops[acc.bestBoardIdx]
    const alightStop = transitStops[acc.bestAlightIdx]
    alternatives.push({
      kind: 'direct',
      routeShort: transitRoutes[acc.routeIdx]?.short || '?',
      departMin: acc.bestDepart,
      arriveMin: acc.bestArrive,
      totalMin: acc.bestTotal,
      headwayMin: service.headwayMin,
      options: acc.trips.size,
      lastDepartMin: service.lastDepartMin,
      boardStop: boardStop?.name || '',
      alightStop: alightStop?.name || '',
      boardCoords: boardStop ?? null,
      alightCoords: alightStop ?? null,
      accessMin: acc.bestAccess,
      egressMin: acc.bestEgress,
      transferStop: null,
      transferCoords: null,
      transferWaitMin: null,
      ridePath: sliceRide(trip.shapeIdx, acc.bestBoardIdx, acc.bestAlightIdx),
      rides: [
        {
          routeShort: transitRoutes[acc.routeIdx]?.short || '?',
          fromStop: boardStop?.name || '',
          toStop: alightStop?.name || '',
          rideMin: acc.bestTotal - acc.bestAccess - acc.bestEgress,
        },
      ],
    })
  }

  const transfer = planTransferLeg(boarding, alightMap, day, mode, timeMin, window)
  if (transfer) {
    alternatives.push({
      kind: 'transfer',
      routeShort: transfer.routeShort,
      departMin: transfer.departMin ?? 0,
      arriveMin: transfer.arriveMin ?? 0,
      totalMin: transfer.totalMin,
      headwayMin: null,
      options: transfer.options,
      lastDepartMin: null,
      boardStop: transfer.boardStop,
      alightStop: transfer.alightStop,
      boardCoords: transfer.boardCoords,
      alightCoords: transfer.alightCoords,
      accessMin: transfer.accessMin,
      egressMin: transfer.egressMin,
      transferStop: transfer.transferStop,
      transferCoords: transfer.transferCoords,
      transferWaitMin: transfer.waitMin,
      ridePath: transfer.ridePath,
      rides: transfer.rides,
    })
  }

  alternatives.sort((a, b) => a.totalMin - b.totalMin)
  return alternatives
}
