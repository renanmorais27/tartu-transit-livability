import { searchAddress } from '../utils/geocoding'
import { geocodeQuerySchema, parseQuery } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const { q } = parseQuery(event, geocodeQuerySchema)
  if (!q || q.length < 3) return []
  return await searchAddress(q)
})
