# Tartu Transit Livability

**Can you live here without a car?**

Choosing between flats is usually a comparison of rent, size and location. Transport is
harder to judge: a nearby bus stop does not necessarily connect to the places you visit each
week, at the times you need, in both directions.

This application compares candidate apartments against a real weekly routine and calculates
door-to-door journeys by public transport, walking and own-bike cycling. Results appear on a
map and in an interactive comparison matrix.

## Quick start (Docker)

Requires **Docker** with the Compose plugin. One command builds and starts the
production-like stack:

```bash
docker compose up --build -d --wait
```

Open <http://localhost:3000>. Stop with `docker compose down`; view logs with
`docker compose logs -f`. For foreground logs, use `docker compose up --build`.

The first run downloads and preprocesses the Estonia OSRM graphs: several minutes and
roughly 1.3 GB in the git-ignored `.cache/` directory. Later runs reuse the cached graphs.
The stack serves the built Nuxt/Nitro app and keeps both OSRM routers on an internal network;
only port `3000` is published. It does not include TLS or an internet-facing reverse proxy.

## Features

- **Candidate apartments** — add by address search or map click, rename, delete and switch
  the active candidate; saved in `localStorage`.
- **Places and weekly schedules** — each place has selected weekdays and separate outward
  and return events, using **arrive by** or **depart at** times.
- **Bus, Walk and Bike comparison** — door-to-door public transport (walking, waiting,
  riding, one optional transfer), direct walking and own-bike cycling via OSRM. Each mode can
  be enabled or disabled globally.
- **Map and options** — Leaflet map with pins, winning routes, hover previews, walking legs,
  cycling routes and GTFS bus shapes; per-place times, distances and day selection.
- **Comparison matrix and quick check** — sortable candidates × places heatmap with weekly
  totals, mode icons and tooltips, plus a separate nearest-stop proximity explorer.
- **Address search** — Photon geocoding through the server, or click the map and reverse
  geocode the point.

## Tech stack

Nuxt 4 (Vue 3 + TypeScript, SPA mode), Nitro server routes, Pinia, Leaflet with
OpenStreetMap tiles, Nuxt UI v4 on Tailwind CSS v4, Zod, self-hosted OSRM (foot and bicycle
graphs), Estonian GTFS, Photon geocoding and browser `localStorage`.

## Local development

Requires **Node.js** (`^22.22.3 || ^24.15.0 || >=26.0.0`) and **Docker**.

```bash
npm install

npm run osrm:setup       # one-time walking graph
npm run osrm:bike-setup  # one-time bicycle graph

npm run osrm:run         # terminal 1: walking router
npm run osrm:bike-run    # terminal 2: bicycle router
npm run dev              # terminal 3: http://localhost:3000
```

The generated transit data is committed; use `npm run data:all` only to refresh it.

## Data

Transit data comes from the official unified Estonian GTFS feed:
<https://eu-gtfs.remix.com/estonia_unified_gtfs.zip>.

```bash
npm run data:all     # regenerate both (downloads/caches the ~120 MB feed)
npm run data:stops   # shared/stops.json
npm run data:transit # server/data/transit.json
```

`shared/stops.json` is the Tartu stop list used by the map and quick check;
`server/data/transit.json` is the compact transit graph used by the server-side router. The
feed is cached in `.cache/` (git-ignored).

## Configuration

Optional environment variables (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_PORT` | `3000` | Host port published by Docker Compose |
| `OSRM_PBF_URL` | Geofabrik Estonia extract | OSM extract used by Compose graph preparation |
| `OSRM_URL` | `http://127.0.0.1:5000` | Local-development walking router base URL |
| `OSRM_BIKE_URL` | `http://127.0.0.1:5001` | Local-development bicycle router base URL |
| `PHOTON_URL` | `https://photon.komoot.io` | Photon geocoder base URL |

Docker Compose configures the OSRM router URLs internally and does not use the
local-development `OSRM_URL` / `OSRM_BIKE_URL` values. The local OSRM scripts also accept
`OSRM_DATA_DIR`, `OSRM_BIKE_DATA_DIR`, `OSRM_IMAGE`, `OSRM_PBF_PATH`, `OSRM_BIKE_PORT` and
`OSRM_PORT`.

## How it works

- **Schedules** — each place stores weekdays and outward/return events. "Depart at" means
  leave-at-or-after; "arrive by" selects the latest departure that still arrives on time.
- **Routing** — each scheduled leg compares the enabled modes: public transport (one
  optional transfer of at least 3 minutes), direct walking and direct cycling. The fastest
  option wins; ties prefer walking, and transit wins only when strictly faster. If an OSRM
  router is unavailable, the app falls back to straight-line estimates and retries later.
- **Results** — the winning option feeds the places rail, weekly total, comparison matrix and
  map. Routes use real geometry, including GTFS bus shapes.

See [`docs/architecture.md`](docs/architecture.md) for the architecture, API surface,
request flow and detailed routing rules.

## Sample data

`public/sample-state.json` contains five sample candidates and five places. With the app
running at <http://localhost:3000>, load it from the browser DevTools console:

```js
const s = await (await fetch('/sample-state.json')).json()
localStorage.setItem('ttl.candidates.v1', JSON.stringify(s.candidates))
localStorage.setItem('ttl.places.v2', JSON.stringify(s.places))
location.reload()
```

Clear the saved sample data with:

```js
localStorage.removeItem('ttl.candidates.v1')
localStorage.removeItem('ttl.places.v2')
location.reload()
```

Both snippets affect only the current browser profile.

## Project layout

- `app/` — Nuxt SPA: Pinia stores, Vue components, Leaflet map, theme and `localStorage`.
- `server/` — Nitro API routes and routing/geocoding/validation utilities.
- `shared/` — types, time/colour/mode helpers and the static stop list.
- `scripts/` — GTFS fetchers and local/container OSRM graph scripts.
- `compose.yaml`, `Dockerfile`, `docker/` — production-like Docker stack.
- `docs/architecture.md` — architecture, request flow and routing details.
- `public/` — sample state and favicon.

## Limitations

- Routing runs in the Nitro server alongside the self-hosted OSRM routers.
- Transfers are limited to one; GTFS holiday calendar exceptions are ignored.
- Walking and cycling times are OSRM estimates, not live traffic.
- Cycling is direct with your own bike; there is no bike-share or e-bike option.
- Address search depends on Photon; reverse geocoding is best-effort with a fallback name.
- The full comparison matrix and options drawer are desktop-only.

## Future extensions

Multi-transfer itineraries and GTFS-RT real-time departures, cycling preferences and
bike-share/GBFS integration, automated tests and CI, and support for more cities and GTFS
feeds.

## License

The application code is released under the [MIT License](LICENSE).

## Attribution

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).
Transit data: official unified Estonian GTFS feed (Ministry of Regional Affairs and
Agriculture), open data. Routing: [OSRM](http://project-osrm.org/) on OpenStreetMap data.
Geocoding: [Photon](https://photon.komoot.io/). Map tiles: OpenStreetMap tile servers.
Markers: [Leaflet.ExtraMarkers](https://github.com/coryasilva/Leaflet.ExtraMarkers).
