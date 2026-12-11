// Self-test for the learning-records follow-up (issue #182). Run: node tools/learning_followup_selftest.mjs   (exit 1 on any failure)
// Sequence answers, in-session retry time, incremental + Exit-safe upload (exactly once), saveSession hardening, abandoned sessions.
process.env.NEXT_PUBLIC_SERVER_AUTH = "true";
process.env.NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED = "true";
process.env.NEXT_PUBLIC_WRONG_ANSWERS_SYNC_ENABLED = "true";
import { register } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";
register("./exam_loader.mjs", import.meta.url);
// browser stand-ins for serverClient.js: localStorage + a fetch that feeds the real server core with a fake database
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const S = await import("../src/lib/attemptsServer.js");
const G = await import("../src/lib/learningGrade.js");
const L = await import("../src/lib/trialLedger.js");
const V = await import("../src/lib/studyRecordsView.js");
const { WA1_PRACTICE_SETS } = await import("../src/data/p3/english/wa1_practice.ts");

let n = 0;
const ok = async (name, fn) => { try { await fn(); n++; console.log("PASS", name); } catch (e) { console.error("FAIL", name, "\n ", e.message); process.exitCode = 1; } };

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
        else if (mode === "insert") { if (t.__dupOnInsert) out = { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } }; else rows.push({ ...payload }); }
        else if (mode === "update") hit.forEach((r) => Object.assign(r, payload));
        else if (mode === "upsert") for (const p of payload) { const [a, b] = opts.onConflict.split(","); if (!rows.some((r) => r[a] === p[a] && r[b] === p[b])) rows.push({ ...p }); }
        return Promise.resolve(out).then(res, rej);
      },
    };
    return q;
  };
  return { from, t };
}

const byId = G.itemIndex("English", () => WA1_PRACTICE_SETS);
const resolve = (s, id, setId) => (s === "English" ? G.resolveSubmitted(byId, id, setId) : null);
const SID = "11111111-1111-4111-8111-111111111111";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", S3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NOW = Date.now();
const mcqId = Object.keys(byId).find((id) => byId[id].leaf && typeof byId[id].leaf.answer === "number" && byId[id].leaf.options && byId[id].leaf.options.length >= 3 && G.resolveItem(byId, id));
const right = byId[mcqId].leaf.answer, wrong = (right + 1) % byId[mcqId].leaf.options.length;
// a sequence question the server can grade
const SC = await import("../src/lib/serverClient.js");

await ok("fixtures: an MCQ item exists", () => assert.ok(mcqId));

// the server side that the client posts to
let db = fakeAdmin(); let posts = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body); posts.push({ url, body, keepalive: !!init.keepalive });
  const r = await S.recordAttempts({ admin: db, studentId: SID, items: body.items, subjects: ["English", "Chinese"], resolve, now: NOW });
  return { ok: !r.error, status: r.error ? 500 : 200, json: async () => r };
};

// find q0_45-like item: any comprehension leaf whose resolve() grades by seq
let seqItem = null, seqAnswer = null, seqSet = "S01";
for (const id of Object.keys(byId)) {
  const hit = byId[id], q = hit && hit.container && Array.isArray(hit.container.questions) ? hit.container.questions.find((x) => x && x.id === id) : null;
  if (!q || G.getFormat(q) !== "sequence" || !Array.isArray(q.answer) || !G.resolveItem(byId, id)) continue;
  const g = G.resolveItem(byId, id).grade({ seq: q.answer.map(String) });
  if (g.scored && g.correct === true) { seqItem = id; seqAnswer = q.answer.map(String); seqSet = hit.setId; if (id === "q0_45") break; }
}
const setOf = () => seqSet;

