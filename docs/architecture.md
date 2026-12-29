# Architecture

Tartu Transit Livability is a **full-stack Nuxt app**: a SPA client (`ssr: false`) plus
**Nitro server routes** that own all routing and geocoding. One self-hosted service, **OSRM**,
provides the street graph for walking and cycling (two profile-specific graphs); **Photon**
provides address search and reverse geocoding.

- **Build time**: GTFS → `server/data/transit.json` + `shared/stops.json`; OpenStreetMap → OSRM foot and bicycle graphs.
- **Runtime**: the client calls `/api/*`; Nitro validates requests with Zod, runs the algorithms and calls OSRM/Photon with timeouts.
- The browser never computes a route.
- `compose.yaml` provides a production-like local deployment: the built Nitro app plus both OSRM routers, with graph preparation handled by `scripts/osrm-prepare.sh`.

## High-level

```mermaid
flowchart LR
  subgraph ext["External — open data & services"]
    gtfs["GTFS feed (Estonia)"]
    osm["OpenStreetMap (Estonia)"]
    photon["Photon geocoder"]
    tiles["OSM map tiles"]
  end

  subgraph build["Build time"]
    scripts["scripts/ (Node)"]
    osrm["OSRM routers (self-hosted, foot + bicycle)"]
  end

  subgraph nuxt["Nuxt 4 app"]
    shared["shared/<br/>types · time · color · modes · stops"]

    subgraph server["Nitro server (server/)"]
      api["server/api/*<br/>livability · alternatives · walk<br/>quick · matrix · geocode · reverse"]
      utils["server/utils/<br/>transit · walking · cycling · osrm · http<br/>proximity · livability · matrix · geocoding<br/>validation · config"]
      data["data/transit.json"]
    end

    client["SPA (app/)<br/>Pinia stores + components"]
  end

  gtfs --> scripts --> data
  osm --> osrm
  utils -->|"walking / cycling (HTTP)"| osrm
  utils -->|"geocoding (HTTP)"| photon
  client -->|"/api/*"| api
  api --> utils
  utils --> data
  client --> shared
  utils --> shared
  client -->|"map tiles"| tiles
  client -->|"localStorage"| ls[("localStorage")]
```

## Layers

| Layer | Folder | Responsibility |
| --- | --- | --- |
| Build | `scripts/` | GTFS fetchers, local OSRM setup/run scripts and container graph preparation |
| Shared | `shared/` | Types, time helpers, time-colour scale, travel-mode helpers, static stop list — imported by client and server |
| Server | `server/` | Nitro endpoints (`api/`) + routing/geocoding algorithms, clients, Zod validation and config (`utils/`); calls OSRM and Photon |
| Client | `app/` | SPA: Pinia stores, components, theme tokens, `localStorage` persistence |

The routing/geocoding modules in `server/utils/` have **no Vue or Leaflet imports** and are
unit-testable on their own; `validation.ts` uses Nitro request helpers. The client never
imports the routing algorithms; it only calls the typed API client (`app/api.ts`).

## API surface

| Endpoint | Purpose |
| --- | --- |
| `POST /api/livability` | `computeLivability(candidate, places, modes)` → score, legs, weekly total |
| `POST /api/alternatives` | route alternatives for a place / day / direction |
| `POST /api/walk-geometry` | OSRM walking or cycling geometry + distance (`mode: 'walk' \| 'bike'`) |
| `POST /api/quick` | quick-check proximity analysis |
| `POST /api/matrix` | candidate × place matrix (batched, with `modes`) |
| `GET /api/geocode` | Photon address search (Estonia-scoped) |
| `GET /api/reverse` | Photon reverse geocoding for a map point |

## Resources and how they work together

