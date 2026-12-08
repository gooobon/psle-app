// Parent view helpers for practice_sessions rows (issue #177). Pure. Times are shown in Singapore time.
export const SESSION_OPEN_LIMIT_MS = 30 * 60 * 1000; // an open row with no sign of life for this long is reported as "not closed" (#182; was 6 h)
export function sessionRowView(r, nowMs) {
  const now = nowMs == null ? Date.now() : nowMs;
  const st = Date.parse(r && r.started_at), en = Date.parse(r && r.ended_at);
  const open = !Number.isFinite(en);
  const seen = Date.parse(r && r.last_seen_at); // heartbeat / start / end time written by the server; absent on rows from before #182
  const mins = (ms) => (ms == null || !Number.isFinite(Number(ms)) ? null : Math.round(Number(ms) / 60000));
  return {
    id: r.id, mode: r.mode || null,
    startedAt: Number.isFinite(st) ? new Date(st).toISOString() : null, endedAt: open ? null : new Date(en).toISOString(),
    activeMin: mins(r.active_ms), idleMin: mins(r.idle_ms), items: Number(r.item_count) || 0,
    open, lastSeenAt: open && Number.isFinite(seen) ? new Date(seen).toISOString() : null,
    // last sign of life = newest of heartbeat and start; an open row quiet for longer than the limit is abandoned, not "in progress"
    stale: open && Number.isFinite(Math.max(Number.isFinite(seen) ? seen : -Infinity, Number.isFinite(st) ? st : -Infinity)) && now - Math.max(Number.isFinite(seen) ? seen : -Infinity, Number.isFinite(st) ? st : -Infinity) > SESSION_OPEN_LIMIT_MS,
  };
}
export function fmtSgt(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-SG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Singapore" });
}
