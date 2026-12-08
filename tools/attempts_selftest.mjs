// Self-test for the learning records work (issue #177). Run: node tools/attempts_selftest.mjs   (exit 1 on any failure)
// Drives the real server core (src/lib/attemptsServer.js) against the real bank with an in-memory fake Supabase client. No network.
import { register } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";
register("./exam_loader.mjs", import.meta.url);
const A = await import("../src/lib/attemptLog.js");
const S = await import("../src/lib/attemptsServer.js");
const G = await import("../src/lib/learningGrade.js");
const L = await import("../src/lib/trialLedger.js");
const V = await import("../src/lib/studyRecordsView.js");
const { WA1_PRACTICE_SETS } = await import("../src/data/p3/english/wa1_practice.ts");

let n = 0;
const ok = async (name, fn) => { try { await fn(); n++; console.log("PASS", name); } catch (e) { console.error("FAIL", name, "\n ", e.message); process.exitCode = 1; } };

// ---- fake Supabase service client (only the calls the server core makes) ----
function fakeAdmin(seed = {}) {
  const t = { question_attempts: [], wrong_answers: [], practice_sessions: [], ...seed };
  const from = (name) => {
    const f = []; let mode = "select", payload = null, opts = null, single = false;
    const q = {
      select() { return q; }, limit() { return q; }, order() { return q; },
      eq(c, v) { f.push((r) => r[c] === v); return q; }, in(c, vs) { f.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { f.push((r) => (v === null ? r[c] == null : r[c] === v)); return q; },
      maybeSingle() { single = true; return q; },
      insert(p) { mode = "insert"; payload = p; return q; }, upsert(p, o) { mode = "upsert"; payload = p; opts = o; return q; }, update(p) { mode = "update"; payload = p; return q; },
      then(res, rej) {
        const rows = t[name], hit = rows.filter((r) => f.every((x) => x(r)));
        let out = { data: null, error: null };
        if (mode === "select") out.data = single ? hit[0] || null : hit.map((r) => ({ ...r }));
        else if (mode === "insert") rows.push({ ...payload });
        else if (mode === "update") hit.forEach((r) => Object.assign(r, payload));
        else if (mode === "upsert") for (const p of payload) { const [a, b] = opts.onConflict.split(","); if (!rows.some((r) => r[a] === p[a] && r[b] === p[b])) rows.push({ ...p }); }
        return Promise.resolve(out).then(res, rej);
      },
    };
    return q;
  };
  return { from, t };
}

// ---- real bank: one MCQ item with its answer ----
const byId = G.itemIndex("English", () => WA1_PRACTICE_SETS);
const mcqId = Object.keys(byId).find((id) => byId[id].leaf && typeof byId[id].leaf.answer === "number" && byId[id].leaf.options && byId[id].leaf.options.length >= 3 && G.resolveItem(byId, id));
const right = byId[mcqId].leaf.answer, wrong = (right + 1) % byId[mcqId].leaf.options.length;
const resolve = (s, id, setId) => (s === "English" ? G.resolveSubmitted(byId, id, setId) : null);
const SID = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOW = Date.parse("2026-12-08T04:00:00Z");
const run = (admin, items, extra = {}) => S.recordAttempts({ admin, studentId: SID, items, subjects: ["English", "Chinese"], resolve, now: NOW, ...extra });
const base = { subject: "English", itemId: mcqId, setId: "S01", sessionNum: 3 };

await ok("a bank item is available for the test", () => assert.ok(mcqId));

await ok("wrong, in-session retry, later review re-solve => 3 rows, index 1,2,3, first only on 1", async () => {
  const db = fakeAdmin();
  await run(db, [
    { ...base, mode: "exam", sessionId: S1, answer: wrong, attemptNo: 1, ts: NOW - 5000, elapsedMs: 8000 },
    { ...base, mode: "exam", sessionId: S1, answer: right, attemptNo: 2, ts: NOW - 4000 },
  ]);
  await run(db, [{ ...base, mode: "review", setId: "REVIEW", sessionNum: 3, sessionId: S2, answer: right, attemptNo: 1, ts: NOW - 1000, elapsedMs: 5000 }]);
  const r = db.t.question_attempts.sort((a, b) => a.attempt_index - b.attempt_index);
  assert.deepEqual(r.map((x) => x.attempt_index), [1, 2, 3]);
  assert.deepEqual(r.map((x) => x.is_first_attempt), [true, false, false]);
  assert.deepEqual(r.map((x) => x.attempt_kind), ["first", "in_session_retry", "later_retry"]);
  assert.deepEqual(r.map((x) => x.correct), [false, true, true]);
  assert.deepEqual(r.map((x) => x.mode), ["exam", "exam", "review"]);
});

await ok("re-sending the same attempt (same idempotency key) adds no row", async () => {
  const db = fakeAdmin(), it = { ...base, mode: "exam", sessionId: S1, answer: wrong, attemptNo: 1, ts: NOW - 5000 };
  const a = await run(db, [it]), b = await run(db, [it]), c = await run(db, [it, it]);
  assert.equal(a.recorded, 1); assert.equal(b.recorded, 0); assert.equal(c.recorded, 0);
  assert.equal(db.t.question_attempts.length, 1);
});

await ok("server grades: client-sent correct is ignored", async () => {
  const db = fakeAdmin();
  await run(db, [{ ...base, mode: "exam", sessionId: S1, answer: wrong, correct: true, firstTry: true, ts: NOW - 1000 }]);
  assert.equal(db.t.question_attempts[0].correct, false);
});

await ok("elapsed_ms bounds: negative / over 1 h / junk -> null, valid stored", async () => {
  assert.equal(A.cleanElapsed(-1), null); assert.equal(A.cleanElapsed(3600001), null); assert.equal(A.cleanElapsed(NaN), null);
  assert.equal(A.cleanElapsed(Infinity), null); assert.equal(A.cleanElapsed("abc"), null); assert.equal(A.cleanElapsed(null), null);
  assert.equal(A.cleanElapsed(3600000), 3600000); assert.equal(A.cleanElapsed(0), 0); assert.equal(A.cleanElapsed(8123.4), 8123);
  const db = fakeAdmin();
  await run(db, [
    { ...base, itemId: mcqId, mode: "exam", sessionId: S1, answer: right, ts: NOW - 3, elapsedMs: -5 },
    { ...base, itemId: mcqId, mode: "drill", setId: "D", sessionId: S2, answer: right, ts: NOW - 2, elapsedMs: 9e9 },
    { ...base, itemId: mcqId, mode: "review", setId: "R", sessionId: S2, answer: right, ts: NOW - 1, elapsedMs: 10000 },
  ]);
  assert.deepEqual(db.t.question_attempts.map((r) => r.elapsed_ms), [null, null, 10000]);
  assert.deepEqual(db.t.question_attempts.map((r) => r.timing_source), [null, null, "item"]);
});

await ok("rapid-click: MCQ under 3 s true, 10 s false, antiGuess flag true, page_share never by time", async () => {
  assert.equal(A.rapidClick({ isMcq: true, elapsedMs: 2999 }), true);
  assert.equal(A.rapidClick({ isMcq: true, elapsedMs: 10000 }), false);
  assert.equal(A.rapidClick({ isMcq: true, elapsedMs: 10000, antiGuess: true }), true);
  assert.equal(A.rapidClick({ isMcq: false, elapsedMs: 500 }), false);
  assert.equal(A.rapidClick({ isMcq: true, elapsedMs: 500, timingSource: "page_share" }), false);
  const db = fakeAdmin();
  await run(db, [
    { ...base, mode: "exam", sessionId: S1, answer: right, ts: NOW - 2, elapsedMs: 1500, timingSource: "item" },
    { ...base, mode: "drill", setId: "D", sessionId: S2, answer: right, ts: NOW - 1, elapsedMs: 10000, timingSource: "item" },
  ]);
  assert.deepEqual(db.t.question_attempts.map((r) => r.rapid_click), [true, false]);
});

await ok("page_share timing is marked as estimated", async () => {
  const db = fakeAdmin();
  await run(db, [{ ...base, mode: "exam", sessionId: S1, answer: right, ts: NOW - 1, elapsedMs: 4000, timingSource: "page_share" }]);
  assert.equal(db.t.question_attempts[0].timing_source, "page_share");
});

const miss = (extra) => ({ id: "wa1", student_id: SID, subject: "English", question_id: mcqId, attempt_key: "set-3", attempted_at: new Date(NOW - 3600000).toISOString(), resolved_at: null, ...extra });
await ok("later-session correct attempt resolves; immediate in-session retry does not; resolved_at never cleared", async () => {
  const db = fakeAdmin({ wrong_answers: [miss(), miss({ id: "wa2", attempt_key: "set-1", resolved_at: "2026-12-01T00:00:00.000Z", resolved_by: "similar" })] });
  const r1 = await run(db, [
    { ...base, mode: "exam", sessionId: S1, answer: wrong, attemptNo: 1, ts: NOW - 20000 },
    { ...base, mode: "exam", sessionId: S1, answer: right, attemptNo: 2, ts: NOW - 10000 },
  ]);
  assert.equal(r1.resolved, 0); assert.equal(db.t.wrong_answers[0].resolved_at, null, "in-session retry must not resolve");
  const r2 = await run(db, [{ ...base, mode: "review", setId: "REVIEW", sessionId: S2, answer: right, ts: NOW - 1000 }]);
  assert.equal(r2.resolved, 1);
  assert.ok(db.t.wrong_answers[0].resolved_at); assert.equal(db.t.wrong_answers[0].resolved_by, "same_question");
  assert.equal(db.t.wrong_answers[1].resolved_at, "2026-12-01T00:00:00.000Z", "existing resolved_at untouched");
  assert.equal(db.t.wrong_answers[1].resolved_by, "similar");
  await run(db, [{ ...base, mode: "review", setId: "REVIEW", sessionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", answer: wrong, ts: NOW - 500 }]);
  assert.ok(db.t.wrong_answers[0].resolved_at, "a later wrong answer never clears resolved_at");
});

await ok("a later wrong answer does not resolve, and another student's miss is never touched", async () => {
  const db = fakeAdmin({ wrong_answers: [miss(), miss({ id: "wa9", student_id: OTHER })] });
  const r = await run(db, [{ ...base, mode: "review", setId: "REVIEW", sessionId: S2, answer: wrong, ts: NOW - 1000 }]);
  assert.equal(r.resolved, 0);
  await run(db, [{ ...base, mode: "review", setId: "REVIEW", sessionId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", answer: right, ts: NOW - 500 }]);
  assert.ok(db.t.wrong_answers[0].resolved_at); assert.equal(db.t.wrong_answers[1].resolved_at, null);
});

await ok("same-round correct attempt in a non-review mode does not resolve that round's own miss", async () => {
  const db = fakeAdmin({ wrong_answers: [miss()] });
  const r = await run(db, [{ ...base, mode: "exam", sessionId: S2, answer: right, ts: NOW - 1000 }]); // legacy: no first attempt logged, but same set-3
  assert.equal(r.resolved, 0);
});

await ok("sessions: start creates a row; end fills ended_at / active_ms / idle_ms; another student's id is not overwritten", async () => {
  const db = fakeAdmin();
  const startedAt = new Date(NOW - 600000).toISOString(), endedAt = new Date(NOW).toISOString();
  assert.deepEqual(await S.saveSession({ admin: db, studentId: SID, now: NOW, body: { id: S1, subject: "English", mode: "exam", setKey: "S01", startedAt } }), { ok: true });
  assert.equal(db.t.practice_sessions[0].subject, "English"); assert.equal(db.t.practice_sessions[0].started_at, startedAt); assert.equal(db.t.practice_sessions[0].ended_at, null);
  await S.saveSession({ admin: db, studentId: SID, now: NOW, body: { id: S1, subject: "English", mode: "exam", endedAt, activeMs: 420000, idleMs: 90000, itemCount: 33 } });
  const r = db.t.practice_sessions[0];
  assert.equal(r.ended_at, endedAt); assert.equal(r.active_ms, 420000); assert.equal(r.idle_ms, 90000); assert.equal(r.started_at, startedAt); assert.equal(db.t.practice_sessions.length, 1);
  const bad = await S.saveSession({ admin: db, studentId: OTHER, now: NOW, body: { id: S1, endedAt, activeMs: 1 } });
  assert.equal(bad.status, 400); assert.equal(db.t.practice_sessions[0].active_ms, 420000); assert.equal(db.t.practice_sessions[0].student_id, SID);
  assert.equal((await S.saveSession({ admin: db, studentId: SID, body: { id: "nope" } })).status, 400);
});

await ok("review-mode session is accepted", async () => {
  const db = fakeAdmin();
  await S.saveSession({ admin: db, studentId: SID, now: NOW, body: { id: S2, subject: "Chinese", mode: "review", startedAt: new Date(NOW).toISOString() } });
  assert.equal(db.t.practice_sessions[0].mode, "review"); assert.equal(db.t.practice_sessions[0].subject, "Chinese");
});

await ok("fail soft: SQL not applied => skipped, no throw", async () => {
  const missing = { from: () => { const q = { select: () => q, eq: () => q, in: () => q, limit: () => q, upsert: () => q, maybeSingle: () => q, insert: () => q, then: (res) => Promise.resolve({ data: null, error: { code: "42P01", message: 'relation "question_attempts" does not exist' } }).then(res) }; return q; } };
  const r = await run(missing, [{ ...base, mode: "exam", sessionId: S1, answer: right, ts: NOW - 1 }]);
  assert.equal(r.skipped, true); assert.equal(r.recorded, 0);
  assert.deepEqual(await S.saveSession({ admin: missing, studentId: SID, body: { id: S1, subject: "English" } }), { ok: true, skipped: true });
});

await ok("first-attempt accuracy uses the explicit marker, not first_try", () => {
  const rows = [{ is_first_attempt: true, correct: true }, { is_first_attempt: true, correct: false }, { is_first_attempt: false, correct: true }, { is_first_attempt: false, correct: true }];
  assert.deepEqual(A.firstAttemptStats(rows), { total: 2, correct: 1, pct: 50 });
  const s = A.summarizeAttempts([{ item_id: "q", attempt_index: 2, is_first_attempt: false, correct: true }, { item_id: "q", attempt_index: 1, is_first_attempt: true, correct: false, elapsed_ms: 7000 }]);
  assert.deepEqual(s.q, { firstCorrect: false, retries: 1, elapsedMs: 7000, lastCorrect: true, total: 2 });
});

await ok("parent session view: SGT minutes, open and stale rows", () => {
  const v = V.sessionRowView({ id: "x", mode: "exam", started_at: "2026-12-08T01:00:00Z", ended_at: "2026-12-08T01:10:00Z", active_ms: 420000, idle_ms: 60000, item_count: 33 }, NOW);
  assert.equal(v.activeMin, 7); assert.equal(v.idleMin, 1); assert.equal(v.open, false);
  const o = V.sessionRowView({ id: "y", started_at: "2026-12-07T01:00:00Z" }, NOW);
  assert.equal(o.open, true); assert.equal(o.stale, true); assert.equal(o.activeMin, null);
});

await ok("learning_trials output unchanged: new additive fields do not move mastery, first_try or the ledger", () => {
  const rs = (extra) => [
    { id: "Q1", sectionType: "VocabMCQ", skill: "s1", correct: false, userAnswer: 1, solvedAfterHint: true, attempts: 2, ...extra },
    { id: "Q2", sectionType: "VocabMCQ", skill: "s1", correct: true, userAnswer: 2, ...extra },
  ];
  const meta = { mode: "exam", sessionNum: 4, setId: "S04", ts: 1000 };
  const a = L.recordTrials({}, rs({}), meta), b = L.recordTrials({}, rs({ elapsedMs: 1200, timingSource: "item", retryAnswer: 0, sessionId: S1 }), meta);
  const core = (p) => JSON.stringify({ l: p.skillLedger, t: p.trials.map((t) => [t.itemId, t.skill, t.correct, t.firstTry, t.guessed, t.solvedAfterHint, t.weight, t.mode]) });
  assert.equal(core(a), core(b));
  assert.equal(b.trials[0].timingSource, "item"); assert.equal(b.trials[0].retryAnswer, 0);
  const route = fs.readFileSync(new URL("../src/app/api/learning/trials/route.js", import.meta.url), "utf8");
  assert.ok(!/attemptLog|attemptsServer|question_attempts/.test(route), "learning_trials route does not depend on the attempt log");
});

await ok("write path is not gated on the answer-timing flag; migration is additive", () => {
  const rd = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
  for (const p of ["src/app/api/learning/attempts/route.js", "src/app/api/learning/sessions/route.js", "src/lib/attemptsServer.js"]) assert.ok(!/ANSWER_TIMING/.test(rd(p).replace(/^\s*\/\/.*$/gm, "")), p + " must not check ANSWER_TIMING");
  const ex = rd("src/components/ExamSession.js"); assert.ok(!/ANSWER_TIMING/.test(ex.replace(/\/\/.*$/gm, "")), "ExamSession no longer reads the flag");
  const sc = rd("src/lib/serverClient.js"); const fn = sc.slice(sc.indexOf("export function reportPracticeSession")); assert.ok(!/_AT\b/.test(fn.slice(0, 600)));
  const sql = rd("supabase/migrations/20261215000000_learning_records.sql").replace(/--.*$/gm, "");
  assert.ok(!/\b(drop\s+(table|column)|delete\s+from|truncate\s+table|rename|alter\s+column)/i.test(sql), "no destructive SQL");
  assert.ok(/create table if not exists public\.question_attempts/.test(sql) && /add column if not exists resolved_by/.test(sql));
});

console.log(`\n${n} checks run`);
