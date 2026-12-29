import { bikeRouteGeometry } from '../utils/cycling'
import { distanceMeters, polylineDistanceMeters, walkRouteGeometry } from '../utils/walking'
import { parseBody, walkGeometryBodySchema } from '../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, walkGeometryBodySchema)
  const getGeometry = body.mode === 'bike' ? bikeRouteGeometry : walkRouteGeometry
  const geometry = await getGeometry(body.from, body.to).catch(() => null)
  return {
    geometry,
    distanceM:
      geometry && geometry.length > 1
        ? polylineDistanceMeters(geometry)
        : distanceMeters(body.from, body.to),
  }
})
