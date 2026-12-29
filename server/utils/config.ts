import { z } from 'zod'

const envSchema = z.object({
  OSRM_URL: z.string().trim().url().default('http://127.0.0.1:5000'),
  OSRM_BIKE_URL: z.string().trim().url().default('http://127.0.0.1:5001'),
  PHOTON_URL: z.string().trim().url().default('https://photon.komoot.io'),
})

const env = envSchema.parse({
  OSRM_URL: process.env.OSRM_URL || undefined,
  OSRM_BIKE_URL: process.env.OSRM_BIKE_URL || undefined,
  PHOTON_URL: process.env.PHOTON_URL || undefined,
})

const trimTrailingSlash = (url: string) => url.replace(/\/+$/, '')

export const OSRM_BASE = trimTrailingSlash(env.OSRM_URL)
export const OSRM_BIKE_BASE = trimTrailingSlash(env.OSRM_BIKE_URL)
export const PHOTON_HOST = trimTrailingSlash(env.PHOTON_URL)
