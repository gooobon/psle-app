// Island state (character, lifetime thread, stage). Shared by GET /api/clewquest/state and the picture-login response so the
// client needs no second request after login. One parallel read round, then a stage write only when the stage increases.
import { readTotals, syncStage, readStageRow } from "./award.js";
import { progressToNext } from "./logic.js";

// Round 1: the three independent reads. Pure reads, safe to start before the caller has finished its own checks.
export function readIslandState(admin, id) {
  return Promise.all([admin.from("clewquest_characters").select("*").eq("user_id", id).maybeSingle(), readTotals(admin, id), readStageRow(admin, id)]);
}
// Round 2 (only writes on a level-up): -> { ok: true, out } | { ok: false }
export async function finishIslandState(admin, id, reads) {
  const [{ data: character }, t, stageRow] = reads;
  if (t.error) return { ok: false };
  const total = t.totals.total || 0;
  const st = await syncStage(admin, id, total, stageRow);
  const bySubject = { ...t.totals }; delete bySubject.total;
  return { ok: true, out: { character: character || null, thread: { total, bySubject }, stage: st.stage, leveledUp: st.leveledUp, next: progressToNext(total) } };
}
export async function loadIslandState(admin, id) { return finishIslandState(admin, id, await readIslandState(admin, id)); }
