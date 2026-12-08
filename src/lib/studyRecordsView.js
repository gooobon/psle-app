// Parent view helpers for practice_sessions rows (issue #177). Pure. Times are shown in Singapore time.
export const SESSION_OPEN_LIMIT_MS = 6 * 3600 * 1000; // an open row older than this is reported as "not closed"
export function sessionRowView(r, nowMs) {
  const now = nowMs == null ? Date.now() : nowMs;
  const st = Date.parse(r && r.started_at), en = Date.parse(r && r.ended_at);
  const open = !Number.isFinite(en);
  const mins = (ms) => (ms == null || !Number.isFinite(Number(ms)) ? null : Math.round(Number(ms) / 60000));
  return {
    id: r.id, mode: r.mode || null,
    startedAt: Number.isFinite(st) ? new Date(st).toISOString() : null, endedAt: open ? null : new Date(en).toISOString(),
    activeMin: mins(r.active_ms), idleMin: mins(r.idle_ms), items: Number(r.item_count) || 0,
    open, stale: open && Number.isFinite(st) && now - st > SESSION_OPEN_LIMIT_MS,
  };
}
export function fmtSgt(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-SG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Singapore" });
}
