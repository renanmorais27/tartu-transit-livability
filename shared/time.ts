/** Convert "HH:MM" to minutes since midnight. */
export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
