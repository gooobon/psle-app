// Pure rule for reusing the early /api/clewquest/state request (no browser APIs, so it is self-testable).
// A prefetch is reusable only when it is fresh (< maxAgeMs) and its result is OK. A logged-out 401 or a network
// error must never be reused after login: the caller falls through to a fresh authenticated request.
export const PREFETCH_MAX_AGE_MS = 20000;
export function isReusablePrefetch(entry, now, maxAgeMs = PREFETCH_MAX_AGE_MS) {
  return !!entry && now - entry.t < maxAgeMs;
}
export async function resolvePrefetched(promise, fetchFresh) {
  let r = null;
  if (promise) { try { r = await promise; } catch { r = null; } }
  if (r && r.ok) return r;
  return fetchFresh();
}
