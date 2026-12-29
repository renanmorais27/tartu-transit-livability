import { reverseAddress } from '../utils/geocoding'
import { parseQuery, reverseQuerySchema } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const { lat, lon } = parseQuery(event, reverseQuerySchema)
  return await reverseAddress(lat, lon)
})
