// Parent: study sessions + first-attempt accuracy for one child and subject (issue #177). Read-only.
//   GET ?child=<uuid>&subject=English|Chinese -> { sessions:[{id,mode,startedAt,endedAt,activeMin,idleMin,items,open,stale}], firstAttempt:{total,correct,pct}, available }
// RLS (is_parent_of) enforces the parent-child link. Fails soft: before 20261215000000_learning_records.sql, first-attempt stats are empty.
import { sessionClient, currentUser, serverAuthEnabled, jerr, jok } from "@/lib/supabase/server";
import { LEARNING_DASHBOARD } from "@/lib/supabase/config";
import { LEARNING_SUBJECTS } from "@/lib/learningServer";
import { firstAttemptStats } from "@/lib/attemptLog";
import { sessionRowView } from "@/lib/studyRecordsView";

export const runtime = "nodejs";
const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request) {
  if (!serverAuthEnabled() || !LEARNING_DASHBOARD) return jerr("learning dashboard disabled", 404);
  const me = await currentUser();
  if (!me || me.profile.role !== "parent") return jerr("parent login required", 401);
  const u = new URL(request.url);
  const child = u.searchParams.get("child") || "", subject = u.searchParams.get("subject") || "English";
  if (!UUID.test(child) || !LEARNING_SUBJECTS.includes(subject)) return jerr("bad request", 400);
  const sb = await sessionClient();
  const sel = (cols) => sb.from("practice_sessions").select(cols).eq("student_id", child).eq("subject", subject).order("started_at", { ascending: false }).limit(30);
  const [s0, a] = await Promise.all([
    sel("id,mode,started_at,ended_at,active_ms,idle_ms,item_count,last_seen_at"),
    sb.from("question_attempts").select("is_first_attempt,correct").eq("student_id", child).eq("subject", subject).eq("is_first_attempt", true).limit(10000),
  ]);
  const s = s0.error ? await sel("id,mode,started_at,ended_at,active_ms,idle_ms,item_count") : s0; // last_seen_at not applied yet: read without it (read-only, no write)
  return jok({
    sessions: s.error ? [] : (s.data || []).map((r) => sessionRowView(r)), sessionsAvailable: !s.error,
    firstAttempt: a.error ? { total: 0, correct: 0, pct: null } : firstAttemptStats(a.data || []), available: !a.error,
  });
}