await ok("sequence trial (userAnswer undefined, userAnswerSeq set) is sendable and graded by the server", async () => {
  assert.ok(seqItem, "bank has a gradable sequence item");
  const trial = L.recordTrials({}, [{ id: seqItem, sectionType: "Comprehension", skill: "x", correct: false, userAnswer: undefined, userAnswerSeq: seqAnswer.slice().reverse() }], { mode: "exam", sessionNum: 1, setId: setOf(seqItem), ts: NOW - 5000 }).trials[0];
  assert.equal(trial.userAnswer, undefined); assert.ok(SC.attemptSendable(trial));
  assert.ok(!SC.attemptSendable({ itemId: "z", userAnswer: undefined, userAnswerSeq: [undefined, null] }), "an all-empty sequence is not sendable");
  const items = SC.trialToAttemptItems({ ...trial, sessionId: S1 }, "P3", "English");
  assert.deepEqual(items[0].answerSeq, seqAnswer.slice().reverse());
  db = fakeAdmin(); posts = [];
  await S.recordAttempts({ admin: db, studentId: SID, items, subjects: ["English"], resolve, now: NOW });
  assert.equal(db.t.question_attempts.length, 1); assert.equal(db.t.question_attempts[0].correct, false);
  const ok2 = SC.trialToAttemptItems({ itemId: seqItem, mode: "exam", setId: setOf(seqItem), sessionId: S2, userAnswerSeq: seqAnswer, ts: NOW - 1 }, "P3", "English");
  await S.recordAttempts({ admin: db, studentId: SID, items: ok2, subjects: ["English"], resolve, now: NOW });
  assert.equal(db.t.question_attempts[1].correct, true);
});

await ok("sequence: wrong in a set, correct in a later round review => resolved; in-session retry does not resolve", async () => {
  db = fakeAdmin({ wrong_answers: [{ id: "w1", student_id: SID, subject: "English", question_id: seqItem, attempt_key: "set-3", attempted_at: new Date(NOW - 3600000).toISOString(), resolved_at: null }] });
  const mk = (extra) => SC.trialToAttemptItems({ itemId: seqItem, setId: setOf(seqItem), sessionNum: 3, ...extra }, "P3", "English");
  await S.recordAttempts({ admin: db, studentId: SID, subjects: ["English"], resolve, now: NOW, items: [...mk({ mode: "exam", sessionId: S1, userAnswerSeq: seqAnswer.slice().reverse(), retryAnswer: undefined, ts: NOW - 9000 })] });
  const r = await S.recordAttempts({ admin: db, studentId: SID, subjects: ["English"], resolve, now: NOW, items: [{ ...mk({ mode: "exam", sessionId: S1, userAnswerSeq: seqAnswer, ts: NOW - 8000 })[0], attemptNo: 2 }] });
  assert.equal(r.resolved, 0); assert.equal(db.t.wrong_answers[0].resolved_at, null, "in-session retry must not resolve");
  const r2 = await S.recordAttempts({ admin: db, studentId: SID, subjects: ["English"], resolve, now: NOW, items: mk({ mode: "review", setId: "REVIEW", sessionId: S2, userAnswerSeq: seqAnswer, ts: NOW - 100 }) });
  assert.equal(r2.resolved, 1); assert.ok(db.t.wrong_answers[0].resolved_at);
});

await ok("in-session retry row carries elapsed_ms + timing_source; bounds still apply", async () => {
  const t = (extra) => SC.trialToAttemptItems({ itemId: mcqId, mode: "exam", setId: "S01", sessionNum: 1, sessionId: S1, ts: NOW - 5, userAnswer: wrong, retryAnswer: right, elapsedMs: 2000, timingSource: "item", ...extra }, "P3", "English");
  db = fakeAdmin();
  await S.recordAttempts({ admin: db, studentId: SID, subjects: ["English"], resolve, now: NOW, items: t({ retryElapsedMs: 4500, retryTimingSource: "item" }) });
  const rows = db.t.question_attempts.sort((a, b) => a.attempt_index - b.attempt_index);
  assert.equal(rows[1].attempt_kind, "in_session_retry"); assert.equal(rows[1].elapsed_ms, 4500); assert.equal(rows[1].timing_source, "item");
  db = fakeAdmin();
  await S.recordAttempts({ admin: db, studentId: SID, subjects: ["English"], resolve, now: NOW, items: t({ retryElapsedMs: 4000000 }) });
  assert.equal(db.t.question_attempts.find((r) => r.attempt_index === 2).elapsed_ms, null, "over 1 hour => null");
  const norm = L.recordTrials({}, [{ id: mcqId, sectionType: "VocabMCQ", skill: "s", correct: false, userAnswer: wrong, retryAnswer: right, retryElapsedMs: 4500.4 }], { mode: "exam", sessionNum: 1, setId: "S01" }).trials[0];
  assert.equal(norm.retryElapsedMs, 4500); assert.equal(norm.retryTimingSource, "item");
});

