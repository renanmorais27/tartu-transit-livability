import type { Candidate, MatrixRow, Place, PlaceResult, TravelMode } from '../../shared/types'
import { ALL_TRAVEL_MODES } from '../../shared/modes'
import { computeLivability } from './livability'

/**
 * Compute the candidate × place matrix. Each candidate is evaluated with the
 * same places, sequentially so we don't fire many OSRM requests at once.
 */
export async function computeCandidateMatrix(
  candidates: Candidate[],
  places: Place[],
  modes: TravelMode[] = ALL_TRAVEL_MODES,
): Promise<MatrixRow[]> {
  const rows: MatrixRow[] = []
  for (const candidate of candidates) {
    const score = await computeLivability(candidate, places, modes)
    const cells: Record<string, PlaceResult> = {}
    for (const result of score.places) cells[result.placeId] = result
    rows.push({ candidate, cells, weeklyTotalMin: score.weeklyTotalMin })
  }
  return rows
}
