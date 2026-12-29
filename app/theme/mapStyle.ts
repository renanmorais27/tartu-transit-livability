import { PLACE_MARKER_COLOR } from './placeIcons'

/**
 * Colours for Leaflet vector layers.
 *
 * Leaflet styles live outside Tailwind, so these are explicit values aligned
 * with the semantic palette configured in `vite.config.ts`:
 * primary = blue, neutral = slate. Keep every map colour here instead of
 * scattering hex literals through the map component.
 */
export const MAP_COLORS = {
  /** Stop dot ring (primary). */
  stopStroke: '#1d4ed8',
  /** Stop dot fill (primary, lighter). */
  stopFill: '#60a5fa',
  /** Dashed walking legs (neutral, dark). */
  walk: '#0f172a',
  /** Direct cycling route (solid, teal). */
  bike: '#0d9488',
  /** White casing behind rides and selection lines. */
  casing: '#ffffff',
  /** Board / alight dots and transfer labels (neutral, dark). */
  markerFill: '#0f172a',
  /** Selection radius stroke (primary). */
  selectionStroke: '#2563eb',
  /** Selection radius fill (primary). */
  selectionFill: '#3b82f6',
} as const

/** Lucide `arrow-left-right` path, used for the transfer marker on the map. */
export const ARROW_LEFT_RIGHT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>'

/** Pin fill / border / glyph colour for each marker variant. */
export const PIN_COLORS = {
  place: { color: PLACE_MARKER_COLOR, accent: '#0f172a', content: '#ffffff' },
  candidate: { color: '#2563eb', accent: '#1d4ed8', content: '#ffffff' },
  'candidate-muted': { color: '#ffffff', accent: '#2563eb', content: '#2563eb' },
  draft: { color: '#d97706', accent: '#b45309', content: '#ffffff' },
} as const

