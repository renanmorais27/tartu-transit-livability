<script setup lang="ts">
import L from 'leaflet'
import { Icon as PinIcon, ChipPentagonBorder } from 'leaflet-extra-markers'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AccessibilityAnalysis, Candidate, LatLon, MapJourney, Place, RouteOverlay, Stop } from '../../shared/types'
import { ARROW_LEFT_RIGHT_SVG, MAP_COLORS, PIN_COLORS } from '../theme/mapStyle'
import {
  CANDIDATE_ICON_SVG,
  DRAFT_ICON_SVG,
  PLACE_ICON_SVG,
  markerIconSvg,
} from '../theme/placeIcons'

const props = defineProps<{
  stops: Stop[]
  selected: AccessibilityAnalysis | null
  showRadius: boolean
  places: Place[]
  candidates: Candidate[]
  activeCandidateId: string | null
  addingCandidate: boolean
  draftLocation: LatLon | null
  draftLabel: string
  journeys: MapJourney[]
  focusPlaceId: string | null
  focusJourneyId: string | null
  activePlaceId: string | null
  overlayRoute: RouteOverlay | null
}>()

const emit = defineEmits<{
  select: [LatLon]
  'route-focus': [id: string | null]
  'select-candidate': [id: string]
}>()

const TARTU_CENTER: L.LatLng = L.latLng(58.3776, 26.729)
const BASE_RADIUS = 4
const baseStyle: L.PathOptions = {
  color: MAP_COLORS.stopStroke,
  weight: 1,
  fillColor: MAP_COLORS.stopFill,
  fillOpacity: 0.9,
}

const mapEl = ref<HTMLDivElement | null>(null)
let map: L.Map | null = null
let selectionLayer: L.LayerGroup | null = null
let markersLayer: L.LayerGroup | null = null
let journeyLayer: L.LayerGroup | null = null
let focusLayer: L.LayerGroup | null = null
let overlayLayer: L.LayerGroup | null = null
let highlightedId: string | null = null
const markersById = new Map<string, L.CircleMarker>()

interface LineRef {
  line: L.Polyline
  kind: 'casing' | 'ride' | 'walk' | 'bike'
}
interface RenderedJourney {
  journey: MapJourney
  lines: LineRef[]
}
let renderedJourneys: RenderedJourney[] = []

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

function pinIcon(
  content: string,
  variant: 'place' | 'candidate' | 'candidate-muted' | 'draft',
): PinIcon {
  const { color, accent, content: contentColor } = PIN_COLORS[variant]
  return new PinIcon({
    svg: ChipPentagonBorder,
    color,
    accentColor: accent,
    contentHtml: content,
    contentColor,
    origin: 'bottom',
    scale: 1.15,
    shadow: 'drop',
    rootClass: 'ttl-pin',
  })
}

/** Adds the hover-expand name label to a pin's DOM root. */
function attachMarkerLabel(marker: L.Marker, label: string) {
  const root = marker.getElement()
  if (!root) return
  root.classList.add('group')
  const node = document.createElement('div')
  node.className =
    'pointer-events-none absolute left-full top-[18px] z-10 max-w-0 -translate-y-1/2 overflow-hidden opacity-0 transition-all duration-200 ease-out group-hover:max-w-[180px] group-hover:opacity-100'
  node.innerHTML = `<span class="ml-1.5 block whitespace-nowrap rounded-full bg-default px-2.5 py-1 text-xs font-semibold text-highlighted shadow-md ring ring-default">${escapeHtml(label)}</span>`
  root.appendChild(node)
}

function routeBadgeIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: 'ttl-marker',
    html: `<div class="inline-flex h-4 min-w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center whitespace-nowrap rounded-md bg-default px-1 text-[10px] font-semibold leading-none text-highlighted shadow-sm ring ring-default">${escapeHtml(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function transferIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ttl-marker',
    html: `<div class="grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-default text-highlighted shadow-md ring ring-default">${ARROW_LEFT_RIGHT_SVG}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function renderMarkers() {
  if (!map) return
  if (markersLayer) {
    markersLayer.remove()
    markersLayer = null
  }
  const layer = L.layerGroup().addTo(map)
  markersLayer = layer

  for (const place of props.places) {
    const marker = L.marker(L.latLng(place.lat, place.lon), {
      icon: pinIcon(markerIconSvg(PLACE_ICON_SVG[place.icon]), 'place'),
      keyboard: false,
    })
    marker.addTo(layer)
    attachMarkerLabel(marker, place.name)
  }

  if (props.draftLocation) {
    const draft = L.marker(L.latLng(props.draftLocation.lat, props.draftLocation.lon), {
      icon: pinIcon(markerIconSvg(DRAFT_ICON_SVG), 'draft'),
      keyboard: false,
      zIndexOffset: 500,
    }).addTo(layer)
    attachMarkerLabel(draft, props.draftLabel || 'New place')
  }

  for (const candidate of props.candidates) {
    const active = candidate.id === props.activeCandidateId
    const marker = L.marker(L.latLng(candidate.lat, candidate.lon), {
      icon: pinIcon(markerIconSvg(CANDIDATE_ICON_SVG), active ? 'candidate' : 'candidate-muted'),
      keyboard: false,
      bubblingMouseEvents: false,
      zIndexOffset: active ? 800 : 600,
    }).addTo(layer)
    marker.on('click', () => emit('select-candidate', candidate.id))
    attachMarkerLabel(marker, candidate.name)
  }
}

