import { resolveTravelModes } from '../../shared/modes'
import { computeCandidateMatrix } from '../utils/matrix'
import { matrixBodySchema, parseBody } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, matrixBodySchema)
  return await computeCandidateMatrix(body.candidates, body.places, resolveTravelModes(body.modes))
})
