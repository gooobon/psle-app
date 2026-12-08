// Server-only: grade and store an exam attempt. Shared by the student route (hand-in and lazy auto-submit), the parent route
// (lazy finalize when the parent reads) and the exam-finalize cron, so all three use ONE code path (issue #179).
import { timingSafeEqual, createHash } from "node:crypto";
import { sgtDate } from "@/lib/activity";
import { gradeSubmission, answersFromRows } from "@/lib/examServer";
import { settlePaper } from "@/lib/examSettle";
import { writeNotebook, recordMockTrials } from "@/lib/examPostSubmit";
import { elapsedSeconds, countsAsAttempt, statusAfterSubmit, PAPER_FEEDS_SCORE_TIERS, SUBMIT_GRACE_SECONDS } from "@/lib/examEngine";

// Draft answers saved so far for an open attempt (the student's own; never a key or a verdict). Used to resume on another device.
export async function loadDraft(admin, attemptId) {
  const { data, error } = await admin.from("exam_answers").select("question_id,answer,flagged").eq("attempt_id", attemptId);
  if (error) return null;
  return answersFromRows(data || []);
}
// Grade and store an attempt. Shared by a client hand-in and the server-side auto-submit of an expired sitting.
// opts.expired: the deadline passed with no hand-in: grade the saved draft, record it at the deadline, status auto_submitted.
export async function finalize(admin, a, answers, { nowMs, auto, expired }) {
  const id = a.id, sid = a.student_id;
  const deadline = Date.parse(a.deadline_at), startedMs = Date.parse(a.started_at);
  const g = gradeSubmission(a.paper_id, answers);
  if (!g) return { error: "paper not found", code: 500 };
  const endMs = expired ? deadline : nowMs;
  const used = elapsedSeconds(startedMs, endMs, deadline); // server clock, capped at the deadline
  const verdict = countsAsAttempt({ elapsedSeconds: used, allowedMinutes: a.minutes_allowed, answered: g.answered, total: g.count });
  const status = expired ? "auto_submitted" : statusAfterSubmit({ auto: auto === true && nowMs >= deadline, nowMs, deadline });
  const day = sgtDate(new Date(endMs));
  const reason = verdict.counts ? (verdict.byTime ? "time" : "answers") : "too_little";
  // Claim the attempt first (only one concurrent finalize wins), then write answers.
  const upd = await admin.from("exam_attempts").update({
    status, submitted_at: new Date(endMs).toISOString(), elapsed_seconds: used, score: g.score, total: g.total, answered: g.answered,
    question_count: g.count, unanswered: g.unanswered, open_total: g.ungraded, section_scores: g.sections, counts: verdict.counts,
    counts_reason: reason, sgt_day: day,
    // Issue #115: every paper settles at hand-in. score = objective items (auto_*) + the automatic provisional mark of the open-ended items
    // (parent_score / parent_total, also stored per answer in parent_correct with parent_marked_at null). A parent mark later overrides one.
    auto_score: g.autoScore, auto_total: g.autoTotal, auto_sections: g.autoSections, parent_pending: g.pending, parent_score: g.provisionalScore, parent_total: g.provisionalTotal,
    settled_at: new Date(endMs).toISOString(),
  }).eq("id", id).eq("status", "in_progress").select("*").maybeSingle();
  if (upd.error) return { error: "could not submit", code: 500 };
  if (!upd.data) { const cur = await admin.from("exam_attempts").select("*").eq("id", id).maybeSingle(); return { attempt: cur.data || a, already: true }; }
  const rows = g.rows.filter((r) => !r.excluded).map((r) => ({
    attempt_id: id, question_id: r.id, section: r.section, answer: r.answer ? { val: r.answer.val, seq: r.answer.seq, reason: r.answer.reason } : null,
    correct: r.correct, flagged: r.flagged, parent_correct: r.provisional ? r.provisional.correct : null,
  }));
  // Overwrite (not ignore) so autosaved draft rows (correct = null) become the graded rows.
  const w = await admin.from("exam_answers").upsert(rows, { onConflict: "attempt_id,question_id" });
  if (w.error) console.error("[exam] answers write failed", id);
  // A counted paper is the subject's daily set but never feeds the first-set score tiers (record_paper_activity stores a 0/0 first set).
  let daily = "skipped";
  if (verdict.counts && !PAPER_FEEDS_SCORE_TIERS) {
    const r = await admin.rpc("record_paper_activity", { p_user: sid, p_subject: a.subject || "English", p_key: "paper-" + id, p_questions: g.answered, p_correct: g.score, p_minutes: Math.max(1, Math.ceil(used / 60)) });
    daily = r.error ? "error" : "recorded";
    if (r.error) console.error("[exam] daily activity failed", id);
  }
  // Phase 2. Each step is best effort and never undoes or blocks the hand-in: the attempt and its answers are already saved.
  const notebook = await writeNotebook(admin, upd.data, g, endMs);
  const trials = await recordMockTrials(admin, upd.data, g, endMs);
  // Settled at hand-in: the reward, the Saturday report and the milestone alert use the score above (objective + provisional). The effort rule (counts) still applies.
  const reward = await settlePaper(admin, upd.data);
  return { attempt: upd.data, daily, g, notebook, trials, reward };
}

// An in-progress attempt past its deadline: submit it from the server-saved answers instead of abandoning it.
export async function autoSubmitExpired(admin, a, nowMs) {
  const draft = await loadDraft(admin, a.id);
  if (!draft) return null;
  return finalize(admin, a, draft, { nowMs, expired: true });
}


const BATCH_LIMIT = 50;
const graceIso = (nowMs) => new Date(nowMs - SUBMIT_GRACE_SECONDS * 1000).toISOString();

// Finalize open attempts whose deadline plus the network grace has passed. studentId limits it to one child (parent read); omitted = all (cron).
// Fail soft: a draft that cannot be read leaves the attempt in_progress for the next run. Never marks anything abandoned. Counts only.
export async function finalizeExpiredAttempts(admin, { studentId, nowMs = Date.now(), limit = BATCH_LIMIT } = {}) {
  const sum = { checked: 0, finalized: 0, failed: 0 };
  let q = admin.from("exam_attempts").select("*").eq("status", "in_progress").lte("deadline_at", graceIso(nowMs)).order("deadline_at", { ascending: true }).limit(limit);
  if (studentId) q = q.eq("student_id", studentId);
  const { data, error } = await q;
  if (error) { sum.failed = 1; return sum; }
  for (const a of data || []) {
    sum.checked++;
    try {
      const r = await autoSubmitExpired(admin, a, nowMs);
      if (r && r.attempt && !r.error) { if (!r.already) sum.finalized++; } else sum.failed++;
    } catch { sum.failed++; }
  }
  return sum;
}

// Bearer CRON_SECRET check, fail closed (same pattern as the other cron routes).
export function cronAuthorized(authHeader, secret) {
  if (!secret) return false;
  const h = (x) => createHash("sha256").update(String(x)).digest();
  return timingSafeEqual(h(authHeader || ""), h(`Bearer ${secret}`));
}
