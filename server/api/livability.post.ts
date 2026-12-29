import { resolveTravelModes } from '../../shared/modes'
import { computeLivability } from '../utils/livability'
import { livabilityBodySchema, parseBody } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, livabilityBodySchema)
  return await computeLivability(body.candidate, body.places, resolveTravelModes(body.modes))
})
