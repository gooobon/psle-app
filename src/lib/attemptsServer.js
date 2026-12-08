// Server core for POST /api/learning/attempts (issue #177). No Next.js imports so tools/attempts_selftest.mjs can drive it with
// a fake client. The server grades every attempt from the bank (resolve() returns the gradable record); client `correct` is ignored.
// Writes go through the service client only. Fails soft when the new SQL is not applied.
import { cleanElapsed, cleanSource, cleanSessionId, rapidClick, sessionKeyOf, idemKeyOf, planAttempts, rowsResolvedBy, ATTEMPT_MODES } from "@/lib/attemptLog";
import { isMissingColumnError, answerText } from "@/lib/answerTiming";

const TS_WINDOW_MS = 48 * 3600 * 1000;
const str = (v, n) => String(v == null ? "" : v).slice(0, n);
export function cleanAnswer(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") return v.slice(0, 500);
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" ? x.slice(0, 500) : null));
  return null;
}

// opts: { admin, studentId, items, subjects, resolve(subject,itemId,setId)->rec|null, now? }
// Returns { received, recorded, ignored, resolved, skipped? } or { error }.
export async function recordAttempts({ admin, studentId, items, subjects, resolve, now }) {
  const nowMs = now || Date.now();
  const cands = [];
  for (const it of items) {
    const subject = str(it && it.subject, 20), mode = str(it && it.mode, 20), itemId = str(it && it.itemId, 200), setId = str(it && it.setId, 200);
    if (!subjects.includes(subject) || !ATTEMPT_MODES.includes(mode) || !itemId) continue;
    const rec = resolve(subject, itemId, setId);
    if (!rec) continue;
    const graded = rec.grade({ val: cleanAnswer(it.answer), seq: cleanAnswer(it.answerSeq), reason: cleanAnswer(it.answerReason) });
    if (!graded.scored) continue;
    const attemptNo = Number.isInteger(it.attemptNo) && it.attemptNo >= 1 && it.attemptNo <= 20 ? it.attemptNo : 1;
    const t = Number(it.ts);
    const ts = Number.isFinite(t) && t <= nowMs && nowMs - t <= TS_WINDOW_MS ? t : nowMs;
    const sessionNum = Number.isInteger(it.sessionNum) && it.sessionNum >= 0 && it.sessionNum < 100000 ? it.sessionNum : null;
    const a = { subject, itemId, mode, setId, attemptNo, ts, sessionNum, sessionId: cleanSessionId(it.sessionId) };
    const elapsedMs = cleanElapsed(it.elapsedMs);
    const timingSource = elapsedMs == null ? null : cleanSource(it.timingSource) || "item";
    cands.push({
      ...a, sessionKey: sessionKeyOf(a), idemKey: idemKeyOf(a, subject), correct: graded.correct === true, elapsedMs, timingSource,
      rapid: rapidClick({ isMcq: !!rec.isMcq, elapsedMs, timingSource, antiGuess: it.antiGuess === true }),
      grade: str(it.grade, 8) || null, text: answerText(typeof it.answerText === "string" || Array.isArray(it.answerText) ? it.answerText : null),
    });
  }
  if (!cands.length) return { received: items.length, recorded: 0, ignored: items.length, resolved: 0 };

  const ids = [...new Set(cands.map((c) => c.itemId))], subs = [...new Set(cands.map((c) => c.subject))];
  const pr = await admin.from("question_attempts").select("subject,item_id,attempt_index,session_key,idem_key").eq("student_id", studentId).in("subject", subs).in("item_id", ids).limit(5000);
  if (pr.error) return isMissingColumnError(pr.error) ? { skipped: true, received: items.length, recorded: 0, ignored: items.length, resolved: 0 } : { error: "could not record" };
  const planned = planAttempts(pr.data || [], cands);
  if (planned.length) {
    const rows = planned.map((p) => ({
      student_id: studentId, subject: p.subject, grade: p.grade, item_id: p.itemId, set_key: p.setId || null, mode: p.mode,
      attempt_index: p.attemptIndex, is_first_attempt: p.isFirst, attempt_kind: p.kind, correct: p.correct,
      elapsed_ms: p.elapsedMs, timing_source: p.timingSource, rapid_click: p.rapid, session_id: p.sessionId, session_key: p.sessionKey,
      session_num: p.sessionNum, answer_text: p.text, attempted_at: new Date(p.ts).toISOString(), idem_key: p.idemKey,
    }));
    const w = await admin.from("question_attempts").upsert(rows, { onConflict: "student_id,idem_key", ignoreDuplicates: true });
    if (w.error) return isMissingColumnError(w.error) ? { skipped: true, received: items.length, recorded: 0, ignored: items.length, resolved: 0 } : { error: "could not record" };
  }

  // Resolution: a later-session correct attempt resolves the student's unresolved misses of that question. Never clears resolved_at.
  let resolved = 0;
  const winners = planned.filter((p) => p.correct && p.kind !== "in_session_retry");
  if (winners.length) {
    const wa = await admin.from("wrong_answers").select("id,subject,question_id,attempt_key,attempted_at,resolved_at").eq("student_id", studentId).in("question_id", [...new Set(winners.map((p) => p.itemId))]).is("resolved_at", null).limit(2000);
    if (!wa.error) {
      const done = new Set();
      for (const p of winners) {
        const rows = (wa.data || []).filter((r) => r.subject === p.subject && r.question_id === p.itemId && !done.has(r.id));
        const idsHit = rowsResolvedBy(p, rows);
        if (!idsHit.length) continue;
        idsHit.forEach((x) => done.add(x));
        const at = new Date(nowMs).toISOString();
        let u = await admin.from("wrong_answers").update({ resolved_at: at, resolved_by: "same_question", updated_at: at }).in("id", idsHit).eq("student_id", studentId).is("resolved_at", null);
        if (u.error && isMissingColumnError(u.error)) u = await admin.from("wrong_answers").update({ resolved_at: at, updated_at: at }).in("id", idsHit).eq("student_id", studentId).is("resolved_at", null);
        if (!u.error) resolved += idsHit.length;
      }
    }
  }
  return { received: items.length, recorded: planned.length, ignored: items.length - planned.length, resolved };
}

