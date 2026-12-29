import { stops } from '../../shared/stops'
import { analyze } from '../utils/proximity'
import { parseBody, quickBodySchema } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, quickBodySchema)
  return await analyze(body.point, stops, body.mode)
})
