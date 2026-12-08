// Append-only attempt log rules (issue #177). Pure functions: no storage, no network, no React.
// One row per graded attempt per question. attempt_index counts across modes and sessions for (student, subject, item).
// The log is for MEASUREMENT only: it never feeds mastery, rewards or scoring.
import { MCQ_GUESS_MS } from "@/lib/answerTiming";

export const ATTEMPT_MODES = ["exam", "mock", "drill", "homework", "review"];
export const KIND = { FIRST: "first", IN_SESSION: "in_session_retry", LATER: "later_retry" };
export const MAX_ELAPSED_MS = 3600000; // 1 hour
export const TIMING_SOURCES = ["item", "page_share"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// negative, non-finite or over one hour => null (not recorded, never capped). Zero is a valid value.
export function cleanElapsed(v) {
  if (v == null || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > MAX_ELAPSED_MS) return null;
  return Math.round(n);
}
export const cleanSource = (v) => (TIMING_SOURCES.includes(v) ? v : null);
export const cleanSessionId = (v) => (UUID_RE.test(String(v || "")) ? String(v).toLowerCase() : null);

// Rapid click: an MCQ answered in under 3 s (answerTiming.isTimeGuess rule) OR the existing antiGuess burst flag sent by the client.
// A page-share estimate is an average, so it never triggers the time rule on its own.
export function rapidClick({ isMcq, elapsedMs, timingSource, antiGuess }) {
  if (antiGuess === true) return true;
  if (!isMcq || timingSource === "page_share") return false;
  return Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs < MCQ_GUESS_MS;
}

// Which "session" an attempt belongs to. Prefer the practice session id; else mode + set + round number.
export function sessionKeyOf(a) {
  const sid = cleanSessionId(a && a.sessionId);
  if (sid) return "s:" + sid;
  return "m:" + [a && a.mode, (a && a.setId) || "", a && a.sessionNum != null ? a.sessionNum : ""].join("|");
}

// Idempotency key: the same answer re-sent produces the same key, so the unique index drops it.
export function idemKeyOf(a, subject) {
  return [subject, a.itemId, a.mode, a.setId || "", sessionKeyOf(a), a.attemptNo || 1].join("|").slice(0, 400);
}

// Assign attempt_index / is_first_attempt / attempt_kind.
//   prior:    existing rows for the (subject, item) pairs involved: { subject, item_id, attempt_index, session_key, idem_key }
//   incoming: [{ subject, itemId, sessionKey, idemKey, attemptNo, ts }]   (already graded and cleaned)
// Returns the incoming entries (oldest first) with { attemptIndex, isFirst, kind } and skips entries whose idemKey already exists.
export function planAttempts(prior, incoming) {
  const byItem = {}, seenKeys = new Set();
  for (const p of prior || []) {
    const k = p.subject + "|" + p.item_id;
    (byItem[k] = byItem[k] || []).push(p);
    if (p.idem_key) seenKeys.add(p.idem_key);
  }
  const ordered = (incoming || []).map((a, i) => ({ a, i })).sort((x, y) => ((x.a.ts || 0) - (y.a.ts || 0)) || ((x.a.attemptNo || 1) - (y.a.attemptNo || 1)) || (x.i - y.i)).map((x) => x.a);
  const out = [];
  for (const a of ordered) {
    if (seenKeys.has(a.idemKey)) continue;
    seenKeys.add(a.idemKey);
    const k = a.subject + "|" + a.itemId;
    const list = byItem[k] = byItem[k] || [];
    const idx = list.reduce((m, p) => Math.max(m, p.attempt_index || 0), 0) + 1;
    const sameSession = list.some((p) => p.session_key === a.sessionKey);
    const kind = idx === 1 ? KIND.FIRST : sameSession ? KIND.IN_SESSION : KIND.LATER;
    list.push({ subject: a.subject, item_id: a.itemId, attempt_index: idx, session_key: a.sessionKey, idem_key: a.idemKey });
    out.push({ ...a, attemptIndex: idx, isFirst: idx === 1, kind });
  }
  return out;
}

// Which wrong_answers rows does this graded attempt resolve? Rules:
//   - the attempt must be correct and must not be an in-session retry (the explanation was just shown: that does not resolve)
//   - round review (mode "review") always counts as a later session than the miss
//   - other modes: skip the miss recorded by the same round ("set-<sessionNum>")
//   - only rows that are still unresolved, and only misses recorded before this attempt. resolved_at is never cleared.
export function rowsResolvedBy(attempt, wrongRows) {
  if (!attempt || attempt.correct !== true || attempt.kind === KIND.IN_SESSION) return [];
  const at = attempt.ts || 0;
  return (wrongRows || []).filter((w) => {
    if (!w || w.resolved_at) return false;
    const missAt = Date.parse(w.attempted_at);
    if (Number.isFinite(missAt) && at && missAt > at) return false;
    if (attempt.mode !== "review" && attempt.sessionNum != null && w.attempt_key === "set-" + attempt.sessionNum) return false;
    return true;
  }).map((w) => w.id);
}

// First-attempt accuracy from the explicit marker (NOT learning_trials.first_try). rows: { is_first_attempt, correct }.
export function firstAttemptStats(rows) {
  const f = (rows || []).filter((r) => r && r.is_first_attempt === true);
  const ok = f.filter((r) => r.correct === true).length;
  return { total: f.length, correct: ok, pct: f.length ? Math.round((ok / f.length) * 100) : null };
}

// Per-item summary for the parent Mistakes tab: first attempt result, retries, time, last result.
export function summarizeAttempts(rows) {
  const by = {};
  for (const r of (rows || []).slice().sort((a, b) => (a.attempt_index || 0) - (b.attempt_index || 0))) {
    if (!r || !r.item_id) continue;
    const s = by[r.item_id] || (by[r.item_id] = { firstCorrect: null, retries: 0, elapsedMs: null, lastCorrect: null, total: 0 });
    s.total++;
    if (r.is_first_attempt) { s.firstCorrect = r.correct === true; if (Number(r.elapsed_ms) > 0) s.elapsedMs = Number(r.elapsed_ms); }
    else s.retries++;
    s.lastCorrect = r.correct === true;
  }
  return by;
}