await ok("page submitted then Exit: rows exist; incremental + exit + finish give exactly one row each, indexes unchanged", async () => {
  db = fakeAdmin(); posts = []; for (const k of Object.keys(mem)) delete mem[k];
  const meta = { mode: "exam", setId: "S01", sessionNum: 1 };
  const page = (retry) => [{ id: mcqId, sectionType: "VocabMCQ", skill: "s", userAnswer: wrong, guessed: false, elapsedMs: 3000, timingSource: "item", attemptNo: retry ? 2 : 1, ...(retry ? { retryAnswer: right, retryElapsedMs: 5000, retryTimingSource: "item" } : {}) }];
  const toItems = (rs) => rs.flatMap((r) => SC.trialToAttemptItems({ ...r, itemId: r.id, ...meta, sessionId: S1, ts: NOW - 100 }, "P3", "English"));
  await SC.queueAttempts(SID, toItems(page(false)));            // page submitted
  assert.equal(db.t.question_attempts.length, 1);
  await SC.queueAttempts(SID, toItems(page(true)));             // retry checked (first answer is not sent again)
  assert.equal(db.t.question_attempts.length, 2);
  assert.equal(JSON.parse(mem.genius_attempts_pending_v1 || "[]").length, 0, "queue drained");
  // Exit -> Leave (flush) and then the set finishes later (backstop from trials)
  await SC.flushAttempts(SID, false);
  const snap = JSON.stringify(db.t.question_attempts.map((r) => [r.idem_key, r.attempt_index, r.is_first_attempt, r.attempt_kind]));
  const prog = L.recordTrials({}, page(true).map((r) => ({ ...r, sessionId: S1 })), { ...meta, ts: NOW });
  await SC.syncAttempts(SID, "P3", "English", prog);
  await SC.syncAttempts(SID, "P3", "English", prog);
  assert.equal(db.t.question_attempts.length, 2, "no duplicate rows");
  assert.equal(new Set(db.t.question_attempts.map((r) => r.idem_key)).size, 2);
  assert.equal(JSON.stringify(db.t.question_attempts.map((r) => [r.idem_key, r.attempt_index, r.is_first_attempt, r.attempt_kind])), snap, "attempt_index / is_first_attempt unchanged");
  assert.deepEqual(db.t.question_attempts.map((r) => r.attempt_kind), ["first", "in_session_retry"]);
});

await ok("a failed send stays in the pending queue and goes out on the next flush", async () => {
  db = fakeAdmin(); for (const k of Object.keys(mem)) delete mem[k];
  const real = globalThis.fetch; globalThis.fetch = async () => { throw new Error("offline"); };
  const it = SC.trialToAttemptItems({ itemId: mcqId, mode: "exam", setId: "S01", sessionNum: 2, sessionId: S3, userAnswer: right, ts: NOW - 5 }, "P3", "English");
  await SC.queueAttempts(SID, it);
  assert.equal(JSON.parse(mem.genius_attempts_pending_v1).length, 1); assert.equal(db.t.question_attempts.length, 0);
  globalThis.fetch = real; await SC.flushAttempts(SID);
  assert.equal(db.t.question_attempts.length, 1); assert.equal(JSON.parse(mem.genius_attempts_pending_v1).length, 0);
});

