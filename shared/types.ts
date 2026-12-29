export interface LatLon {
  lat: number
  lon: number
}

/** A saved candidate apartment location. */
export interface Candidate extends LatLon {
  id: string
  name: string
  /** Human-readable address from the geocoder, when added that way. */
  address?: string
}

export interface Stop {
  id: string
  name: string
  lat: number
  lon: number
}

export type RatingLabel = 'Excellent' | 'Good' | 'Moderate' | 'Poor'

export interface Rating {
  label: RatingLabel
  /** Hex colour used by the map highlight and the results badge. */
  color: string
  /** Short human explanation shown under the badge. */
  hint: string
}

export interface StopDistance {
  stop: Stop
  distance: number
}

/** Which distance model produced a result. */
export type DistanceMode = 'walking' | 'straight'

export interface AccessibilityAnalysis {
  point: LatLon
  nearest: StopDistance | null
  counts: {
    within250: number
    within500: number
    within1000: number
  }
  rating: Rating
  /** The distance model that actually produced these numbers. */
  distanceKind: DistanceMode
  /** Walk-route polyline from the clicked point to the nearest stop, when known. */
  route: LatLon[] | null
  /** True when walking routing was requested but unavailable (fell back to straight-line). */
  fellBack: boolean
}

// ---------------------------------------------------------------------------
// Livability model
// ---------------------------------------------------------------------------

export type AppTab = 'quick' | 'score'

export type PlaceIcon = 'home' | 'work' | 'gym' | 'school' | 'shop' | 'sport' | 'culture' | 'other'

/** How a schedule time is interpreted. */
export type TimeMode = 'arriveBy' | 'departAt'

export interface EventSpec {
  /** "HH:MM" */
  time: string
  mode: TimeMode
}

/** A saved destination with a weekly schedule. Days: 0=Mon … 6=Sun. */
export interface Place {
  id: string
  name: string
  icon: PlaceIcon
  lat: number
  lon: number
  days: number[]
  /** There: candidate → place. */
  out: EventSpec | null
  /** Back: place → candidate. */
  back: EventSpec | null
}

/** Editable working copy while adding/editing a place (location may be unset). */
export interface PlaceDraft {
  id: string | null
  name: string
  icon: PlaceIcon
  lat: number | null
  lon: number | null
  days: number[]
  out: EventSpec | null
  back: EventSpec | null
}

export type LegDirection = 'outbound' | 'inbound'
export type TravelMode = 'bus' | 'walk' | 'bike'
export type LegMode = TravelMode

/** One ride of a bus (a direct trip has one; a transfer itinerary has two). */
export interface RideSegment {
  points: LatLon[]
  route: string
}

/** One bus ride inside an itinerary, with its stops and duration. */
export interface RideStep {
  routeShort: string
  fromStop: string
  toStop: string
  rideMin: number
}

export interface LegResult {
  direction: LegDirection
  /** 0=Mon … 6=Sun */
  day: number
  mode: LegMode
  /** Whether the target time was an arrival deadline or a departure time. */
  timeMode: TimeMode
  /** Door-to-door minutes (bus legs include wait). */
  totalMin: number
  rideMin: number
  waitMin: number
  accessMin: number
  egressMin: number
  routeShort: string
  boardStop: string
  alightStop: string
  /** Transfer stop name for one-transfer trips, else null. */
  transferStop: string | null
  /** Per-bus ride geometry (1 segment for direct, 2 for one transfer). */
  rideSegments: RideSegment[] | null
  /** Ordered bus rides with stops and durations. */
  rides: RideStep[]
  transferCoords: LatLon | null
  /** Boarding/alighting stop coordinates and the sliced ride geometry. */
  boardCoords: LatLon | null
  alightCoords: LatLon | null
  ridePath: LatLon[] | null
  /** Actual time you leave the origin. */
  departMin: number | null
  /** Actual time you reach the destination. */
  arriveMin: number | null
  /** The schedule time that was targeted ("HH:MM" → minutes). */
  targetMin: number
  /** How many direct trips could make this trip on time. */
  options: number
  headwayMin: number | null
}

/** Best option in one direction (there or back). `min`/`mode` are null if no enabled mode has a route. */
export interface DirectionResult {
  min: number | null
  leg: LegResult | null
  mode: LegMode | null
  /** Average headway of the chosen bus leg (minutes), or null for walk/bike/unavailable. */
  headwayMin: number | null
}

