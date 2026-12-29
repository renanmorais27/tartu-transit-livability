/**
 * Fetch Tartu bus stops from the official Estonian GTFS feed.
 *
 * Source: https://eu-gtfs.remix.com/estonia_unified_gtfs.zip
 * (published by the Ministry of Regional Affairs and Agriculture; open data)
 *
 * This is a build-time script. It downloads the unified feed, extracts
 * `stops.txt`, keeps only Tartu city stops, and writes a small static
 * `shared/stops.json` used by both the frontend and server. The app never
 * talks to the network for stop data.
 *
 * Usage: npm run data:stops
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'
import { parse } from 'csv-parse/sync'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const FEED_URL = 'https://eu-gtfs.remix.com/estonia_unified_gtfs.zip'
const CACHE_ZIP = resolve(ROOT, '.cache', 'estonia_unified_gtfs.zip')
const OUT_FILE = resolve(ROOT, 'shared', 'stops.json')

// Which GTFS `authority` value represents Tartu city bus stops.
const TARTU_AUTHORITY = 'Tartu linn'

async function fetchZip() {
  if (existsSync(CACHE_ZIP)) {
    console.log(`Using cached feed: ${CACHE_ZIP}`)
    return readFileSync(CACHE_ZIP)
  }
  console.log(`Downloading ${FEED_URL} ...`)
  const res = await fetch(FEED_URL)
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  mkdirSync(dirname(CACHE_ZIP), { recursive: true })
  writeFileSync(CACHE_ZIP, buf)
  console.log(`  saved ${(buf.length / 1_048_576).toFixed(1)} MB to ${CACHE_ZIP}`)
  return buf
}

async function main() {
  const zipBuffer = await fetchZip()
  const zip = new AdmZip(zipBuffer)
  const entry = zip.getEntry('stops.txt')
  if (!entry) throw new Error('stops.txt not found in feed')
  const text = zip.readAsText(entry)

  const rows = parse(text, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    relax_quotes: true,
  })

  const stops = rows
    .filter((r) => r.authority === TARTU_AUTHORITY)
    // location_type 0 (or blank) = an actual boarding stop, not a station/entrance.
    .filter((r) => !r.location_type || r.location_type === '0')
    .filter((r) => r.stop_name && r.stop_lat && r.stop_lon)
    .map((r) => ({
      id: r.stop_id,
      name: String(r.stop_name).trim(),
      lat: Number(r.stop_lat),
      lon: Number(r.stop_lon),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'et'))

  if (stops.length === 0) throw new Error('No Tartu stops matched - feed layout changed?')

  const bad = stops.filter((s) => !Number.isFinite(s.lat) || !Number.isFinite(s.lon))
  if (bad.length) throw new Error(`Invalid coordinates in ${bad.length} stops`)

  mkdirSync(dirname(OUT_FILE), { recursive: true })
  writeFileSync(OUT_FILE, JSON.stringify(stops, null, 0) + '\n')

  const lats = stops.map((s) => s.lat)
  const lons = stops.map((s) => s.lon)
  console.log(`Wrote ${stops.length} Tartu stops -> ${OUT_FILE}`)
  console.log(
    `  bbox lat ${Math.min(...lats).toFixed(4)}..${Math.max(...lats).toFixed(4)}, ` +
      `lon ${Math.min(...lons).toFixed(4)}..${Math.max(...lons).toFixed(4)}`,
  )
}

main().catch((err) => {
  console.error('Error:', err.message)
  process.exit(1)
})
