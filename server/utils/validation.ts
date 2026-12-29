import { z } from 'zod'

const MAX_LIST_ITEMS = 50
const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a valid HH:MM time')
const coordinates = {
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
}
const modesSchema = z.array(z.enum(['bus', 'walk', 'bike'])).optional()

const eventSchema = z
  .object({
    time: timeString,
    mode: z.enum(['arriveBy', 'departAt']),
  })
  .nullish()
  .transform((value) => value ?? null)

const placeSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  icon: z.enum(['home', 'work', 'gym', 'school', 'shop', 'sport', 'culture', 'other']),
  ...coordinates,
  days: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .transform((days) => [...new Set(days)]),
  out: eventSchema,
  back: eventSchema,
})

const candidateSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  ...coordinates,
  address: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .nullish()
    .transform((value) => value ?? undefined),
})

const latLonSchema = z.object(coordinates)
const daySchema = z.number().int().min(0).max(6)

const numberQuery = z
  .string()
  .trim()
  .min(1, 'Expected a number')
  .transform((value) => Number(value))
  .pipe(z.number().finite())

export const alternativesBodySchema = z.object({
  candidate: latLonSchema,
  place: placeSchema,
  day: daySchema,
})

export const livabilityBodySchema = z.object({
  candidate: latLonSchema,
  places: z.array(placeSchema).max(MAX_LIST_ITEMS),
  modes: modesSchema,
})

export const matrixBodySchema = z.object({
  candidates: z.array(candidateSchema).max(MAX_LIST_ITEMS),
  places: z.array(placeSchema).max(MAX_LIST_ITEMS),
  modes: modesSchema,
})

export const quickBodySchema = z.object({
  point: latLonSchema,
  mode: z.enum(['walking', 'straight']),
})

export const walkGeometryBodySchema = z.object({
  from: latLonSchema,
  to: latLonSchema,
  mode: z.enum(['walk', 'bike']).optional(),
})

export const geocodeQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
})

export const reverseQuerySchema = z.object({
  lat: numberQuery.pipe(z.number().min(-90).max(90)),
  lon: numberQuery.pipe(z.number().min(-180).max(180)),
})

type ServerEvent = Parameters<typeof readBody>[0]

function parseWith<S extends z.ZodType>(
  schema: S,
  value: unknown,
  source: 'body' | 'query',
): z.infer<S> {
  const result = schema.safeParse(value)
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.length ? issue.path.join('.') : source}: ${issue.message}`)
      .join('; ')
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message })
  }
  return result.data
}

export async function parseBody<S extends z.ZodType>(
  event: ServerEvent,
  schema: S,
): Promise<z.infer<S>> {
  return parseWith(schema, await readBody(event), 'body')
}

export function parseQuery<S extends z.ZodType>(event: ServerEvent, schema: S): z.infer<S> {
  return parseWith(schema, getQuery(event), 'query')
}
