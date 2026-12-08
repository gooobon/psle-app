// Server-only loaders for the parent detail features (issue #131). Read through the caller's session client, so RLS
// (public.is_parent_of) decides what a parent may see. Every optional source fails soft.
import { sessionClient } from "@/lib/supabase/server";
import { DAY_MS, WEAK_WINDOW_DAYS } from "@/lib/parentDetail";

// learning_trials.answer_text and learning_trials.elapsed_ms are added by other PRs. Each is optional: try both, then each
// alone, then neither, so a missing column never hides the rest.
export async function selectTrials(sb, build, cols) {
  const tries = [[true, true], [true, false], [false, true], [false, false]];
  for (const [a, e] of tries) {
    const c = cols + (a ? ",answer_text" : "") + (e ? ",elapsed_ms" : "");
    const r = await build(sb.from("learning_trials").select(c));
    if (!r.error) return { rows: r.data || [], hasAnswers: a, hasElapsed: e };
  }
  return { rows: null, hasAnswers: false, hasElapsed: false };
}

export async function loadWeakTrials(studentId, subject) {
  const sb = await sessionClient();
  const since = new Date(Date.now() - 2 * WEAK_WINDOW_DAYS * DAY_MS).toISOString();
  return selectTrials(sb, (q) => q.eq("student_id", studentId).eq("subject", subject).eq("server_graded", true)
    .gte("attempted_at", since).order("attempted_at", { ascending: false }).limit(5000), "skill,item_id,first_try,weight,attempted_at");
}

// Tags, attempt counts and recorded answers for one child's wrong answers (never throws).
export async function loadMistakeExtras(studentId, subject) {
  const sb = await sessionClient();
  const out = { tags: {}, tagsAvailable: true, trials: [], hasAnswers: false, hasElapsed: false, attemptRows: [], logAvailable: false };
  try {
    const t = await sb.from("parent_cause_tags").select("wrong_answer_id,cause").eq("student_id", studentId).limit(2000);
    if (t.error) out.tagsAvailable = false;
    else for (const x of t.data || []) out.tags[x.wrong_answer_id] = x.cause;
  } catch { out.tagsAvailable = false; }
  try {
    const r = await selectTrials(sb, (q) => q.eq("student_id", studentId).eq("subject", subject)
      .order("attempted_at", { ascending: false }).limit(5000), "item_id,first_try,attempted_at");
    out.trials = r.rows || []; out.hasAnswers = r.hasAnswers; out.hasElapsed = r.hasElapsed;
  } catch { /* no trials: attempts and answers simply stay empty */ }
  try { // #177: append-only attempt log; missing table => logAvailable stays false and the old fields are used
    const a = await sb.from("question_attempts").select("item_id,attempt_index,is_first_attempt,correct,elapsed_ms,attempted_at")
      .eq("student_id", studentId).eq("subject", subject).order("attempted_at", { ascending: false }).limit(5000);
    if (!a.error) { out.attemptRows = a.data || []; out.logAvailable = true; }
  } catch { /* fail soft */ }
  return out;
}