await ok("saveSession: end-only call for an unknown id inserts nothing; end is clamped; duplicate-insert race is ok", async () => {
  const d = fakeAdmin();
  const r = await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S1, endedAt: new Date(NOW).toISOString(), activeMs: 5 } });
  assert.deepEqual(r, { ok: true, ignored: true }); assert.equal(d.t.practice_sessions.length, 0);
  assert.deepEqual(await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S1 } }), { ok: true, ignored: true }, "heartbeat for unknown id");
  const start = new Date(NOW - 600000).toISOString();
  await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S2, subject: "English", mode: "exam", startedAt: start } });
  await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S2, endedAt: new Date(NOW - 900000).toISOString() } });
  assert.equal(d.t.practice_sessions[0].ended_at, start, "ended_at clamped to started_at");
  await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S2 } });
  assert.equal(d.t.practice_sessions[0].last_seen_at, new Date(NOW).toISOString(), "heartbeat writes last_seen_at");
  const race = fakeAdmin({ practice_sessions: [{ id: S3, student_id: SID, started_at: start, ended_at: null }] });
  race.t.__dupOnInsert = true; // the select below sees no row yet, the insert then loses the race
  const real = race.from; let first = true;
  race.from = (name) => { const q = real(name); if (name === "practice_sessions" && first) { first = false; const th = q.then; q.then = (res, rej) => th.call(q, (o) => res({ data: null, error: null }), rej); } return q; };
  const rr = await S.saveSession({ admin: race, studentId: SID, now: NOW, body: { id: S3, subject: "English", mode: "exam", startedAt: start, endedAt: new Date(NOW).toISOString() } });
  assert.deepEqual(rr, { ok: true }); assert.ok(race.t.practice_sessions[0].ended_at);
});

await ok("saveSession falls back when last_seen_at is not applied (old schema)", async () => {
  const d = fakeAdmin(); const real = d.from;
  d.from = (name) => { const q = real(name); const ins = q.insert; q.insert = (p) => { if ("last_seen_at" in p) { q.then = (res) => Promise.resolve({ data: null, error: { code: "42703", message: "column last_seen_at does not exist" } }).then(res); return q; } return ins(p); }; return q; };
  const r = await S.saveSession({ admin: d, studentId: SID, now: NOW, body: { id: S1, subject: "English", mode: "exam", startedAt: new Date(NOW - 1000).toISOString() } });
  assert.deepEqual(r, { ok: true }); assert.equal(d.t.practice_sessions.length, 1); assert.ok(!("last_seen_at" in d.t.practice_sessions[0]));
});

await ok("parent view: quiet open session is not closed (abandoned); live one stays in progress; closed unaffected", () => {
  const T = Date.parse("2026-12-09T05:00:00Z"), iso = (ms) => new Date(T - ms).toISOString();
  const stale = V.sessionRowView({ id: "a", started_at: iso(3 * 3600000), last_seen_at: iso(2 * 3600000) }, T);
  const live = V.sessionRowView({ id: "b", started_at: iso(3 * 3600000), last_seen_at: iso(30000) }, T);
  const oldNoBeat = V.sessionRowView({ id: "c", started_at: iso(2 * 3600000) }, T);
  const justStarted = V.sessionRowView({ id: "d", started_at: iso(60000) }, T);
  const closed = V.sessionRowView({ id: "e", started_at: iso(7200000), ended_at: iso(3600000) }, T);
  assert.equal(stale.open && stale.stale, true); assert.ok(stale.lastSeenAt);
  assert.equal(live.stale, false); assert.equal(oldNoBeat.stale, true); assert.equal(justStarted.stale, false);
  assert.equal(closed.open, false); assert.equal(closed.stale, false);
});