| Resource | Type | Used by | When |
| --- | --- | --- | --- |
| GTFS (Estonia) | open data | `scripts/` → `server/data/transit.json`, `shared/stops.json` | build |
| OpenStreetMap (Estonia) | open data | OSRM preprocessing + Leaflet map tiles | build / runtime |
| OSRM | self-hosted routing service | `server/utils/walking.ts` (foot) and `server/utils/cycling.ts` (bicycle) | runtime |
| Photon (komoot) | external geocoder | `server/utils/geocoding.ts` (via Nitro `/api/geocode` and `/api/reverse`) | runtime |
| `localStorage` | browser storage | `app/storage.ts` (places, candidates, active candidate, enabled modes) | runtime |

## Typical request flow

```mermaid
sequenceDiagram
  actor User
  participant UI as "app/components"
  participant Stores as "app/stores (Pinia)"
  participant API as "Nitro /api/*"
  participant Livability as "server/utils/livability"
  participant Transit as "server/utils/transit"
  participant Walking as "server/utils/walking"
  participant Cycling as "server/utils/cycling"
  participant Geocoding as "server/utils/geocoding"
  participant OSRM as "OSRM"
  participant Photon as "Photon"

  User->>UI: pick a candidate + places
  UI->>Stores: actions (select / add / edit)
  Stores->>API: /api/geocode / /api/reverse (address only)
  API->>Geocoding: search / reverse
  Geocoding->>Photon: HTTP
  Stores->>API: /api/livability (on candidate/place change)
  API->>Livability: computeLivability
  Livability->>Walking: access + egress walk times, direct walk
  Walking->>OSRM: /table, /route (foot)
  Livability->>Cycling: direct bike time
  Cycling->>OSRM: /route (bicycle)
  Livability->>Transit: planDirectLeg / planAlternatives
  Transit-->>Livability: legs (headway, shape, transfer)
  Livability-->>API: score + journeys (fastest of walk / bike / bus)
  API-->>Stores: JSON
  UI->>API: /api/matrix (on compare expand)
  API-->>UI: matrix rows
  Stores-->>UI: reactive state → rail, map, matrix
```

## Routing and scoring

Each scheduled leg is compared across the enabled modes:

- **Transit** — walk to the boarding stop, wait, ride, optionally change once (minimum
  3 minutes) and walk to the destination. Access/egress stops are the nearest stops within
  800 m, using OSRM walking times.
- **Walking** — direct candidate ↔ place route via OSRM's `foot` profile.
- **Own-bike cycling** — direct candidate ↔ place route via OSRM's `bicycle` profile.

Direct walking and cycling are calculated directionally because one-way streets, turn
restrictions and pushing sections can change the route, distance and duration. The fastest
enabled option is selected for each scheduled leg; ties prefer walking, and transit wins only
when strictly faster than both direct options. If only Bus is enabled and no transit route
exists, the direction is shown as unavailable.

Routes use real geometry: walking legs are dashed, cycling routes are solid teal, and bus
rides are sliced from the GTFS trip shape between boarding and alighting stops. A transfer
shows both ride badges and a change marker.

The places rail sorts destinations by round trip and shows a weekly total — the sum of the
fastest door-to-door minutes for every scheduled leg. The comparison matrix shows candidates
as rows, places as columns and each best round-trip time as a heatmap cell. The **Weekly**
column gives each candidate's total. The fastest cell in each column and the fastest weekly
total are highlighted; tooltips report outward and return times and modes. Results are
computed on demand and cached until places, candidates or enabled modes change.

## Where to find things

| Question | Answer |
| --- | --- |
| Where does transit routing happen? | `server/utils/transit.ts` |
| Where are walking times fetched? | `server/utils/walking.ts` (OSRM foot) |
| Where are cycling times fetched? | `server/utils/cycling.ts` (OSRM bicycle) |
| Where does the address search live? | `server/utils/geocoding.ts` + `server/api/geocode.get.ts` |
| Where is the livability score computed? | `server/utils/livability.ts` |
| Where is the candidate × place matrix built? | `server/utils/matrix.ts` |
| Where are requests validated? | `server/utils/validation.ts` (Zod) |
| Where are upstream URLs configured? | `server/utils/config.ts` |
| Where is the state? | `app/stores/*` (Pinia) |
| Where is persistence? | `app/storage.ts` |
| Where is the map/panels? | `app/components/*` |
