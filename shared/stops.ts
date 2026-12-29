import stopsData from './stops.json'
import type { Stop } from './types'

/** Static GTFS stop list, shared by the map and the server-side analysis. */
export const stops = stopsData as Stop[]
