export const DEFAULT_UPSTREAM_TIMEOUT_MS = 8_000

/** Fetch an upstream service with a hard timeout so a stalled upstream cannot hang the API. */
export function fetchUpstream(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
}