/** One route option in the alternatives list. */
export interface RouteAlternative {
  kind: 'direct' | 'transfer'
  /** Route number(s), e.g. "6" or "9 → 10". */
  routeShort: string
  departMin: number
  arriveMin: number
  totalMin: number
  headwayMin: number | null
  /** Number of feasible departures for this route in the window. */
  options: number
  /** Last departure of this route/direction that day (minutes), or null. */
  lastDepartMin: number | null
  boardStop: string
  alightStop: string
  boardCoords: LatLon | null
  alightCoords: LatLon | null
  /** Walk minutes to the boarding stop / from the alighting stop. */
  accessMin: number
  egressMin: number
  transferStop: string | null
  transferCoords: LatLon | null
  /** Waiting time at the transfer stop (minutes), for transfer options. */
  transferWaitMin: number | null
  ridePath: LatLon[] | null
  /** Ordered bus rides with stops and durations. */
  rides: RideStep[]
}

/** A route drawn on the map while hovering an option in the bottom drawer. */
export interface RouteOverlay {
  color: string
  rideSegments: { points: LatLon[]; label: string }[]
  /** Access / egress walking legs (candidate ↔ stops). */
  walkSegments: LatLon[][]
  /** Direct cycling route for the Bike tab. */
  bikeSegments?: LatLon[][]
  board: { lat: number; lon: number; name: string } | null
  alight: { lat: number; lon: number; name: string } | null
  transfer: { lat: number; lon: number; name: string; label: string } | null
}

export interface PlaceAlternatives {
  out: RouteAlternative[]
  back: RouteAlternative[]
}

export interface DirectionalMinutes {
  /** Candidate → place (outbound / there). */
  out: number
  /** Place → candidate (inbound / back). */
  back: number
}

export interface PlaceResult {
  placeId: string
  name: string
  icon: PlaceIcon
  /** Direct walking time: out = candidate → place, back = place → candidate. */
  walkMin: DirectionalMinutes
  /** Direct own-bike cycling time: out = candidate → place, back = place → candidate. */
  bikeMin: DirectionalMinutes
  legs: LegResult[]
  /** Best "there" option, or null if the place has no outbound event. */
  out: DirectionResult | null
  /** Best "back" option, or null if the place has no inbound event. */
  back: DirectionResult | null
  /** out.min + back.min (or whichever exists); null if a scheduled direction has no route. */
  roundTripMin: number | null
  /** Average door-to-door bus time across this place's legs, or null if none. */
  busAvgMin: number | null
  /** Fewest direct-trip options across this place's bus legs. */
  options: number
  hasBus: boolean
}

export interface Verdict {
  label: string
  color: string
  hint: string
}

export interface LivabilityScore {
  places: PlaceResult[]
  weeklyTotalMin: number
  averageMin: number
  legCount: number
  verdict: Verdict
}

/** Which leg the user picked to draw on the map. */
export interface LegSelection {
  placeId: string
  legIndex: number
}

export interface JourneySegment {
  kind: 'walk' | 'ride' | 'bike'
  points: LatLon[]
  /** Bus route label shown on the ride (e.g. "9"). */
  label?: string
}

export interface Journey {
  color: string
  segments: JourneySegment[]
  board: { lat: number; lon: number; name: string } | null
  alight: { lat: number; lon: number; name: string } | null
  /** Where you change buses (one-transfer trips). */
  transfer: { lat: number; lon: number; name: string; label: string } | null
}

/** A journey tagged with the place it belongs to (for the overview map). */
export type JourneyDirection = 'there' | 'back'

export interface MapJourney extends Journey {
  placeId: string
  id: string
  direction: JourneyDirection
}

/** One row of the candidate × place comparison. `cells` is keyed by place id. */
export interface MatrixRow {
  candidate: Candidate
  cells: Record<string, PlaceResult>
  weeklyTotalMin: number
}

/** A geocoding result from Photon. */
export interface GeocodeResult {
  name: string
  label: string
  lat: number
  lon: number
}

/** A walking route between two points (OSRM geometry + length). */
export interface WalkRouteInfo {
  geometry: LatLon[] | null
  distanceM: number
}