function renderJourneys() {
  if (!map) return
  if (journeyLayer) {
    journeyLayer.remove()
    journeyLayer = null
  }
  if (focusLayer) {
    focusLayer.remove()
    focusLayer = null
  }
  renderedJourneys = []
  if (props.journeys.length === 0) return

  const layer = L.layerGroup().addTo(map)
  journeyLayer = layer

  const hover = (id: string, entering: boolean) => () => {
    emit('route-focus', entering ? id : null)
  }

  for (const journey of props.journeys) {
    const lines: LineRef[] = []
    for (const segment of journey.segments) {
      if (segment.points.length < 2) continue
      const points = segment.points.map((p) => L.latLng(p.lat, p.lon))
      if (segment.kind === 'ride') {
        const casing = L.polyline(points, {
          color: MAP_COLORS.casing,
          weight: 7,
          opacity: 0.9,
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer)
        const main = L.polyline(points, {
          color: journey.color,
          weight: 4,
          opacity: 0.95,
          lineJoin: 'round',
          interactive: true,
          bubblingMouseEvents: false,
        }).addTo(layer)
        main.on('mouseover', hover(journey.id, true))
        main.on('mouseout', hover(journey.id, false))
        lines.push({ line: casing, kind: 'casing' }, { line: main, kind: 'ride' })
      } else if (segment.kind === 'bike') {
        const casing = L.polyline(points, {
          color: MAP_COLORS.casing,
          weight: 7,
          opacity: 0.9,
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer)
        const bike = L.polyline(points, {
          color: MAP_COLORS.bike,
          weight: 4,
          opacity: 0.95,
          lineJoin: 'round',
          interactive: true,
          bubblingMouseEvents: false,
        }).addTo(layer)
        bike.on('mouseover', hover(journey.id, true))
        bike.on('mouseout', hover(journey.id, false))
        lines.push({ line: casing, kind: 'casing' }, { line: bike, kind: 'bike' })
      } else {
        const walk = L.polyline(points, {
          color: MAP_COLORS.walk,
          weight: 3,
          opacity: 0.7,
          dashArray: '5 6',
          interactive: true,
          bubblingMouseEvents: false,
        }).addTo(layer)
        walk.on('mouseover', hover(journey.id, true))
        walk.on('mouseout', hover(journey.id, false))
        lines.push({ line: walk, kind: 'walk' })
      }
    }
    renderedJourneys.push({ journey, lines })
  }

  applyFocus()
}

function applyFocus() {
  if (!map) return
  const journeyFocus = props.focusJourneyId
  const placeFocus = props.focusPlaceId
  const overlayActive = props.overlayRoute != null
  const anyFocus = journeyFocus != null || placeFocus != null

  const isActive = (journey: MapJourney) =>
    journeyFocus != null
      ? journey.id === journeyFocus
      : placeFocus != null
        ? journey.placeId === placeFocus
        : false

  for (const item of renderedJourneys) {
    const active = isActive(item.journey)
    // While hovering a specific option, hide all base routes.
    const dim = overlayActive || (anyFocus && !active)
    for (const ref of item.lines) {
      if (ref.kind === 'casing') {
        ref.line.setStyle({ weight: active ? 9 : 7, opacity: dim ? 0.08 : 0.9 })
      } else if (ref.kind === 'ride') {
        ref.line.setStyle({ weight: active ? 5 : 4, opacity: dim ? 0.16 : 0.95 })
      } else if (ref.kind === 'bike') {
        ref.line.setStyle({ weight: active ? 5 : 4, opacity: dim ? 0.16 : 0.95 })
      } else {
        ref.line.setStyle({ opacity: dim ? 0.1 : 0.7 })
      }
      // Only the visible (active) routes should be hoverable; dimmed ones ignore the mouse.
      if (ref.kind !== 'casing') {
        const element = ref.line.getElement() as SVGElement | null
        if (element) element.style.pointerEvents = !anyFocus || active ? 'auto' : 'none'
      }
    }
  }

  if (focusLayer) {
    focusLayer.remove()
    focusLayer = null
  }
  if (!anyFocus || overlayActive) return

  const layer = L.layerGroup().addTo(map)
  focusLayer = layer

  for (const item of renderedJourneys) {
    const journey = item.journey
    if (!isActive(journey)) continue

    for (const segment of journey.segments) {
      if (segment.kind !== 'ride' || !segment.label || segment.points.length < 2) continue
      const points = segment.points.map((p) => L.latLng(p.lat, p.lon))
      const mid = points[Math.floor(points.length / 2)]
      if (!mid) continue
      L.marker(mid, { icon: routeBadgeIcon(segment.label), interactive: false, zIndexOffset: 300 }).addTo(layer)
    }

    if (journey.board) {
      L.circleMarker(L.latLng(journey.board.lat, journey.board.lon), {
        radius: 5,
        color: MAP_COLORS.casing,
        weight: 2,
        fillColor: MAP_COLORS.markerFill,
        fillOpacity: 1,
      })
        .bindTooltip(`Board · ${escapeHtml(journey.board.name)}`, { direction: 'top' })
        .addTo(layer)
    }
    if (journey.alight) {
      L.circleMarker(L.latLng(journey.alight.lat, journey.alight.lon), {
        radius: 5,
        color: MAP_COLORS.casing,
        weight: 2,
        fillColor: MAP_COLORS.markerFill,
        fillOpacity: 1,
      })
        .bindTooltip(`Alight · ${escapeHtml(journey.alight.name)}`, { direction: 'top' })
        .addTo(layer)
    }
    if (journey.transfer) {
      L.marker(L.latLng(journey.transfer.lat, journey.transfer.lon), {
        icon: transferIcon(),
        zIndexOffset: 700,
      })
        .bindTooltip(
          `Change: ${escapeHtml(journey.transfer.label)} at ${escapeHtml(journey.transfer.name)}`,
          {
            direction: 'top',
            offset: L.point(0, -14),
          },
        )
        .addTo(layer)
    }
  }
}

function renderOverlay() {
  if (!map) return
  if (overlayLayer) {
    overlayLayer.remove()
    overlayLayer = null
  }
  const overlay = props.overlayRoute
  if (!overlay) return

  const layer = L.layerGroup().addTo(map)
  overlayLayer = layer

  // Access / egress walking legs.
  for (const walk of overlay.walkSegments) {
    if (walk.length < 2) continue
    const pts = walk.map((p) => L.latLng(p.lat, p.lon))
    L.polyline(pts, {
      color: MAP_COLORS.walk,
      weight: 3,
      opacity: 0.8,
      dashArray: '5 6',
      interactive: false,
    }).addTo(layer)
  }

  // Direct cycling route.
  for (const bike of overlay.bikeSegments ?? []) {
    if (bike.length < 2) continue
    const pts = bike.map((p) => L.latLng(p.lat, p.lon))
    L.polyline(pts, {
      color: MAP_COLORS.casing,
      weight: 7,
      opacity: 0.9,
      lineJoin: 'round',
      interactive: false,
    }).addTo(layer)
    L.polyline(pts, {
      color: MAP_COLORS.bike,
      weight: 4,
      opacity: 0.95,
      lineJoin: 'round',
      interactive: false,
    }).addTo(layer)
  }

  for (const segment of overlay.rideSegments) {
    if (segment.points.length < 2) continue
    const points = segment.points.map((p) => L.latLng(p.lat, p.lon))
    L.polyline(points, {
      color: MAP_COLORS.casing,
      weight: 10,
      opacity: 0.95,
      lineJoin: 'round',
      interactive: false,
    }).addTo(layer)
    L.polyline(points, {
      color: overlay.color,
      weight: 6,
      opacity: 1,
      lineJoin: 'round',
      interactive: false,
    }).addTo(layer)
    if (segment.label) {
      const mid = points[Math.floor(points.length / 2)]
      if (!mid) continue
      L.marker(mid, {
        icon: routeBadgeIcon(segment.label),
        interactive: false,
        zIndexOffset: 500,
      }).addTo(layer)
    }
  }

  if (overlay.board) {
    L.circleMarker(L.latLng(overlay.board.lat, overlay.board.lon), {
      radius: 6,
      color: MAP_COLORS.casing,
      weight: 2,
      fillColor: MAP_COLORS.markerFill,
      fillOpacity: 1,
    })
      .bindTooltip(`Board · ${escapeHtml(overlay.board.name)}`, { direction: 'top' })
      .addTo(layer)
  }
  if (overlay.alight) {
    L.circleMarker(L.latLng(overlay.alight.lat, overlay.alight.lon), {
      radius: 6,
      color: MAP_COLORS.casing,
      weight: 2,
      fillColor: MAP_COLORS.markerFill,
      fillOpacity: 1,
    })
      .bindTooltip(`Alight · ${escapeHtml(overlay.alight.name)}`, { direction: 'top' })
      .addTo(layer)
  }
  if (overlay.transfer) {
    L.marker(L.latLng(overlay.transfer.lat, overlay.transfer.lon), {
      icon: transferIcon(),
      zIndexOffset: 800,
    })
      .bindTooltip(
        `Change: ${escapeHtml(overlay.transfer.label)} at ${escapeHtml(overlay.transfer.name)}`,
        {
          direction: 'top',
          offset: L.point(0, -14),
        },
      )
      .addTo(layer)
  }
}

interface MapPadding {
  left: number
  top: number
  right: number
  bottom: number
}

function mapPadding(): MapPadding {
  const wide = typeof window !== 'undefined' && window.innerWidth >= 640
  // Leave room for the right-hand drawer on desktop.
  return wide
    ? { left: 40, top: 50, right: 380, bottom: 60 }
    : { left: 40, top: 40, right: 40, bottom: 40 }
}

function fitOverview() {
  if (!map) return
  const points: L.LatLng[] = []
  for (const candidate of props.candidates) {
    points.push(L.latLng(candidate.lat, candidate.lon))
  }
  for (const place of props.places) points.push(L.latLng(place.lat, place.lon))
  if (points.length === 0) return
  const bounds = L.latLngBounds(points)
  const pad = mapPadding()
  // Cancel any in-flight camera animation so repeated changes cannot drift.
  map.stop()
  map.fitBounds(bounds, {
    paddingTopLeft: [pad.left, pad.top],
    paddingBottomRight: [pad.right, pad.bottom],
    maxZoom: 15,
    animate: true,
  })
}

function focusSelectedPlace() {
  if (!map) return
  const id = props.activePlaceId
  if (!id) {
    fitOverview()
    return
  }

  // Fit the routes (journeys) for this place, not just its point.
  const points: L.LatLng[] = []
  for (const journey of props.journeys) {
    if (journey.placeId !== id) continue
    for (const segment of journey.segments) {
      for (const point of segment.points) points.push(L.latLng(point.lat, point.lon))
    }
  }
  if (points.length === 0) {
    const place = props.places.find((p) => p.id === id)
    if (place) points.push(L.latLng(place.lat, place.lon))
    const active = props.candidates.find((c) => c.id === props.activeCandidateId)
    if (active) points.push(L.latLng(active.lat, active.lon))
  }
  if (points.length === 0) return

  const bounds = L.latLngBounds(points)
  const pad = mapPadding()

  // A plain animated fit uses Leaflet's single CSS-transform zoom, so the
  // vectors (routes, stops) stay glued to the map instead of re-projecting on
  // every frame like flyTo does. Stop first so a queued selection can't leave
  // the camera offset.
  map.stop()
  map.fitBounds(bounds, {
    paddingTopLeft: [pad.left, pad.top],
    paddingBottomRight: [pad.right, pad.bottom],
    maxZoom: 16,
    animate: true,
  })
}

function renderSelection(selection: AccessibilityAnalysis | null) {
  if (!map) return

  if (highlightedId) {
    const previous = markersById.get(highlightedId)
    if (previous) {
      previous.setRadius(BASE_RADIUS)
      previous.setStyle(baseStyle)
    }
    highlightedId = null
  }

  if (selectionLayer) {
    selectionLayer.remove()
    selectionLayer = null
  }

  if (!selection) return

  const center = L.latLng(selection.point.lat, selection.point.lon)
  const layer = L.layerGroup().addTo(map)
  selectionLayer = layer

  if (props.showRadius) {
    L.circle(center, {
      radius: 500,
      color: MAP_COLORS.selectionStroke,
      weight: 1.5,
      opacity: 0.8,
      dashArray: '6 6',
      fillColor: MAP_COLORS.selectionFill,
      fillOpacity: 0.05,
      interactive: false,
    }).addTo(layer)
  }

  L.circleMarker(center, {
    radius: 7,
    color: MAP_COLORS.casing,
    weight: 3,
    fillColor: MAP_COLORS.markerFill,
    fillOpacity: 1,
    interactive: false,
  }).addTo(layer)

  const nearest = selection.nearest
  if (nearest) {
    if (selection.route && selection.route.length > 1) {
      const walkPath = selection.route.map((p) => L.latLng(p.lat, p.lon))
      L.polyline(walkPath, {
        color: MAP_COLORS.casing,
        weight: 7,
        opacity: 0.9,
        lineJoin: 'round',
        interactive: false,
      }).addTo(layer)
      L.polyline(walkPath, {
        color: selection.rating.color,
        weight: 4,
        opacity: 0.95,
        lineJoin: 'round',
        interactive: false,
      }).addTo(layer)
    } else {
      L.polyline([center, L.latLng(nearest.stop.lat, nearest.stop.lon)], {
        color: selection.rating.color,
        weight: 2,
        opacity: 0.9,
        dashArray: '4 6',
        interactive: false,
      }).addTo(layer)
    }

    const marker = markersById.get(nearest.stop.id)
    if (marker) {
      marker.setStyle({
        color: MAP_COLORS.casing,
        weight: 3,
        fillColor: selection.rating.color,
        fillOpacity: 1,
      })
      marker.setRadius(8)
      marker.bringToFront()
      highlightedId = nearest.stop.id
    }
  }
}

onMounted(() => {
  if (!mapEl.value) return

  const instance = L.map(mapEl.value, { zoomControl: false, worldCopyJump: true })
  map = instance
  instance.setView(TARTU_CENTER, 13)

  L.control.zoom({ position: 'topright' }).addTo(instance)

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(instance)

  const stopLayer = L.layerGroup().addTo(instance)
  for (const stop of props.stops) {
    const marker = L.circleMarker(L.latLng(stop.lat, stop.lon), {
      ...baseStyle,
      radius: BASE_RADIUS,
      bubblingMouseEvents: false,
    })
    marker.bindTooltip(escapeHtml(stop.name), { direction: 'top', offset: L.point(0, -6) })
    marker.on('click', () => emit('select', { lat: stop.lat, lon: stop.lon }))
    marker.addTo(stopLayer)
    markersById.set(stop.id, marker)
  }

  instance.on('click', (event: L.LeafletMouseEvent) => {
    emit('select', { lat: event.latlng.lat, lon: event.latlng.lng })
  })

  requestAnimationFrame(() => instance.invalidateSize())

  instance.getContainer().style.cursor = props.addingCandidate ? 'crosshair' : ''

  renderMarkers()
  renderJourneys()
  renderOverlay()
  if (props.candidates.length) fitOverview()
  if (props.selected) renderSelection(props.selected)
})

watch(
  () => props.selected,
  (value) => renderSelection(value),
)

watch(
  () => props.showRadius,
  () => renderSelection(props.selected),
)

watch(
  [
    () => props.places,
    () => props.candidates,
    () => props.activeCandidateId,
    () => props.draftLocation,
    () => props.draftLabel,
  ],
  () => renderMarkers(),
  { deep: true },
)

watch(
  () => props.journeys,
  () => renderJourneys(),
  { deep: true },
)

watch(
  () => props.overlayRoute,
  () => {
    renderOverlay()
    applyFocus()
  },
  { deep: true },
)

watch(
  [() => props.focusPlaceId, () => props.focusJourneyId],
  () => applyFocus(),
)

watch(
  () => props.activeCandidateId,
  () => {
    if (props.activeCandidateId) fitOverview()
  },
)

watch(
  () => props.addingCandidate,
  (adding) => {
    if (map) map.getContainer().style.cursor = adding ? 'crosshair' : ''
  },
)

watch(
  () => props.activePlaceId,
  () => focusSelectedPlace(),
)

onBeforeUnmount(() => {
  map?.remove()
  map = null
  selectionLayer = null
  markersLayer = null
  journeyLayer = null
  focusLayer = null
  overlayLayer = null
  highlightedId = null
  markersById.clear()
  renderedJourneys = []
})
</script>

<template>
  <div ref="mapEl" class="h-full w-full" />
</template>
