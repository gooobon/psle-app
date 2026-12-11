// Browser-side helpers for the optional Supabase server (only used when NEXT_PUBLIC_SERVER_AUTH=true).
// Never deletes or modifies existing localStorage data; it only reads it and (additively) writes the
// genius_server_import_v1 marker.
export { SERVER_AUTH, WRONG_ANSWERS_SYNC, PARENT_HOMEWORK, REWARDS, LEARNING_DASHBOARD, MOCK_EXAMS_ENABLED, CHINESE_MOCK_ENABLED } from "@/lib/supabase/config";
import { SERVER_AUTH as _SA, WRONG_ANSWERS_SYNC as _WA, REWARDS as _RW, LEARNING_DASHBOARD as _LD, ANSWER_TIMING as _AT } from "@/lib/supabase/config";

import { describeMistake, indexSets } from "@/lib/reviewRounds";

// The practice banks are big, so they are NOT imported here (this module is on the island-home path).
// They load lazily the first time a mistake is described; reporting is only called from practice screens,
// which load the same chunks anyway. Until then the first report falls back to the raw mistake.
let _bank = null;
export function loadBank() {
  if (_bank || typeof window === "undefined") return;
  _bank = Promise.all([
    import("@/data/p3/english/wa1_practice"),
    import("@/data/p3/chinese/wa1_practice"),
    import("@/lib/taxonomyLookup"),
  ]).then(([en, zh, tx]) => {
    _bank = { QUESTION_INDEX: { English: indexSets(en.WA1_PRACTICE_SETS), Chinese: indexSets(zh.WA1_ZH_PRACTICE) }, taxonomyIdsFor: tx.taxonomyIdsFor };
  }).catch(() => { _bank = null; });
}

// Exam results store an id and an option index. The notebook resolves the words for display;
// the server copy has to do the same lookup or the parent sees a blank card.
function describedMistake(m, subject) {
  loadBank();
  const q = _bank && _bank.QUESTION_INDEX;
  return describeMistake(m, q ? (q[subject] || q.English) : {});
}
function taxonomyIdsFor(id) { return _bank && _bank.taxonomyIdsFor ? _bank.taxonomyIdsFor(id) : null; }

const IMPORT_MARKER = "genius_server_import_v1";

