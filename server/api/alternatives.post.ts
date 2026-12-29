import { placeAlternatives } from '../utils/livability'
import { alternativesBodySchema, parseBody } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, alternativesBodySchema)
  return await placeAlternatives(body.candidate, body.place, body.day)
})
