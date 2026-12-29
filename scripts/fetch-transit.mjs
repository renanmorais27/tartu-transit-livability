/**
 * Build the Tartu city transit graph for server-side transit routing.
 *
 * Source: the same official unified Estonian GTFS feed used by fetch-stops.mjs.
 * Streams stop_times.txt (~212 MB) so memory stays bounded, keeps only Tartu
 * city routes (agency_id starts with "TARTU_"), and writes a compact
 * `server/data/transit.json`.
 *
 * Usage: npm run data:transit
 */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseStream } from 'csv-parse'
import { parse as parseSync } from 'csv-parse/sync'
import unzipper from 'unzipper'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const CACHE_ZIP = resolve(ROOT, '.cache', 'estonia_unified_gtfs.zip')
const OUT_FILE = resolve(ROOT, 'server', 'data', 'transit.json')

const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

/** "HH:MM:SS" (may exceed 24h) -> minutes since midnight. */
function toMinutes(value) {
  if (!value) return null
  const parts = String(value).split(':')
  if (parts.length < 2) return null
  const hours = Number(parts[0])
  const minutes = Number(parts[1])
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

async function readCsv(directory, name) {
  const entry = directory.files.find((f) => f.path === name)
  if (!entry) throw new Error(`${name} not found in feed`)
  const buffer = await entry.buffer()
  return parseSync(buffer, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    relax_quotes: true,
  })
}

async function main() {
  console.log('Reading GTFS feed...')
  const directory = await unzipper.Open.file(CACHE_ZIP)
  const [routes, trips, calendar, stops] = await Promise.all([
    readCsv(directory, 'routes.txt'),
    readCsv(directory, 'trips.txt'),
    readCsv(directory, 'calendar.txt'),
    readCsv(directory, 'stops.txt'),
  ])

  const cityRoutes = routes.filter((r) => (r.agency_id || '').startsWith('TARTU_'))
  if (cityRoutes.length === 0) throw new Error('No Tartu city routes found')
  const routeIndex = new Map(cityRoutes.map((r, i) => [r.route_id, i]))
  const cityTripIds = new Set(
    trips.filter((t) => routeIndex.has(t.route_id)).map((t) => t.trip_id),
  )
  const usedShapeIds = new Set(
    trips.filter((t) => cityTripIds.has(t.trip_id) && t.shape_id).map((t) => t.shape_id),
  )
  console.log(`  city routes=${cityRoutes.length}, city trips=${cityTripIds.size}, shapes=${usedShapeIds.size}`)

  console.log('Streaming stop_times.txt (this is the big one)...')
  const stEntry = directory.files.find((f) => f.path === 'stop_times.txt')
  if (!stEntry) throw new Error('stop_times.txt not found')

  const byTrip = new Map()
  const usedStopIds = new Set()
  const parser = stEntry
    .stream()
    .pipe(parseStream({ columns: true, skip_empty_lines: true, bom: true, relax_quotes: true }))

  let scanned = 0
  for await (const row of parser) {
    scanned++
    if (!cityTripIds.has(row.trip_id)) continue
    const dep = toMinutes(row.departure_time)
    const arr = toMinutes(row.arrival_time)
    if (dep == null || arr == null) continue
    let list = byTrip.get(row.trip_id)
    if (!list) {
      list = []
      byTrip.set(row.trip_id, list)
    }
    list.push({ seq: Number(row.stop_sequence), stopId: row.stop_id, dep, arr })
    usedStopIds.add(row.stop_id)
  }
  console.log(`  scanned ${scanned.toLocaleString()} rows, kept stops for ${byTrip.size} trips`)

  console.log('Streaming shapes.txt...')
  const shapesEntry = directory.files.find((f) => f.path === 'shapes.txt')
  if (!shapesEntry) throw new Error('shapes.txt not found')
  const rawShapes = new Map()
  const shapeParser = shapesEntry
    .stream()
    .pipe(parseStream({ columns: true, skip_empty_lines: true, bom: true, relax_quotes: true }))
  for await (const row of shapeParser) {
    const sid = row.shape_id
    if (!usedShapeIds.has(sid)) continue
    let list = rawShapes.get(sid)
    if (!list) {
      list = []
      rawShapes.set(sid, list)
    }
    list.push([
      Number(row.shape_pt_sequence),
      Math.round(Number(row.shape_pt_lat) * 1e5) / 1e5,
      Math.round(Number(row.shape_pt_lon) * 1e5) / 1e5,
    ])
  }

  const shapeIndex = new Map()
  const shapes = []
  for (const sid of usedShapeIds) {
    const list = rawShapes.get(sid)
    if (!list || list.length < 2) continue
    shapeIndex.set(sid, shapes.length)
    shapes.push(list.sort((a, b) => a[0] - b[0]).map((p) => [p[1], p[2]]))
  }
  console.log(`  kept ${shapes.length} shapes`)

  const stopById = new Map(stops.map((s) => [s.stop_id, s]))
  const stopList = [...usedStopIds].map((id) => {
    const s = stopById.get(id)
    return {
      id,
      name: s?.stop_name?.trim() ?? id,
      lat: Number(s?.stop_lat ?? 0),
      lon: Number(s?.stop_lon ?? 0),
    }
  })
  const stopIndex = new Map(stopList.map((s, i) => [s.id, i]))

  const calendarById = new Map(calendar.map((c) => [c.service_id, c]))
  const serviceIds = new Set(
    trips.filter((t) => cityTripIds.has(t.trip_id)).map((t) => t.service_id),
  )
  const services = {}
  for (const sid of serviceIds) {
    const c = calendarById.get(sid)
    services[sid] = c ? WEEK.map((d) => (c[d] === '1' ? 1 : 0)) : [0, 0, 0, 0, 0, 0, 0]
  }

  const tripList = []
  for (const t of trips) {
    if (!cityTripIds.has(t.trip_id)) continue
    const rows = byTrip.get(t.trip_id)
    if (!rows || rows.length < 2) continue
    rows.sort((a, b) => a.seq - b.seq)
    tripList.push({
      r: routeIndex.get(t.route_id),
      s: t.service_id,
      sh: shapeIndex.get(t.shape_id) ?? -1,
      t: rows.map((x) => [stopIndex.get(x.stopId), x.dep, x.arr]),
    })
  }

  const out = {
    generatedAt: new Date().toISOString(),
    routes: cityRoutes.map((r) => ({
      id: r.route_id,
      short: r.route_short_name || '',
      long: r.route_long_name || '',
      color: r.route_color || '',
    })),
    stops: stopList,
    services,
    shapes,
    trips: tripList,
  }

  writeFileSync(OUT_FILE, JSON.stringify(out) + '\n')
  const mb = (Buffer.byteLength(JSON.stringify(out)) / 1_048_576).toFixed(2)
  console.log(`Wrote ${tripList.length} trips, ${stopList.length} stops -> ${OUT_FILE} (${mb} MB)`)
}

main().catch((err) => {
  console.error('Error:', err.message)
  process.exit(1)
})