async function call(path, method, body) {
  try {
    const r = await fetch(path, {
      method, credentials: "same-origin", cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let j = {}; try { j = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, ...j };
  } catch { return { ok: false, status: 0, error: "network error" }; }
}
export const serverPost = (p, b) => call(p, "POST", b || {});
export const serverGet = (p) => call(p, "GET");
export const serverPut = (p, b) => call(p, "PUT", b || {});

function lsJson(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function pick(obj, prefix) {
  const out = {}; for (const [k, v] of Object.entries(obj || {})) if (k === prefix || k.startsWith(prefix + "_")) out[k] = v; return out;
}
function marker() { return lsJson(IMPORT_MARKER, {}); }

// Upload this user's local data once. Idempotent server-side (upsert); the marker avoids repeats.
export async function importLocalOnce(username) {
  if (!username || marker()[username]) return { skipped: true };
  const rec = lsJson("genius_users_v2", {})[username];
  const snapshots = {
    genius_progress_v2: pick(lsJson("genius_progress_v2", {}), username),
    genius_zh_review_v2: pick(lsJson("genius_zh_review_v2", {}), username),
    genius_en_review_v2: pick(lsJson("genius_en_review_v2", {}), username),
    genius_zh_unknown_v1: lsJson("genius_zh_unknown_v1", []), // device-wide list (not per-user in the app today)
  };
  if (rec) { const { password, ...rest } = rec; snapshots.genius_user_record = rest; }
  const r = await serverPost("/api/import", { snapshots });
  if (r.ok) { try { localStorage.setItem(IMPORT_MARKER, JSON.stringify({ ...marker(), [username]: new Date().toISOString() })); } catch {} }
  return r;
}

// Daily activity log: report one completed set/round. Fire-and-forget; never blocks or alters the learning flow.
// Idempotent server-side per (user, SGT date, subject, key). Does nothing when the flag is off.
import { SERVER_AUTH as _FLAG } from "@/lib/supabase/config";
import { reportThread } from "@/lib/clewquest/client";
import { startSetRewards, addSetRewards, creditsFromClaim } from "@/lib/setRewards";
// ── Study minutes ──────────────────────────────────────────────
// Active time = sum of gaps between consecutive student interactions (tap/click/key/scroll) since the last report.
// A gap longer than IDLE_CAP_MS (5 min) is treated as a break and not counted. The clock starts at the first
// interaction after a report, so time between sets is not counted. Passive; it never touches engine logic.
const IDLE_CAP_MS = 5 * 60 * 1000;
const tracker = { last: 0, activeMs: 0, on: false };
function touch() {
  const now = Date.now();
  if (tracker.last) { const gap = now - tracker.last; if (gap <= IDLE_CAP_MS) tracker.activeMs += gap; }
  tracker.last = now;
}
function startTracker() {
  if (tracker.on || typeof window === "undefined") return;
  tracker.on = true;
  for (const ev of ["pointerdown", "keydown", "touchstart", "scroll"]) window.addEventListener(ev, touch, { passive: true, capture: true });
}
// Returns whole minutes of active time since the previous call, then resets. >=20 s counts as 1 minute.
export function takeActiveMinutes() {
  touch(); // close the final gap (completion tap)
  const ms = tracker.activeMs;
  tracker.activeMs = 0; tracker.last = 0;
  return ms >= 20000 ? Math.max(1, Math.round(ms / 60000)) : 0;
}
if (_FLAG) startTracker();

// "Practice started" signal (flag NEXT_PUBLIC_SERVER_AUTH). Sent when the student presses Start on a set / round / homework, once per
// subject per page load; the server dedupes to one alert per child per SGT day and sends nothing unless WHATSAPP_ENABLED=true.
const _startedSent = new Set();
export function reportPracticeStarted(subject) {
  if (!_FLAG || !subject || _startedSent.has(subject)) return;
  _startedSent.add(subject);
  try { serverPost("/api/student/started", { subject }).then((r) => { if (!r || !r.ok) _startedSent.delete(subject); }).catch(() => _startedSent.delete(subject)); } catch { _startedSent.delete(subject); }
}

export function reportActivity(subject, key, results, minutes) {
  if (!_FLAG) return;
  startSetRewards(); // fresh "Thread +N / Credits +N" record for the result screen of THIS set (own sessionStorage key)
  reportThread(subject, results); // ClewQuest thread award (flag NEXT_PUBLIC_CLEWQUEST_ENABLED, default off => no-op); independent of scoring
  try {
    if (minutes == null) minutes = takeActiveMinutes();
    const graded = (results || []).filter(r => r && r.scored !== false);
    serverPost("/api/activity", {
      subject, key: String(key),
      questions: graded.length, correct: graded.filter(r => r.correct).length, minutes,
    }).then(() => {
      // Rewards (flag NEXT_PUBLIC_REWARDS_ENABLED, default off): ask the server whether today's target is now met. Idempotent.
      if (!_RW) return;
      serverPost("/api/student/rewards/claim", {}).then(r => {
        if (r && r.ok && typeof window !== "undefined") window.dispatchEvent(new Event("genius-rewards-changed"));
        if (r && r.ok) addSetRewards({ credits: creditsFromClaim(r) });
      });
    });
  } catch {}
}

// ── Wrong-answer sync (flags: NEXT_PUBLIC_SERVER_AUTH + NEXT_PUBLIC_WRONG_ANSWERS_SYNC_ENABLED, default off) ──
// Copies only; the localStorage write stays exactly as is and is never cleared.
const WA_MARKER = "genius_wrong_answers_sync_v1";
const asText = v => (v == null ? undefined : typeof v === "string" ? v : JSON.stringify(v));
function waItem(m, subject, grade, attemptKey, attemptedAt, sourceId) {
  const d = describedMistake(m, subject);
  const opts = Array.isArray(d.options) ? d.options : null;
  const pick = v => (opts && typeof v === "number" && opts[v] !== undefined ? opts[v] : v);
  const student = d.yourAnswer != null ? d.yourAnswer : pick(d.userAnswer !== undefined ? d.userAnswer : d.studentAnswer);
  const correct = d.correctAnswer != null ? d.correctAnswer : pick(d.answer);
  return {
    subject, grade, questionId: String(d.id), attemptKey, attemptedAt, sourceId,
    studentAnswer: asText(student),
    correctAnswer: asText(correct),
    questionText: asText(d.q || d.sentence || d.word), sectionType: d.sectionType || d.topic,
    taxonomyIds: d.conceptIds || taxonomyIdsFor(d.id) || undefined, // only confident tags (null/undefined otherwise)
  };
}
// Live path: call right after the session is saved locally. Fire-and-forget.
export function reportWrongAnswers(subject, grade, sessionNum, missed, sourceId) {
  if (!_SA || !_WA) return;
  try {
    const at = new Date().toISOString();
    const items = (missed || []).filter(m => m && m.id != null).map(m => waItem(m, subject, grade, "set-" + sessionNum, at, sourceId || undefined));
    if (items.length) serverPost("/api/wrong-answers", { items });
  } catch {}
}
// Submit-time path (#184): the same rows the finish write sends, same key ("set-" + sessionNum), so an Exit after Submit still fills the
// parent's Mistakes tab and the later finish write is a no-op (unique student+subject+question+attempt_key, first insert wins, never touches resolved_at).
// Sends only scored, first-attempt-wrong items. Same flags as reportWrongAnswers. In-memory set stops re-sends (retry, pagehide, re-render).
const _waSent = new Set();
export function reportSubmittedWrongAnswers(subject, grade, sessionNum, results, sourceId) {
  if (!_SA || !_WA || sessionNum == null) return;
  try {
    const missed = (results || []).filter(r => r && r.id != null && r.scored !== false && !r.correct && !_waSent.has(subject + "|" + sessionNum + "|" + r.id));
    if (!missed.length) return;
    const keys = missed.map(r => subject + "|" + sessionNum + "|" + r.id);
    keys.forEach(k => _waSent.add(k));
    const at = new Date().toISOString();
    const items = missed.map(m => waItem(m, subject, grade, "set-" + sessionNum, at, sourceId || undefined));
    Promise.resolve(serverPost("/api/wrong-answers", { items })).then(r => { if (!r || !r.ok) keys.forEach(k => _waSent.delete(k)); }).catch(() => keys.forEach(k => _waSent.delete(k)));
  } catch {}
}
// One-time upload of this student's existing local wrong answers (from history[].mistakes). Copy, never move/clear.
export async function syncLocalWrongAnswersOnce(username) {
  if (!_SA || !_WA || !username) return { skipped: true };
  let mk = {}; try { mk = JSON.parse(localStorage.getItem(WA_MARKER) || "{}"); } catch {}
  if (mk[username]) return { skipped: true };
  const all = lsJson("genius_progress_v2", {});
  const items = [];
  for (const [k, prog] of Object.entries(all)) {
    const m = k.startsWith(username + "_") && k.slice(username.length + 1).match(/^(P\d)_(\w+)$/);
    if (!m) continue;
    for (const h of (prog && prog.history) || []) {
      const at = h.date && !isNaN(new Date(h.date)) ? new Date(h.date).toISOString() : undefined;
      for (const x of h.mistakes || []) if (x && x.id != null) items.push(waItem(x, m[2], m[1], "set-" + h.sessionNum, at, h.school));
    }
  }
  let ok = true;
  for (let i = 0; i < items.length; i += 200) {
    const r = await serverPost("/api/wrong-answers", { items: items.slice(i, i + 200) });
    if (!r.ok) { ok = false; break; }
  }
  if (ok) { try { localStorage.setItem(WA_MARKER, JSON.stringify({ ...mk, [username]: new Date().toISOString() })); } catch {} }
  return { ok, count: items.length };
}

// Update cause / resolved on an existing server row (never deletes). Flag-gated, fire-and-forget.
// patch: { cause?: string, resolved?: true }. attemptKey is required (row = student+subject+question+attempt_key); without it nothing is sent, so a wrong row is never touched.
export function updateWrongAnswer(subject, questionId, attemptKey, patch) {
  if (!_SA || !_WA || questionId == null || !attemptKey) return;
  try { serverPost("/api/wrong-answers/update", { subject, questionId: String(questionId), attemptKey, ...patch }); } catch {}
}

// Rewards: report a finished Saturday weekly review (flag NEXT_PUBLIC_REWARDS_ENABLED, default off). Server checks it is Saturday (SGT).
export async function reportWeeklyReview(subject, items) {
  if (!_SA || !_RW) return { skipped: true };
  const r = await serverPost("/api/student/rewards/weekly", { subject, items });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("genius-rewards-changed"));
  return r;
}

// ── Learning dashboard trial sync (flags: NEXT_PUBLIC_SERVER_AUTH + NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED, default off) ──
// Copies mastery-mode trials (exam/mock/drill/homework) from local progress to the server. Never modifies or clears local data.
// The only storage written is the new additive marker genius_learning_sync_v1 = { "<user>_<grade>_<subject>": lastSyncedTs }.
const LD_MARKER = "genius_learning_sync_v1";
const LD_MODES = ["exam", "mock", "drill", "homework"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ldBusy = {};
export async function syncLearningTrials(userId, grade, subject, prog) {
  syncAttempts(userId, grade, subject, prog).catch(() => {}); // #177: independent of the trial sync below (own marker, own route)
  if (!_SA || !_LD || !UUID_RE.test(String(userId || "")) || (subject !== "English" && subject !== "Chinese")) return { skipped: true };
  const key = `${userId}_${grade}_${subject}`;
  if (ldBusy[key]) return { skipped: true };
  const mk = lsJson(LD_MARKER, {});
  const since = Number(mk[key]) || 0;
  const fresh = ((prog && prog.trials) || []).filter(x => x && x.itemId != null && x.skill && typeof x.ts === "number" && x.ts > since && LD_MODES.includes(x.mode));
  if (!fresh.length) return { skipped: true };
  ldBusy[key] = true;
  try {
    // Send the ANSWER only. The server grades it and derives correct / first-try / weight / skill itself. Trials recorded before
    // answers were kept (no userAnswer) cannot be graded and are not sent.
    const items = fresh.filter(x => x.userAnswer !== undefined && x.userAnswer !== null).map(x => ({
      itemId: String(x.itemId), mode: x.mode, setId: x.setId || undefined, answer: x.userAnswer, answerSeq: x.userAnswerSeq, answerReason: x.userAnswerReason,
      guessed: !!x.guessed, hinted: !!x.solvedAfterHint, sessionNum: x.sessionNum, ts: x.ts, grade, subject,
      ...(_AT && typeof x.elapsedMs === 'number' ? { elapsedMs: x.elapsedMs, sessionId: x.sessionId, answerText: x.answerText, attemptNo: x.attemptNo } : {}), // #128
    }));
    // The marker also moves past ungradable (older) trials so they are not retried forever.
    let top = since;
    const allTop = Math.max(...fresh.map(x => x.ts));
    if (!items.length) top = allTop;
    for (let i = 0; i < items.length; i += 300) {
      const r = await serverPost("/api/learning/trials", { items: items.slice(i, i + 300) });
      if (!r.ok) break;
      top = i + 300 >= items.length ? allTop : Math.max(top, ...items.slice(i, i + 300).map(x => x.ts));
    }
    if (top > since) { try { localStorage.setItem(LD_MARKER, JSON.stringify({ ...lsJson(LD_MARKER, {}), [key]: top })); } catch {} }
    return { ok: top > since };
  } finally { ldBusy[key] = false; }
}

// ── Practice session log (issues #128, #177). Needs server login + the learning dashboard flag; NOT the answer-timing flag. ──
// Fire-and-forget; never throws or blocks. keepalive lets the end call survive a closing tab (pagehide).
export function reportPracticeSession(payload, keepalive) {
  if (!_SA || !_LD || !payload) return;
  try {
    if (keepalive && typeof fetch === "function") {
      fetch("/api/learning/sessions", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).catch(() => {});
    } else serverPost("/api/learning/sessions", payload).catch(() => {});
  } catch {}
}

// ── Attempt log sync (issue #177, #182). Copies every graded answer (incl. the in-session retry and round-review re-solves) to the
// append-only server log. Own marker; never modifies or clears local data. The server grades; it never trusts client correctness. ──
const AT_MARKER = "genius_attempts_sync_v1";
const AT_MODES = ["exam", "mock", "drill", "homework", "review"];
const atBusy = {};

// A trial / page result can be graded by the server when it has a plain answer, a sequence order (#182) or a reason text.
const hasVal = (v) => (Array.isArray(v) ? v.some((e) => e !== undefined && e !== null && e !== "") : v !== undefined && v !== null && v !== "");
export function attemptSendable(x) {
  return !!x && x.itemId != null && (hasVal(x.userAnswer) || hasVal(x.userAnswerSeq) || hasVal(x.userAnswerReason));
}
// One trial or page result => up to two attempt items (attempt 1 = first answer, attempt 2 = in-session retry).
// The same input always yields the same idem key on the server (subject | item | mode | setId | session | attemptNo).
export function trialToAttemptItems(x, grade, subject) {
  const base = { itemId: String(x.itemId), mode: x.mode, setId: x.setId || undefined, sessionNum: x.sessionNum, sessionId: x.sessionId, ts: x.ts, grade, subject };
  const items = [{ ...base, answer: x.userAnswer, answerSeq: x.userAnswerSeq, answerReason: x.userAnswerReason, attemptNo: 1, antiGuess: !!x.guessed, answerText: x.attemptNo === 1 ? x.answerText : undefined, ...(typeof x.elapsedMs === "number" ? { elapsedMs: x.elapsedMs, timingSource: x.timingSource } : {}) }];
  if (x.retryAnswer !== undefined && x.retryAnswer !== null) items.push({ ...base, answer: x.retryAnswer, attemptNo: 2, answerText: x.attemptNo >= 2 ? x.answerText : undefined, ...(typeof x.retryElapsedMs === "number" ? { elapsedMs: x.retryElapsedMs, timingSource: x.retryTimingSource || "item" } : {}) });
  return items;
}

// Pending queue (#182): additive key. Items wait here until the server accepts them; a failed send is retried on the next flush.
const PQ_KEY = "genius_attempts_pending_v1", PQ_MAX = 600;
const pqSent = new Set(); // keys the server already accepted in this tab (skips needless resends; the server is idempotent anyway)
let pqBusy = false;
export const attemptKey = (it) => [it.subject, it.itemId, it.mode, it.setId || "", it.sessionId || "", it.attemptNo].join("|");
const pqRead = () => { const a = lsJson(PQ_KEY, []); return Array.isArray(a) ? a : []; };
const pqWrite = (a) => { try { localStorage.setItem(PQ_KEY, JSON.stringify(a.slice(-PQ_MAX))); } catch {} };
export function queueAttempts(userId, items) {
  if (!_SA || !_LD || !UUID_RE.test(String(userId || "")) || !items || !items.length) return Promise.resolve({ skipped: true });
  const q = pqRead(), have = new Set(q.map((e) => e.k));
  for (const it of items) {
    const k = attemptKey(it);
    if (pqSent.has(k) || have.has(k)) continue;
    have.add(k); q.push({ u: userId, k, it });
  }
  pqWrite(q);
  return flushAttempts(userId);
}
export async function flushAttempts(userId, keepalive) {
  if (!_SA || !_LD || !UUID_RE.test(String(userId || ""))) return { skipped: true };
  if (pqBusy && !keepalive) return { skipped: true };
  const mine = pqRead().filter((e) => e && e.u === userId && e.it);
  if (!mine.length) return { skipped: true };
  pqBusy = true;
  try {
    const step = keepalive ? 60 : 300;
    for (let i = 0; i < mine.length; i += step) {
      const chunk = mine.slice(i, i + step), body = { items: chunk.map((e) => e.it) };
      let ok = false;
      if (keepalive && typeof fetch === "function") {
        try { ok = true; fetch("/api/learning/attempts", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {}); } catch { ok = false; }
        if (ok) continue; // fire-and-forget: the entries stay queued until a normal flush gets an ok (idempotent resend)
      } else { const r = await serverPost("/api/learning/attempts", body); ok = !!r.ok; }
      if (!ok) return { ok: false };
      const done = new Set(chunk.map((e) => e.k));
      done.forEach((k) => pqSent.add(k));
      pqWrite(pqRead().filter((e) => !done.has(e.k)));
    }
    return { ok: true };
  } finally { pqBusy = false; }
}

export async function syncAttempts(userId, grade, subject, prog) {
  if (!_SA || !_LD || !UUID_RE.test(String(userId || "")) || (subject !== "English" && subject !== "Chinese")) return { skipped: true };
  flushAttempts(userId).catch(() => {}); // retry anything an earlier incremental send left behind
  const key = `${userId}_${grade}_${subject}`;
  if (atBusy[key]) return { skipped: true };
  const since = Number(lsJson(AT_MARKER, {})[key]) || 0;
  const fresh = ((prog && prog.trials) || []).filter(x => x && x.itemId != null && typeof x.ts === "number" && x.ts > since && AT_MODES.includes(x.mode) && attemptSendable(x));
  if (!fresh.length) return { skipped: true };
  atBusy[key] = true;
  try {
    const items = [];
    for (const x of fresh) items.push(...trialToAttemptItems(x, grade, subject)); // backstop: idempotent with the incremental sends
    let ok = true;
    for (let i = 0; i < items.length; i += 300) {
      const r = await serverPost("/api/learning/attempts", { items: items.slice(i, i + 300) });
      if (!r.ok) { ok = false; break; }
    }
    if (ok) { const top = Math.max(...fresh.map(x => x.ts)); try { localStorage.setItem(AT_MARKER, JSON.stringify({ ...lsJson(AT_MARKER, {}), [key]: top })); } catch {} }
    return { ok };
  } finally { atBusy[key] = false; }
}