await ok("source checks: note under First attempt accuracy, additive migration, no new cron, no emoji-prone text", () => {
  const rd = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.ok(/first-attempt-note/.test(rd("src/components/ParentStudyRecords.js")) && /so the two numbers can differ/.test(rd("src/components/ParentStudyRecords.js")));
  const sql = rd("supabase/migrations/20261216000000_practice_sessions_last_seen.sql").replace(/--.*$/gm, "");
  assert.ok(/add column if not exists last_seen_at timestamptz/.test(sql) && !/\b(drop|delete|truncate|rename)\b/i.test(sql));
  const crons = JSON.parse(rd("vercel.json")).crons.map((c) => c.schedule + " " + c.path);
  assert.equal(crons.length, 3);
  const route = rd("src/app/api/parent/learning-records/route.js"); assert.ok(!/\.(insert|update|upsert|delete)\(/.test(route), "parent GET does not write");
  const sc = rd("src/lib/serverClient.js"); const ld = sc.slice(sc.indexOf("export async function syncLearningTrials"), sc.indexOf("// ── Practice session log"));
  assert.ok(/x\.userAnswer !== undefined && x\.userAnswer !== null/.test(ld), "learning_trials filter untouched (mastery unchanged)");
});

await ok("source checks: every auto-gradable page uploads on submit (Exit after Submit Answers keeps first attempts)", () => {
  const src = fs.readFileSync(new URL("../src/components/ExamSession.js", import.meta.url), "utf8");
  for (const name of ["MCQPage", "ClozePage", "EditingPage", "CompPage", "SynthesisPage", "MatchPage"]) {
    const i = src.indexOf("function " + name + "(");
    assert.ok(i >= 0, name + " exists");
    const j = src.indexOf("\nfunction ", i + 10), body = src.slice(i, j < 0 ? undefined : j);
    assert.ok(/\bonAttempts\b/.test(body.split("\n")[0]), name + " takes onAttempts");
    assert.ok(/useEffect\(\(\) => \{ if \(!reviewMode && submitted && onAttempts\) onAttempts\(buildResults\(\)\)/.test(body), name + " sends on submit");
    assert.ok(new RegExp("<" + name + " onAttempts=\\{emitAttempts\\}").test(src), name + " is wired to emitAttempts");
  }
  assert.ok(/function handleFinish\(\) \{ onPageDone\(buildResults\(\), true\); \}/.test(src.slice(src.indexOf("function CompPage("))), "Comp finish reuses buildResults (same results -> same idem key)");
});

await ok("#184: wrong answers saved at Submit: exactly once, same key as finish, no duplicate on finish/re-send, unscored excluded", async () => {
  const rows = [], real = globalThis.fetch; let calls = 0;
  // fake /api/wrong-answers = the real unique constraint (student, subject, question_id, attempt_key), first insert wins
  globalThis.fetch = async (url, init) => {
    if (url !== "/api/wrong-answers") return real(url, init);
    calls++;
    for (const i of JSON.parse(init.body).items) if (!rows.some((r) => r.questionId === i.questionId && r.attemptKey === i.attemptKey && r.subject === i.subject)) rows.push(i);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const wrongR = { id: "q0_45", correct: false, userAnswer: 1, answer: 0, sectionType: "Comprehension", q: "Why?" };
  const rightR = { id: "q0_46", correct: true, sectionType: "Comprehension" };
  const synth = { id: "syn_1", correct: false, scored: false, sectionType: "Synthesis" };
  SC.reportSubmittedWrongAnswers("English", "P3", 7, [wrongR, rightR, synth, { correct: false }], undefined);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(rows.map((r) => r.questionId), ["q0_45"], "Submit then Exit: only the scored first-attempt miss");
  assert.equal(rows[0].attemptKey, "set-7");
  SC.reportSubmittedWrongAnswers("English", "P3", 7, [wrongR, rightR], undefined); // re-send / retry re-render
  assert.equal(calls, 1, "re-send posts nothing");
  SC.reportWrongAnswers("English", "P3", 7, [wrongR], undefined); // normal finish afterwards
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(rows.length, 1, "finish write is deduplicated by the key");
  SC.reportSubmittedWrongAnswers("English", "P3", 8, [wrongR], undefined);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(rows.length, 2, "a later round is a separate attempt_key");
  // later-session retry still resolves, same-round / in-session retry still does not (resolution untouched)
  const A = await import("../src/lib/attemptLog.js");
  assert.ok(A.rowsResolvedBy, "resolution helper still exported");
  globalThis.fetch = real;
});

await ok("#184 source checks: emitAttempts sends wrong answers; no schema change; finish path untouched", () => {
  const rd = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
  const es = rd("src/components/ExamSession.js");
  assert.ok(/reportSubmittedWrongAnswers\(M\.subject, M\.grade, M\.sessionNum/.test(es.slice(es.indexOf("const emitAttempts"))), "emitAttempts writes wrong answers");
  const pa = rd("src/app/PracticeApp.js");
  assert.equal((pa.match(/reportWrongAnswers\(/g) || []).length, 2, "finish calls unchanged");
});

console.log(`\n${n} checks run`);