// Session start / end. The id is client-made, the student id comes from the login. Another student's id is never overwritten.
const UUID_OK = (s) => !!cleanSessionId(s);
const SESSION_MODES = ["exam", "mock", "drill", "homework", "review"], SESSION_SUBJECTS = ["English", "Chinese"];
const int = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null; };
const iso = (v, now) => { const t = Date.parse(v); return Number.isFinite(t) && Math.abs(now - t) < TS_WINDOW_MS ? new Date(t).toISOString() : null; };
export async function saveSession({ admin, studentId, body, now }) {
  const nowMs = now || Date.now(), b = body || {};
  if (!UUID_OK(b.id)) return { status: 400, error: "bad request" };
  const subject = str(b.subject, 20), mode = str(b.mode, 20);
  const row = {
    id: cleanSessionId(b.id), student_id: studentId,
    subject: SESSION_SUBJECTS.includes(subject) ? subject : null, mode: SESSION_MODES.includes(mode) ? mode : null,
    set_key: str(b.setKey, 200) || null, started_at: iso(b.startedAt, nowMs), ended_at: iso(b.endedAt, nowMs),
    active_ms: int(b.activeMs, 86400000), idle_ms: int(b.idleMs, 86400000), item_count: int(b.itemCount, 1000),
    first_try_correct: int(b.firstTryCorrect, 1000), guessed_count: int(b.guessedCount, 1000), junk_count: b.junkCount == null ? null : int(b.junkCount, 1000),
    last_seen_at: new Date(nowMs).toISOString(), // #182: server time of the last sign of life (start, heartbeat or end)
  };
  const ex = await admin.from("practice_sessions").select("student_id,started_at").eq("id", row.id).maybeSingle();
  if (ex.error) return isMissingColumnError(ex.error) ? { ok: true, skipped: true } : { status: 500, error: "could not record" };
  if (ex.data && ex.data.student_id !== studentId) return { status: 400, error: "bad request" };
  // An end-only or heartbeat-only call for an unknown id must not create a row (its started_at would be made up).
  if (!ex.data && !row.started_at) return { ok: true, ignored: true };
  const startedAt = (ex.data && ex.data.started_at) || row.started_at;
  if (row.ended_at && startedAt && Date.parse(row.ended_at) < Date.parse(startedAt)) row.ended_at = new Date(Date.parse(startedAt)).toISOString(); // never end before the start
  const upd = (withSeen) => {
    const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => v != null && k !== "id" && k !== "student_id" && k !== "started_at" && (withSeen || k !== "last_seen_at")));
    return admin.from("practice_sessions").update(patch).eq("id", row.id).eq("student_id", studentId);
  };
  const write = async (withSeen) => {
    if (ex.data) return upd(withSeen);
    const rec = { ...row, junk_count: row.junk_count == null ? 0 : row.junk_count };
    if (!withSeen) delete rec.last_seen_at;
    const r = await admin.from("practice_sessions").insert(rec);
    // Two calls raced to create the same id: the other one won, so update instead of failing.
    if (r.error && (r.error.code === "23505" || /duplicate key|unique/i.test(String(r.error.message || "")))) return upd(withSeen);
    return r;
  };
  let { error } = await write(true);
  if (error && isMissingColumnError(error)) ({ error } = await write(false)); // last_seen_at column not applied yet: keep the old behaviour
  if (error) return isMissingColumnError(error) ? { ok: true, skipped: true } : { status: 500, error: "could not record" };
  return { ok: true };
}
