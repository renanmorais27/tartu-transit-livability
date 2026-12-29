import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { timeColor } from '../../shared/color'
import { api } from '../api'
import { ALL_TRAVEL_MODES } from '../../shared/modes'
import { loadModes, saveModes } from '../storage'
import type {
  DirectionResult,
  JourneyDirection,
  LatLon,
  LivabilityScore,
  MapJourney,
  PlaceAlternatives,
  RouteAlternative,
  RouteOverlay,
  TravelMode,
  WalkRouteInfo,
} from '../../shared/types'
import { useCandidatesStore } from './candidates'
import { usePlacesStore } from './places'

export const useLivabilityStore = defineStore('livability', () => {
  const candidates = useCandidatesStore()
  const places = usePlacesStore()

  const score = ref<LivabilityScore | null>(null)
  const scoreLoading = ref(false)
  const journeys = ref<MapJourney[]>([])
  let scoreReq = 0
  let journeyReq = 0

  /** Modes the user allows for best-route calculation (default: all three). */
  const enabledModes = ref<TravelMode[]>(loadModes())

  function toggleMode(mode: TravelMode) {
    const active = enabledModes.value.includes(mode)
    // Keep at least one mode enabled.
    if (active && enabledModes.value.length === 1) return
    const next = active
      ? enabledModes.value.filter((m) => m !== mode)
      : ALL_TRAVEL_MODES.filter((m) => m === mode || enabledModes.value.includes(m))
    enabledModes.value = next
    saveModes(next)
  }

  const optionsDay = ref<number>(0)
  const alternatives = ref<PlaceAlternatives | null>(null)
  const optionsLoading = ref(false)
  const hoveredAlt = ref<RouteAlternative | null>(null)
  let optionsReq = 0

  type DirectOption = {
    out: WalkRouteInfo | null
    back: WalkRouteInfo | null
  }

  /** Direct walk (candidate ↔ place): directional route geometry and distance for the Walk tab. */
  const walkOption = ref<DirectOption | null>(null)

  /** Direct cycling (candidate ↔ place): directional route geometry and distance for the Bike tab. */
  const bikeOption = ref<DirectOption | null>(null)

  const directOptionReq: Record<'walk' | 'bike', number> = { walk: 0, bike: 0 }

  const overlayRoute = ref<RouteOverlay | null>(null)
  let hoverReq = 0

  /** Direction-aware route cache (geometry + distance) for direct Walk/Bike options. */
  const directOptionCache = new Map<string, Promise<WalkRouteInfo | null>>()
  function fetchDirectOption(
    mode: 'walk' | 'bike',
    from: LatLon,
    to: LatLon,
  ): Promise<WalkRouteInfo | null> {
    const key = `${mode}:${from.lat.toFixed(5)},${from.lon.toFixed(5)}|${to.lat.toFixed(5)},${to.lon.toFixed(5)}`
    const cached = directOptionCache.get(key)
    if (cached) return cached
    const request =
      mode === 'bike' ? api.bikeGeometry(from, to) : api.walkGeometry(from, to)
    const promise = request
      .then((info) => {
        if (!info.geometry) directOptionCache.delete(key)
        return info
      })
      .catch(() => {
        directOptionCache.delete(key)
        return null
      })
    directOptionCache.set(key, promise)
    return promise
  }

  const activeResult = computed(
    () => score.value?.places.find((p) => p.placeId === places.activePlaceId) ?? null,
  )

  // --- Livability -----------------------------------------------------------
  async function recomputeScore() {
    const point = candidates.candidate
    if (!point || places.places.length === 0) {
      score.value = null
      scoreLoading.value = false
      journeys.value = []
      return
    }
    const id = ++scoreReq
    scoreLoading.value = true
    try {
      const result = await api.livability(point, places.places, enabledModes.value)
      if (id === scoreReq) score.value = result
    } catch (error) {
      console.warn('Livability computation failed:', error)
      if (id === scoreReq) score.value = null
    } finally {
      if (id === scoreReq) scoreLoading.value = false
    }
  }

  async function buildAllJourneys(result: LivabilityScore, cand: LatLon) {
    const id = ++journeyReq
    const out: MapJourney[] = []

    for (const placeResult of result.places) {
      const place = places.places.find((p) => p.id === placeResult.placeId)
      if (!place) continue
      const placePoint: LatLon = { lat: place.lat, lon: place.lon }

      const directions: { label: JourneyDirection; dir: DirectionResult }[] = []
      if (placeResult.out) directions.push({ label: 'there', dir: placeResult.out })
      if (placeResult.back) directions.push({ label: 'back', dir: placeResult.back })

      for (const { label, dir } of directions) {
        if (dir.min == null || dir.mode == null) continue
        const leg = dir.leg
        const useBus =
          dir.mode === 'bus' && leg != null && leg.boardCoords != null && leg.alightCoords != null
        const journeyId = `${placeResult.placeId}:${label}`

        if (!useBus) {
          const inbound = label === 'back'
          const from = inbound ? placePoint : cand
          const to = inbound ? cand : placePoint
          if (dir.mode === 'bike') {
            let bike: LatLon[] | null = null
            try {
              bike = (await api.bikeGeometry(from, to)).geometry
            } catch {
              bike = null
            }
            out.push({
              placeId: placeResult.placeId,
              id: journeyId,
              direction: label,
              color: timeColor(dir.min),
              segments: [{ kind: 'bike', points: bike ?? [from, to] }],
              board: null,
              alight: null,
              transfer: null,
            })
            continue
          }
          let walk: LatLon[] | null = null
          try {
            walk = (await api.walkGeometry(from, to)).geometry
          } catch {
            walk = null
          }
          out.push({
            placeId: placeResult.placeId,
            id: journeyId,
            direction: label,
            color: timeColor(dir.min),
            segments: [{ kind: 'walk', points: walk ?? [from, to] }],
            board: null,
            alight: null,
            transfer: null,
          })
          continue
        }

        const board = leg.boardCoords as LatLon
        const alight = leg.alightCoords as LatLon
        // Outbound: candidate → board, then alight → place.
        // Inbound:  place → board, then alight → candidate.
        const inbound = leg.direction === 'inbound'
        const accessFrom = inbound ? placePoint : cand
        const egressTo = inbound ? cand : placePoint
        const [access, egress] = await Promise.all([
          api.walkGeometry(accessFrom, board).then((r) => r.geometry).catch(() => null),
          api.walkGeometry(alight, egressTo).then((r) => r.geometry).catch(() => null),
        ])

        const rideSegments =
          leg.rideSegments && leg.rideSegments.length > 0
            ? leg.rideSegments.map((segment) => ({
                kind: 'ride' as const,
                points: segment.points,
                label: segment.route,
              }))
            : [
                {
                  kind: 'ride' as const,
                  points: leg.ridePath ?? [board, alight],
                  label: leg.routeShort,
                },
              ]

        const firstLegRide = leg.rideSegments?.[0]
        const secondLegRide = leg.rideSegments?.[1]
        const transfer =
          leg.transferCoords &&
          leg.rideSegments?.length === 2 &&
          firstLegRide &&
          secondLegRide
            ? {
                lat: leg.transferCoords.lat,
                lon: leg.transferCoords.lon,
                name: leg.transferStop ?? '',
                label: `${firstLegRide.route} → ${secondLegRide.route}`,
              }
            : null

        out.push({
          placeId: placeResult.placeId,
          id: journeyId,
          direction: label,
          color: timeColor(leg.totalMin),
          segments: [
            { kind: 'walk', points: access ?? [accessFrom, board] },
            ...rideSegments,
            { kind: 'walk', points: egress ?? [alight, egressTo] },
          ],
          board: { lat: board.lat, lon: board.lon, name: leg.boardStop },
          alight: { lat: alight.lat, lon: alight.lon, name: leg.alightStop },
          transfer,
        })
      }
    }

    if (id === journeyReq) journeys.value = out
  }

  // --- Alternatives for the selected place ----------------------------------
  async function fetchAlternatives() {
    const id = ++optionsReq
    const place = places.activePlace
    const cand = candidates.candidate
    if (!place || !cand || !enabledModes.value.includes('bus')) {
      alternatives.value = null
      optionsLoading.value = false
      return
    }
    optionsLoading.value = true
    try {
      const result = await api.alternatives(cand, place, optionsDay.value)
      if (id === optionsReq) alternatives.value = result
    } catch (error) {
      console.warn('Bus alternatives failed:', error)
      if (id === optionsReq) alternatives.value = null
    } finally {
      if (id === optionsReq) optionsLoading.value = false
    }
  }

  // --- Direct walk / bike geometry for the selected place ---------------------
  async function fetchDirectOptionSet(mode: 'walk' | 'bike') {
    const id = ++directOptionReq[mode]
    const target = mode === 'walk' ? walkOption : bikeOption
    const place = places.activePlace
    const cand = candidates.candidate
    if (!place || !cand || !enabledModes.value.includes(mode)) {
      target.value = null
      return
    }
    const placePoint: LatLon = { lat: place.lat, lon: place.lon }
    const [out, back] = await Promise.all([
      fetchDirectOption(mode, cand, placePoint),
      fetchDirectOption(mode, placePoint, cand),
    ])
    if (id !== directOptionReq[mode]) return
    target.value = out || back ? { out, back } : null
  }

  function setOptionsDay(day: number) {
    hoveredAlt.value = null
    overlayRoute.value = null
    optionsDay.value = day
  }

  // --- Hover -----------------------------------------------------------------
  function hoverAlt(payload: { alt: RouteAlternative; direction: 'out' | 'back' } | null) {
    void runHoverAlt(payload)
  }

  async function runHoverAlt(payload: {
    alt: RouteAlternative
    direction: 'out' | 'back'
  } | null) {
    const id = ++hoverReq
    hoveredAlt.value = payload?.alt ?? null
    if (!payload) {
      overlayRoute.value = null
      return
    }

    const alt = payload.alt
    const place = places.activePlace
    const cand = candidates.candidate
    if (!place || !cand || !alt.ridePath || alt.ridePath.length < 2) {
      overlayRoute.value = null
      return
    }

    const placePoint: LatLon = { lat: place.lat, lon: place.lon }
    const inbound = payload.direction === 'back'
    const board = alt.boardCoords
    const alight = alt.alightCoords
    const accessFrom = inbound ? placePoint : cand
    const egressTo = inbound ? cand : placePoint

    const [access, egress] = await Promise.all([
      board
        ? api.walkGeometry(accessFrom, board).then((r) => r.geometry).catch(() => null)
        : Promise.resolve(null),
      alight
        ? api.walkGeometry(alight, egressTo).then((r) => r.geometry).catch(() => null)
        : Promise.resolve(null),
    ])
    if (id !== hoverReq) return

    const walkSegments: LatLon[][] = []
    if (board) walkSegments.push(access ?? [accessFrom, board])
    if (alight) walkSegments.push(egress ?? [alight, egressTo])

    overlayRoute.value = {
      color: timeColor(alt.totalMin),
      rideSegments: [{ points: alt.ridePath, label: alt.routeShort }],
      walkSegments,
      board: board ? { lat: board.lat, lon: board.lon, name: alt.boardStop } : null,
      alight: alight ? { lat: alight.lat, lon: alight.lon, name: alt.alightStop } : null,
      transfer: alt.transferCoords
        ? {
            lat: alt.transferCoords.lat,
            lon: alt.transferCoords.lon,
            name: alt.transferStop ?? '',
            label: alt.routeShort,
          }
        : null,
    }
  }

  /** Hover a direct walk/bike direction: draw its candidate ↔ place route. */
  async function hoverDirect(mode: 'walk' | 'bike', direction: 'out' | 'back' | null) {
    const id = ++hoverReq
    hoveredAlt.value = null
    if (!direction) {
      overlayRoute.value = null
      return
    }

    const place = places.activePlace
    const cand = candidates.candidate
    if (!place || !cand) {
      overlayRoute.value = null
      return
    }

    const placePoint: LatLon = { lat: place.lat, lon: place.lon }
    const inbound = direction === 'back'
    const from = inbound ? placePoint : cand
    const to = inbound ? cand : placePoint
    const option = mode === 'walk' ? walkOption : bikeOption
    const cachedOption = inbound ? option.value?.back : option.value?.out
    let geometry = cachedOption?.geometry ?? null
    if (!geometry) {
      const info = await fetchDirectOption(mode, from, to)
      if (id !== hoverReq) return
      geometry = info?.geometry ?? null
    }

    const directTimes =
      mode === 'walk' ? activeResult.value?.walkMin : activeResult.value?.bikeMin
    const duration = directTimes ? (inbound ? directTimes.back : directTimes.out) : 0
    overlayRoute.value = {
      color: timeColor(duration),
      rideSegments: [],
      walkSegments: mode === 'walk' ? [geometry ?? [from, to]] : [],
      bikeSegments: mode === 'bike' ? [geometry ?? [from, to]] : [],
      board: null,
      alight: null,
      transfer: null,
    }
  }

  /** Hovering the Walk tab: draw the direct candidate ↔ place walking route. */
  function hoverWalk(direction: 'out' | 'back' | null) {
    void hoverDirect('walk', direction)
  }

  /** Hovering the Bike tab: draw the direct candidate ↔ place cycling route. */
  function hoverBike(direction: 'out' | 'back' | null) {
    void hoverDirect('bike', direction)
  }

  // --- Reactivity between stores --------------------------------------------
  watch(
    [() => candidates.candidate, () => places.places, () => enabledModes.value.join(',')],
    () => void recomputeScore(),
    { deep: true },
  )

  watch(score, (result) => {
    const cand = candidates.candidate
    if (result && cand) void buildAllJourneys(result, cand)
    else journeys.value = []
  })

  // Selecting a place resets its day and clears any hovered overlay.
  watch(() => places.activePlaceId, (id) => {
    const place = places.places.find((p) => p.id === id)
    optionsDay.value = place?.days[0] ?? 0
    hoveredAlt.value = null
    overlayRoute.value = null
  })

  watch(
    [
      () => places.activePlaceId,
      optionsDay,
      () => candidates.activeCandidateId,
      () => enabledModes.value.join(','),
    ],
    () => void fetchAlternatives(),
    { deep: true },
  )

  watch(
    [() => places.activePlaceId, () => candidates.candidate, () => enabledModes.value.join(',')],
    () => {
      void fetchDirectOptionSet('walk')
      void fetchDirectOptionSet('bike')
    },
    { deep: true },
  )

  watch(
    enabledModes,
    () => {
      hoveredAlt.value = null
      overlayRoute.value = null
    },
    { deep: true },
  )

  return {
    score,
    scoreLoading,
    journeys,
    enabledModes,
    toggleMode,
    optionsDay,
    alternatives,
    optionsLoading,
    hoveredAlt,
    walkOption,
    bikeOption,
    overlayRoute,
    activeResult,
    recomputeScore,
    setOptionsDay,
    hoverAlt,
    hoverWalk,
    hoverBike,
  }
})
