// Student Friends self-test (issue #155). Pure functions + static checks only: NO network, NEVER touches Supabase.
// Run: node tools/student_friends_selftest.mjs
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROD_REF = "zehnulwvysvnsshunxzr";
// Same convention as tests/e2e/guard.js: refuse to run if any Supabase setting points at production. No bypass.
const blob = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_URL, process.env.E2E_API_URL, process.env.E2E_DB_URL, process.env.SUPABASE_SERVICE_ROLE_KEY].join(" ");
if (blob.includes(PROD_REF)) throw new Error("Refusing to run: a Supabase URL points at the production project.");

let pass = 0, fail = 0;
const t = (name, ok, extra) => { if (ok) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });

const F = await import("../src/lib/studentFriends.js");
const C = await import("../src/lib/studentFriendsCatalog.js");

// ---- Friend ID ----
const fake = (seq) => { let i = 0; return () => seq[i++ % seq.length]; };
const code = F.newFriendCode(fake([0, 1, 2, 3, 10, 31, 17, 8]));
t("code is 8 alphabet chars", /^[0-9A-HJKMNP-TV-Z]{8}$/.test(code), code);
t("random codes valid", Array.from({ length: 200 }, () => F.newFriendCode()).every((c) => /^[0-9A-HJKMNP-TV-Z]{8}$/.test(c)));
eq("alphabet has 32 unique chars", new Set(F.ALPHABET).size, 32);
t("alphabet has no I L O U", !/[ILOU]/.test(F.ALPHABET));
eq("format", F.formatFriendId("ABCD2345"), "CQ-ABCD-2345");
eq("normalize display form", F.normalizeFriendId("CQ-ABCD-2345"), "ABCD2345");
eq("normalize case-insensitive", F.normalizeFriendId("cq-abcd-2345"), "ABCD2345");
eq("normalize spaces, no prefix", F.normalizeFriendId(" abcd 2345 "), "ABCD2345");
eq("crockford fold O->0 I,L->1", F.normalizeFriendId("CQ-O1IL-ABCD"), "01" + "11ABCD");
eq("reject short", F.normalizeFriendId("CQ-ABCD-234"), null);
eq("reject long", F.normalizeFriendId("CQ-ABCD-23456"), null);
eq("reject U (not in alphabet)", F.normalizeFriendId("CQ-ABCD-234U"), null);
eq("reject non-string", F.normalizeFriendId(12345678), null);
eq("reject uuid", F.normalizeFriendId("0b9e6a52-6b1a-4a3f-9d27-5b0f7f8d1c11"), null);
eq("reject login-id like", F.normalizeFriendId("Aquacat01"), null);

// ---- Catalog ----
eq("catalog size", C.CATALOG.length, 18);
eq("stickers", C.CATALOG.filter((c) => c.kind === "sticker").length, 10);
eq("phrases", C.CATALOG.filter((c) => c.kind === "phrase").length, 5);
eq("cards", C.CATALOG.filter((c) => c.kind === "card").length, 3);
t("unique ids", new Set(C.CATALOG.map((c) => c.id)).size === C.CATALOG.length);
t("every id is plain ascii", C.CATALOG.every((c) => /^[a-z0-9_]{1,40}$/.test(c.id)));
t("all text is plain ascii (no emoji / Korean)", C.CATALOG.every((c) => /^[\x20-\x7E]+$/.test(c.label + c.caption)));
t("valid sticker", !!C.lookupPreset("sticker", "sticker_star"));
t("valid phrase", !!C.lookupPreset("phrase", "phrase_nice_work"));
t("valid card", !!C.lookupPreset("card", "card_did_homework"));
eq("kind mismatch rejected", C.lookupPreset("phrase", "sticker_star"), null);
eq("unknown id rejected", C.lookupPreset("sticker", "sticker_unknown"), null);
eq("free text rejected", C.lookupPreset("phrase", "Hello there"), null);
eq("uppercase rejected", C.lookupPreset("sticker", "STICKER_STAR"), null);
eq("emoji-like key rejected", C.lookupPreset("sticker", "sticker_" + String.fromCodePoint(0x1f600)), null);
eq("bare emoji key rejected", C.lookupPreset("sticker", String.fromCodePoint(0x2b50)), null);
eq("prototype key rejected", C.lookupPreset("sticker", "__proto__"), null);
eq("non-string rejected", C.lookupPreset("sticker", { toString: () => "sticker_star" }), null);
eq("caption sticker", C.captionFor("sticker", "sticker_clew"), "Go, Clew!");
eq("caption card with subject", C.captionFor("card", "card_finished_target", { subject: "English" }), "I finished today's English target.");
eq("caption card bad subject drops it", C.captionFor("card", "card_finished_target", { subject: "<b>x</b>" }), "I finished today's target.");
eq("caption unknown is empty", C.captionFor("sticker", "nope"), "");
t("publicCatalog hides verify", C.publicCatalog().every((c) => !("verify" in c)));
eq("card payload keeps subject only", F.cleanCardPayload({ subject: "Chinese", text: "hi" }, C.CARD_SUBJECTS), { subject: "Chinese" });
eq("card payload rejects other subject", F.cleanCardPayload({ subject: "Math" }, C.CARD_SUBJECTS), {});

// ---- Caps ----
eq("caps values", [F.CAPS.friends, F.CAPS.pendingIn, F.CAPS.pendingOut, F.CAPS.requestsPerDay, F.CAPS.msgPerFriendPerDay, F.CAPS.msgPerDay, F.CAPS.rotationsPerDay, F.CAPS.reportsPerDay, F.CAPS.lookupFails, F.CAPS.lookupWindowSecs, F.CAPS.requestTtlDays], [20, 8, 8, 8, 15, 40, 3, 10, 5, 900, 14]);
eq("request ok", F.capProblem("request", { requestsToday: 7, pendingOut: 7, friends: 19 }), "");
eq("request daily cap", F.capProblem("request", { requestsToday: 8 }), "daily_requests");
eq("request pending-out cap", F.capProblem("request", { pendingOut: 8 }), "pending_out");
eq("request friends full", F.capProblem("request", { friends: 20 }), "friends_full");
eq("accept friends full", F.capProblem("accept", { friends: 20 }), "friends_full");
eq("incoming cap", F.capProblem("incoming", { pendingIn: 8 }), "pending_in");
eq("incoming ok", F.capProblem("incoming", { pendingIn: 7 }), "");
eq("message per friend cap", F.capProblem("message", { msgToFriendToday: 15 }), "daily_messages_friend");
eq("message daily cap", F.capProblem("message", { msgToday: 40 }), "daily_messages");
eq("message ok", F.capProblem("message", { msgToday: 39, msgToFriendToday: 14 }), "");
eq("rotation cap", F.capProblem("rotate", { rotationsToday: 3 }), "daily_rotations");
eq("report cap", F.capProblem("report", { reportsToday: 10 }), "daily_reports");
eq("unknown cap fails closed", F.capProblem("zzz", {}), "cap_unknown");
const now = new Date("2026-12-01T00:00:00Z");
eq("expires in 14 days", F.expiresAtFor(now), "2026-12-15T00:00:00.000Z");
t("pending past expiry is expired", F.isExpired({ status: "pending_student", expires_at: "2026-11-30T00:00:00Z" }, now));
t("accepted never expires", !F.isExpired({ status: "accepted", expires_at: "2026-11-30T00:00:00Z" }, now));
eq("pair order", F.pairOrder("b", "a"), { user_low: "a", user_high: "b" });

// ---- State machine ----
const A = "a-student", B = "b-student";
const req = (status = "pending_student") => ({ id: "f1", user_low: A, user_high: B, requester_id: A, addressee_id: B, status, blocked_by: null, expires_at: "2026-12-10T00:00:00Z" });
const st = (row, action, actor, ctx) => F.transition(row, action, actor, ctx, now);
const sA = { role: "student", id: A }, sB = { role: "student", id: B }, pB = { role: "parent", id: B, parentId: "pb" }, pA = { role: "parent", id: A, parentId: "pa" };
eq("accept without approval", st(req(), "accept", sB, { parentMustApprove: false }).status, "accepted");
eq("accept needs parent -> pending_parent", st(req(), "accept", sB, { parentMustApprove: true }).status, "pending_parent");
t("accept does not stamp accepted_at when pending_parent", !("accepted_at" in st(req(), "accept", sB, { parentMustApprove: true }).patch));
t("requester cannot accept own request", !st(req(), "accept", sA, {}).ok);
t("parent cannot use student accept", !st(req(), "accept", pB, {}).ok);
eq("parent approve", st(req("pending_parent"), "approve", pB).status, "accepted");
t("approve sets parent columns", !!st(req("pending_parent"), "approve", pB).patch.parent_approved_at);
t("requester's parent cannot approve", !st(req("pending_parent"), "approve", pA).ok);
t("student cannot approve", !st(req("pending_parent"), "approve", sB).ok);
t("approve only from pending_parent", !st(req("pending_student"), "approve", pB).ok);
eq("addressee decline", st(req(), "decline", sB).status, "declined");
t("student cannot decline once pending_parent", !st(req("pending_parent"), "decline", sB).ok);
eq("parent decline pending_parent", st(req("pending_parent"), "decline", pB).status, "declined");
eq("requester cancel", st(req(), "cancel", sA).status, "cancelled");
eq("requester cancel while pending_parent", st(req("pending_parent"), "cancel", sA).status, "cancelled");
t("addressee cannot cancel", !st(req(), "cancel", sB).ok);
t("cannot accept after expiry", !st({ ...req(), expires_at: "2026-11-01T00:00:00Z" }, "accept", sB, {}).ok);
t("cannot accept accepted", !st(req("accepted"), "accept", sB, {}).ok);
eq("remove accepted", st(req("accepted"), "remove", sA).status, "removed");
eq("parent remove", st(req("accepted"), "remove", pB).status, "removed");
t("cannot remove pending", !st(req(), "remove", sA).ok);
eq("block", st(req("accepted"), "block", sB).status, "blocked");
eq("block records blocker", st(req("accepted"), "block", sB).patch.blocked_by, B);
eq("block pending request", st(req(), "block", sB).status, "blocked");
t("cannot block twice", !st({ ...req("blocked"), blocked_by: B }, "block", sB).ok);
t("blocked cannot be accepted", !st({ ...req("blocked"), blocked_by: B }, "accept", sB, {}).ok);
t("only the blocker unblocks", !st({ ...req("blocked"), blocked_by: B }, "unblock", sA).ok);
eq("blocker unblocks to removed (not friends)", st({ ...req("blocked"), blocked_by: B }, "unblock", sB).status, "removed");
eq("blocker's parent unblocks", st({ ...req("blocked"), blocked_by: B }, "unblock", pB).status, "removed");
t("outsider gets nothing", !st(req(), "decline", { role: "student", id: "zzz" }).ok);
t("unknown action", !st(req(), "explode", sB).ok);
t("reopenable states", ["declined", "cancelled", "expired", "removed"].every((s) => F.REOPENABLE.includes(s)) && !F.REOPENABLE.includes("blocked") && !F.REOPENABLE.includes("accepted"));
t("canMessage only accepted", F.canMessage(req("accepted"), now) && !F.canMessage(req("pending_parent"), now) && !F.canMessage(req("blocked"), now) && !F.canMessage(req("removed"), now));

// ---- Friend name ----
eq("name ok", F.cleanFriendName("  Blue  Cat 7 ").value, "Blue Cat 7");
t("name too short", !F.cleanFriendName("A").ok);
t("name too long", !F.cleanFriendName("A".repeat(25)).ok);
t("name symbols rejected", !F.cleanFriendName("Cat!").ok);
t("name deny-list", !F.cleanFriendName("Big Shit").ok);
t("name empty rejected", !F.cleanFriendName("").ok);

// ---- Redaction ----
const row = { id: "f1", user_low: A, user_high: B, requester_id: A, addressee_id: B, status: "accepted", blocked_by: null, created_at: "2026-11-29T00:00:00Z", expires_at: null,
  username: "leak", first_name: "leak", last_name: "leak", display_name: "leak", email: "leak", school: "leak", grade: "P3" };
const peerSettings = { friend_name: "Blue Cat", enabled: true, username: "leak", display_name: "leak" };
const pv = F.peerView(row, A, peerSettings, now);
const text = JSON.stringify(pv);
t("peer view has friendName", pv.friendName === "Blue Cat");
t("peer view has no forbidden keys", F.FORBIDDEN_PEER_KEYS.every((k) => !(k in pv)));
t("peer view has no leaked values", !/leak|P3/.test(text), text);
t("peer view does not expose user ids", !text.includes(B) && !text.includes('"user_'));
eq("friendName fallback", F.friendNameOf(null), "Friend");
t("peer view frozen false by default", pv.frozen === false);
t("peer view frozen when frozen_at set", F.peerView({ ...row, frozen_at: "2026-12-04T00:00:00Z" }, B, peerSettings, now).frozen === true);
eq("direction incoming", F.peerView(row, B, peerSettings, now).direction, "incoming");
const mv = F.messageView({ id: "m1", sender_id: A, recipient_id: B, kind: "sticker", preset_key: "sticker_star", payload: {}, created_at: "x", read_at: null, body: "x" }, B, "Nice work!");
t("message view mine flag", mv.mine === false && F.messageView({ sender_id: A, kind: "k", preset_key: "p" }, A, "").mine === true);
t("message view has no sender id", !("sender_id" in mv) && !JSON.stringify(mv).includes(A) && !("body" in mv));
t("parent view flags approval", F.parentView({ ...row, status: "pending_parent", expires_at: "2026-12-10T00:00:00Z" }, B, peerSettings, now).needsApproval === true);

// ---- Parent read-only API (issue #157) ----
{
  const CH = "c-child", PEER = "p-peer";
  const msg = (i, sender, over = {}) => ({ id: "m" + i, friendship_id: "f1", sender_id: sender, recipient_id: sender === CH ? PEER : CH, kind: "sticker", preset_key: "sticker_star", payload: {}, read_at: null, created_at: `2026-11-29T00:00:${String(10 + i).padStart(2, "0")}Z`,
    username: "leak", display_name: "leak", school: "leak", grade: "P3", email: "leak", ...over });
  const mA = F.parentMessageView(msg(1, PEER), CH, "Blue Cat", C.labelFor("sticker", "sticker_star"), C.captionFor("sticker", "sticker_star"));
  const mB = F.parentMessageView(msg(2, CH, { read_at: "2026-11-29T01:00:00Z" }), CH, "Blue Cat", "x", "y");
  eq("parent msg received", mA.direction, "received");
  eq("parent msg sent", mB.direction, "sent");
  t("parent msg keeps catalog id + label + caption", mA.presetKey === "sticker_star" && mA.kind === "sticker" && !!mA.label && !!mA.caption);
  t("parent msg read state", mA.read === false && mB.read === true && mB.readAt === "2026-11-29T01:00:00Z");
  const mtext = JSON.stringify([mA, mB]);
  t("parent msg: friendName only, no peer PII or ids", mA.friendName === "Blue Cat" && !/leak|P3/.test(mtext) && !mtext.includes(PEER) && !mtext.includes(CH) && !("sender_id" in mA) && !("recipient_id" in mA));
  t("parent msg: no forbidden keys", F.FORBIDDEN_PEER_KEYS.every((k) => !(k in mA)));
  eq("parent msg friendName fallback", F.parentMessageView(msg(3, PEER), CH, "", "", "").friendName, "Friend");
  const fr = { id: "f1", user_low: CH, user_high: PEER, requester_id: CH, addressee_id: PEER, status: "accepted", accepted_at: "2026-11-20T00:00:00Z", created_at: "2026-11-19T00:00:00Z", expires_at: null, blocked_by: null, username: "leak", school: "leak", grade: "P3" };
  const fv = F.parentFriendView(fr, CH, { friend_name: "Blue Cat", username: "leak", school: "leak" }, now);
  eq("parent friend since = accepted_at", fv.since, "2026-11-20T00:00:00Z");
  t("parent friend: name + status only, no PII or peer id", fv.friendName === "Blue Cat" && fv.status === "accepted" && !/leak|P3/.test(JSON.stringify(fv)) && !JSON.stringify(fv).includes(PEER));
  eq("parent friend pending needs approval only when child is addressee", [
    F.parentFriendView({ ...fr, status: "pending_parent", accepted_at: null, expires_at: "2026-12-10T00:00:00Z", requester_id: PEER, addressee_id: CH }, CH, null, now).needsApproval,
    F.parentFriendView({ ...fr, status: "pending_parent", accepted_at: null, expires_at: "2026-12-10T00:00:00Z" }, CH, null, now).needsApproval,
  ], [true, false]);
  // Pagination limits
  eq("limit default", F.clampLimit(undefined), 20);
  eq("limit junk -> default", F.clampLimit("abc"), 20);
  eq("limit zero/negative -> default", [F.clampLimit("0"), F.clampLimit("-5")], [20, 20]);
  eq("limit capped at max", F.clampLimit("9999"), 50);
  eq("limit honoured", F.clampLimit("7"), 7);
  // Keyset pagination simulation (newest first, id tiebreak) using the same ordering the routes request
  const all = Array.from({ length: 7 }, (_, i) => msg(i, i % 2 ? CH : PEER, { created_at: i < 3 ? "2026-11-29T00:00:00Z" : `2026-11-29T00:00:0${i}Z` }));
  const sorted = [...all].sort((a, b) => (b.created_at === a.created_at ? (b.id < a.id ? -1 : 1) : (b.created_at < a.created_at ? -1 : 1)));
  const pageAfter = (cursorId, n) => { const c = sorted.find((x) => x.id === cursorId); const rest = c ? sorted.filter((x) => x.created_at < c.created_at || (x.created_at === c.created_at && x.id < c.id)) : sorted; const rows = rest.slice(0, n + 1); return { items: rows.slice(0, n), next: rows.length > n ? rows[n - 1].id : null }; };
  const seen = []; let cur = null, pages = 0;
  do { const p = pageAfter(cur, 3); seen.push(...p.items.map((x) => x.id)); cur = p.next; pages++; } while (cur && pages < 10);
  eq("pagination: 3 pages, every row exactly once, newest first", [pages, seen, new Set(seen).size], [3, sorted.map((x) => x.id), 7]);

  // Static checks on the route sources: read only, same guard, flag-off, generic not-found
  const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const routes = ["src/app/api/parent/friends/child-mailbox/route.js", "src/app/api/parent/friends/child-friends/route.js"];
  const srv = rd("src/lib/studentFriendsServer.js");
  const guard = srv.slice(srv.indexOf("export async function parentReadGuard"), srv.indexOf("export async function cursorFilter"));
  for (const f of routes) {
    const src = rd(f);
    t(`${f}: GET only`, /export async function GET/.test(src) && !/export async function (POST|PUT|PATCH|DELETE)/.test(src));
    t(`${f}: read only (no write calls)`, !/\.(insert|update|upsert|delete|rpc)\(/.test(src) && !/read_at\s*:/.test(src) && !/hidden_by/.test(src));
    t(`${f}: uses parentReadGuard`, /parentReadGuard\(/.test(src));
    t(`${f}: no peer PII columns selected`, !/(username|first_name|last_name|display_name|email|school|grade|phone)/.test(src.replace(/\/\/.*$/gm, "")));
    t(`${f}: reports enabled flag in summary`, /enabled/.test(src));
    t(`${f}: sets no counters / no unread math`, !/unread/.test(src));
  }
  const box = rd("src/app/api/parent/friends/child-mailbox/route.js");
  t("parent mailbox returns catalog notices", /notices/.test(box) && /from\("student_notices"\)/.test(box) && /noticeView/.test(box));
  t("parent notices: catalog columns only, no admin note or report id", /select\("id,notice_key,created_at,read_at"\)/.test(box) && !/student_moderation_audit/.test(box) && !/\bnote\b/.test(box.replace(/\/\/.*$/gm, "")));
  t("parent notices: read only (no mark-read)", !/read_at\s*:/.test(box) && !/\.update\(|\.insert\(|\.upsert\(|\.delete\(/.test(box));
  t("cursorFilter is read only", !/\.(insert|update|upsert|delete|rpc)\(/.test(srv.slice(srv.indexOf("export async function cursorFilter"))));
  t("parentReadGuard: flag off -> friends disabled", /if \(!friendsOn\(\)\) return \{ err: jerr\("friends disabled", 404\) \}/.test(guard));
  t("parentReadGuard: parent session + link checked on every call", /role !== "parent"/.test(guard) && /from\("parent_child"\)/.test(guard) && /eq\("parent_id", me\.profile\.id\)/.test(guard) && /eq\("child_id", childId\)/.test(guard));
  t("parentReadGuard: bad id, missing child and other family share one 404", !/403/.test(guard) && !/400/.test(guard) && (guard.match(/jerr\("not found", 404\)/g) || []).length === 1 && /return notFound/.test(guard));
  t("missing SQL -> 503 via dbErr", /not set up yet", 503/.test(srv));
  t("approval rule untouched: approve is addressee-parent only", !st(req("pending_parent"), "approve", pA).ok && st(req("pending_parent"), "approve", pB).ok);
}

// ---- Flag default OFF ----
delete process.env.NEXT_PUBLIC_STUDENT_FRIENDS_ENABLED;
{
  const src = fs.readFileSync(path.join(root, "src/lib/supabase/config.js"), "utf8");
  t("flag defined as === 'true'", /STUDENT_FRIENDS\s*=\s*process\.env\.NEXT_PUBLIC_STUDENT_FRIENDS_ENABLED === "true"/.test(src));
  const env = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  t(".env.example has empty flag entry", /^NEXT_PUBLIC_STUDENT_FRIENDS_ENABLED=$/m.test(env));
}

// ---- Migration is additive, has no body column, RLS + service role only ----
{
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261212000000_student_friends_and_inbox.sql"), "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  t("sql: no drop / delete / truncate", !/\b(drop|delete|truncate)\b/i.test(code.replace(/on delete (cascade|set null)/gi, "")));
  t("sql: no body / text message column", !/\bbody\b/i.test(code));
  t("sql: tables created if not exists", ["student_social_settings", "student_friend_codes", "student_friendships", "student_messages", "student_social_reports"].every((n) => new RegExp(`create table if not exists public\\.${n}\\b`).test(code)));
  t("sql: RLS + revoke anon/authenticated + service_role", /enable row level security/.test(code) && /revoke all on public\.%I from anon, authenticated/.test(code) && /grant all on public\.%I to service_role/.test(code));
  t("sql: no policies", !/create policy/i.test(code));
  t("sql: pair + status constraints", /user_low < user_high/.test(code) && /requester_id <> addressee_id/.test(code) && /unique \(user_low, user_high\)/.test(code));
  t("sql: unique friend code", /create unique index if not exists student_friend_codes_code_uq/.test(code));
  t("sql: defaults off / approve on", /enabled boolean not null default false/.test(code) && /parent_must_approve boolean not null default true/.test(code));
}

// ---- Moderation (issue #158): engine run against an in-memory fake client. No network, no Supabase. ----
const M = await import("../src/lib/friendsModeration.js");
function fakeDb(seed) {
  const T = JSON.parse(JSON.stringify(seed)); let n = 0; const log = [];
  const from = (name) => {
    const rows = (T[name] = T[name] || []);
    const q = { op: "select", filt: [], patch: null, ins: null, one: false, lim: null, sel: false };
    const run = () => {
      const hit = (r) => q.filt.every(([k, c, v]) => (c === "eq" ? r[k] === v : c === "is" ? (v === null ? r[k] == null : false) : c === "neq" ? r[k] !== v : c === "in" ? v.includes(r[k]) : true));
      let data = null;
      if (q.op === "insert") { const made = q.ins.map((x) => ({ id: "gen" + ++n, ...x })); made.forEach((x) => rows.push(x)); log.push(["insert", name]); data = made; }
      else if (q.op === "upsert") { const k = q.ins.child_id; const i = rows.findIndex((r) => r.child_id === k); if (i >= 0) rows[i] = { ...rows[i], ...q.ins }; else rows.push({ ...q.ins }); log.push(["upsert", name]); data = [q.ins]; }
      else if (q.op === "update") { data = rows.filter(hit); data.forEach((r) => Object.assign(r, q.patch)); log.push(["update", name]); }
      else { data = rows.filter(hit); if (q.lim != null) data = data.slice(0, q.lim); }
      data = data.map((r) => ({ ...r }));
      if (q.one) return { data: data[0] || null, error: null };
      return { data: q.op === "select" || q.sel ? data : null, error: null };
    };
    const api = {
      select() { if (q.op !== "select") q.sel = true; return api; },
      insert(x) { q.op = "insert"; q.ins = Array.isArray(x) ? x : [x]; return api; },
      upsert(x) { q.op = "upsert"; q.ins = x; return api; },
      update(x) { q.op = "update"; q.patch = x; return api; },
      eq(k, v) { q.filt.push([k, "eq", v]); return api; }, neq(k, v) { q.filt.push([k, "neq", v]); return api; },
      is(k, v) { q.filt.push([k, "is", v]); return api; }, in(k, v) { q.filt.push([k, "in", v]); return api; },
      order() { return api; }, limit(x) { q.lim = x; return api; },
      maybeSingle() { q.one = true; return Promise.resolve(run()); }, single() { q.one = true; return Promise.resolve(run()); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      delete() { throw new Error("DELETE must never be called"); },
    };
    return api;
  };
  return { T, log, from };
}
const NOW = new Date("2026-12-01T01:00:00Z");
const seedMod = () => ({
  student_friendships: [{ id: "fr1", user_low: A, user_high: B, status: "accepted", frozen_at: "2026-12-01T00:00:00Z" }, { id: "fr2", user_low: B, user_high: "c-student", status: "accepted", frozen_at: null }],
  student_social_reports: [
    { id: "r1", reporter_id: A, subject_child_id: B, friendship_id: "fr1", reason: "rude", status: "open" },
    { id: "r2", reporter_id: A, subject_child_id: B, friendship_id: "fr1", reason: "other", status: "open" },
    { id: "r3", reporter_id: "c-student", subject_child_id: B, friendship_id: "fr2", reason: "other", status: "open" },
  ],
  student_moderation: [], student_moderation_audit: [], student_notices: [],
});
const count = (db) => Object.fromEntries(Object.entries(db.T).map(([k, v]) => [k, v.length]));
{
  // dismiss: closes the report, thread stays frozen while r2 is still open, then unfreezes with the last open report
  const db = fakeDb(seedMod()); const before = count(db);
  let r = await M.applyReportAction(db, { reportId: "r1", action: "dismiss", note: "looks fine" }, NOW);
  t("dismiss ok", r.ok && db.T.student_social_reports[0].status === "closed" && db.T.student_social_reports[0].resolution === "dismissed", r);
  t("dismiss keeps thread frozen while another report is open", !!db.T.student_friendships[0].frozen_at);
  r = await M.applyReportAction(db, { reportId: "r2", action: "dismiss", note: "" }, NOW);
  t("dismiss of last open report unfreezes the thread", r.ok && db.T.student_friendships[0].frozen_at === null);
  t("dismiss changes no suspension and sends no notice", db.T.student_moderation.length === 0 && db.T.student_notices.length === 0);
  eq("dismiss audit rows", db.T.student_moderation_audit.map((a) => [a.report_id, a.child_id, a.action, a.note]), [["r1", B, "dismiss", "looks fine"], ["r2", B, "dismiss", ""]]);
  t("audit row has timestamp", db.T.student_moderation_audit.every((a) => a.created_at === NOW.toISOString()));
  eq("no row deleted (counts only grow)", Object.keys(before).every((k) => count(db)[k] >= before[k]), true);
  r = await M.applyReportAction(db, { reportId: "r1", action: "warn", note: "" }, NOW);
  t("a decided report cannot be decided twice", !r.ok && r.status === 409);
}
{
  // warn: catalog notice for the reported student, report reviewed, thread released
  const db = fakeDb(seedMod());
  const r = await M.applyReportAction(db, { reportId: "r3", action: "warn", note: "first warning" }, NOW);
  t("warn ok + reviewed", r.ok && db.T.student_social_reports[2].status === "reviewed" && db.T.student_social_reports[2].resolution === "warned", r);
  eq("warn notice is a catalog key, no free text", db.T.student_notices.map((x) => [x.child_id, x.notice_key, x.report_id, Object.keys(x).sort().join(",")]), [[B, "friends_warning", "r3", "child_id,created_at,id,notice_key,report_id"]]);
  t("notice text comes from the catalog and is plain ASCII", /^[\x20-\x7E]+$/.test(M.noticeText("friends_warning")) && M.noticeText("friends_warning").length > 20 && M.noticeText("x") === "");
  t("admin note is not in the notice", !JSON.stringify(db.T.student_notices).includes("first warning") && JSON.stringify(db.T.student_moderation_audit).includes("first warning"));
  const parentNotice = M.noticeView({ id: "n1", notice_key: "friends_warning", created_at: "2026-12-01T01:00:00Z", read_at: null, report_id: "r3", note: "first warning", email: "leak" });
  t("parent-visible notice is catalog only (no admin note, report id, or contact)", parentNotice.text === M.noticeText("friends_warning") && parentNotice.key === "friends_warning" && parentNotice.read === false && !("note" in parentNotice) && !("report_id" in parentNotice) && !("email" in parentNotice) && !/first warning|leak/.test(JSON.stringify(parentNotice)));
  t("warn does not suspend", db.T.student_moderation.length === 0);
  eq("notice view has no ids of reports", Object.keys(M.noticeView({ id: "n", notice_key: "friends_warning", created_at: "x", read_at: null, report_id: "r3" })).sort(), ["createdAt", "id", "key", "read", "text"]);
}
{
  // friends suspension: friends blocked, account not blocked; thread stays frozen; reinstate lifts and unfreezes
  const db = fakeDb(seedMod());
  let r = await M.applyReportAction(db, { reportId: "r1", action: "suspend_friends", note: "rude twice" }, NOW);
  const mod = db.T.student_moderation[0];
  t("suspend_friends sets only the friends flag", r.ok && !!mod.friends_suspended_at && !mod.account_suspended_at && mod.child_id === B, mod);
  t("friends-only suspension blocks friends, not sign-in", M.friendsBlocked(mod) && !M.accountBlocked(mod));
  t("thread stays frozen after suspension", !!db.T.student_friendships[0].frozen_at);
  r = await M.applyReportAction(db, { reportId: "r2", action: "suspend_account", note: "severe" }, NOW);
  const mod2 = db.T.student_moderation[0];
  t("suspend_account sets both flags on the same row", r.ok && !!mod2.friends_suspended_at && !!mod2.account_suspended_at && db.T.student_moderation.length === 1);
  t("account suspension blocks sign-in and friends", M.accountBlocked(mod2) && M.friendsBlocked(mod2));
  t("not suspended = not blocked", !M.accountBlocked(null) && !M.friendsBlocked(null) && !M.friendsBlocked({ friends_suspended_at: null, account_suspended_at: null }));
  r = await M.reinstateStudent(db, { childId: B, note: "appeal ok" }, NOW);
  const mod3 = db.T.student_moderation[0];
  t("reinstate clears both flags, row kept", r.ok && mod3 && mod3.friends_suspended_at === null && mod3.account_suspended_at === null);
  t("reinstate releases thread frozen only by decided reports", db.T.student_friendships[0].frozen_at === null);
  t("reinstate leaves an unrelated thread with an open report alone", db.T.student_friendships[1].frozen_at === null && db.T.student_social_reports[2].status === "open");
  eq("audit has every decision in order", db.T.student_moderation_audit.map((a) => a.action), ["suspend_friends", "suspend_account", "reinstate"]);
  t("reinstate of a non-suspended student is refused", !(await M.reinstateStudent(db, { childId: B }, NOW)).ok);
  t("reinstate writes no student deletion", !db.log.some((l) => l[0] === "delete"));
}
{
  const db = fakeDb(seedMod());
  t("bad action refused", (await M.applyReportAction(db, { reportId: "r1", action: "delete_account" }, NOW)).status === 400);
  t("unknown report is 404", (await M.applyReportAction(db, { reportId: "nope", action: "dismiss" }, NOW)).status === 404);
  t("nothing written on refusal", db.T.student_moderation_audit.length === 0 && db.log.length === 0);
  t("note is trimmed and capped", await (async () => { await M.applyReportAction(db, { reportId: "r1", action: "dismiss", note: "  " + "x".repeat(900) + "\n" }, NOW); return db.T.student_moderation_audit[0].note.length === M.NOTE_MAX; })());
  const q = M.queueItem(db.T.student_social_reports[0], { reporterName: "Blue Cat", reportedName: "Red Fox", mod: null, messages: [], audits: [] });
  t("queue item has names and internal ids only", q.reporter.friendName === "Blue Cat" && q.reported.id === B && !/email|phone|school|display_name|first_name|last_name|username/i.test(JSON.stringify(q)));
  t("freeze helper sets frozen_at", (await M.freezeFriendship(db, "fr2", NOW)).ok && db.T.student_friendships[1].frozen_at === NOW.toISOString());
}

// ---- Moderation wiring (static): every friends route is behind the guard, sign-in checks suspension, admin routes check the admin cookie ----
{
  const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const guard = rd("src/lib/studentFriendsServer.js");
  t("studentGuard checks friends suspension", /friendsBlocked\(me\.moderation\)/.test(guard) && /SUSPENDED_MSG/.test(guard));
  const studentRoutes = ["friends/route.js", "friends/act/route.js", "friends/code/route.js", "friends/name/route.js", "friends/report/route.js", "friends/requests/route.js", "friends/requests/act/route.js", "friends/summary/route.js", "inbox/route.js", "inbox/hide/route.js", "inbox/thread/route.js"];
  t("every student friends route uses studentGuard", studentRoutes.every((r) => /studentGuard\((\{ strict: true \})?\)/.test(rd("src/app/api/student/" + r))), studentRoutes.filter((r) => !/studentGuard\((\{ strict: true \})?\)/.test(rd("src/app/api/student/" + r))));
  t("password sign-in checks suspension", /suspendedCheck/.test(rd("src/app/api/auth/student/login/route.js")));
  t("picture sign-in checks suspension", /suspendedCheck/.test(rd("src/app/api/auth/student/picture-login/route.js")));
  t("session restore treats a suspended student as signed out", /account_suspended_at/.test(rd("src/lib/supabase/server.js")));
  t("sign-in suspension uses one generic message, no data calls", /SUSPENDED_MSG/.test(rd("src/lib/friendsModeration.js")) && !/localStorage|\.delete\(|from\("profiles"\)\.(update|delete)/.test(rd("src/lib/friendsModerationServer.js") + rd("src/lib/friendsModeration.js")));
  t("inbox send blocks frozen thread and suspended peer", /f\.row\.frozen_at/.test(rd("src/app/api/student/inbox/route.js")) && /friendsBlocked\(pm\.map\.get\(peerId\)\)/.test(rd("src/app/api/student/inbox/route.js")));
  t("friend request to a suspended student gets the generic miss", /friendsBlocked\(tm\.map\.get\(target\)\)\) return miss\(\)/.test(rd("src/app/api/student/friends/requests/route.js")));
  t("report route freezes the thread", /freezeFriendship\(/.test(rd("src/app/api/student/friends/report/route.js")));
  for (const r of ["friend-reports/route.js", "friend-reports/act/route.js", "friend-reports/reinstate/route.js"]) t(`admin route ${r} requires admin cookie`, /isAdminRequest\(request\)\) return jerr\("admin login required", 401\)/.test(rd("src/app/api/admin/" + r)));
  const adminSrc = ["route.js", "act/route.js", "reinstate/route.js"].map((r) => rd("src/app/api/admin/friend-reports/" + r)).join("\n") + rd("src/lib/friendsModeration.js");
  t("no delete calls in moderation code", !/\.delete\(|\.rpc\(/.test(adminSrc));
  t("admin queue never selects contact fields", !/\b(email|phone|school|parent_child)\b/.test(rd("src/app/api/admin/friend-reports/route.js").replace(/^\/\/.*$/gm, "")));
  const page = rd("src/app/admin/friend-reports/page.js");
  t("admin page exists, English only, not linked from the app", /Friend reports/.test(page) && !/friend-reports/.test(rd("src/app/ClaudeApp.js")));
  const sql = rd("supabase/migrations/20261213000000_friends_moderation.sql");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  t("moderation sql: no drop / delete / truncate", !/\b(drop|delete|truncate)\b/i.test(code.replace(/on delete (cascade|set null)/gi, "")));
  t("moderation sql: new tables if not exists", ["student_moderation", "student_moderation_audit", "student_notices"].every((n) => new RegExp(`create table if not exists public\\.${n}\\b`).test(code)));
  t("moderation sql: columns added idempotently", /add column if not exists reviewed_at/.test(code) && /add column if not exists resolution/.test(code) && /add column if not exists frozen_at/.test(code));
  t("moderation sql: RLS on, service role only, no policies, no free-text notice column", /enable row level security/.test(code) && /revoke all on public\.%I from anon, authenticated/.test(code) && /grant all on public\.%I to service_role/.test(code) && !/create policy/i.test(code) && !/\bbody\b/i.test(code));
  t("moderation sql: audit action list matches the engine", M.AUDIT_ACTIONS.every((a) => code.includes(`'${a}'`)));
}

// ---- Student UI helpers + stickers (issue #161) ----
{
  const U = await import("../src/lib/friendsUi.js");
  eq("badge: off -> 0", U.badgeCount({ enabled: false, unread: 3, pendingRequests: 2 }), 0);
  eq("badge: unread + requests", U.badgeCount({ enabled: true, unread: 3, pendingRequests: 2 }), 5);
  eq("badge: null -> 0", U.badgeCount(null), 0);
  eq("badge label caps", [U.badgeLabel(4), U.badgeLabel(12)], ["4", "9+"]);
  t("entry needs flag + server auth + server id", U.showFriendsEntry({ friendsFlag: true, serverAuth: true, serverId: "u1" }) && !U.showFriendsEntry({ friendsFlag: false, serverAuth: true, serverId: "u1" }) && !U.showFriendsEntry({ friendsFlag: true, serverAuth: false, serverId: "u1" }) && !U.showFriendsEntry({ friendsFlag: true, serverAuth: true, serverId: "" }));
  const g = U.groupCatalog(C.publicCatalog());
  eq("groups", [g.sticker.length, g.phrase.length, g.card.length], [10, 5, 3]);
  const target = g.card.find((c) => c.id === "card_finished_target");
  t("target card needs subject", U.cardNeedsSubject(target) && !U.cardNeedsSubject(g.card.find((c) => c.id === "card_did_homework")));
  eq("picker caption with subject", U.pickerCaption(target, "English"), "I finished today's English target.");
  eq("send body sticker", U.sendBody("f1", g.sticker[0]), { friendshipId: "f1", kind: "sticker", presetKey: "sticker_star" });
  eq("send body subject card", U.sendBody("f1", target, "Chinese"), { friendshipId: "f1", kind: "card", presetKey: "card_finished_target", payload: { subject: "Chinese" } });
  eq("waiting for parent label", U.statusLabel({ status: "pending_parent", direction: "incoming" }), "Waiting for your parent");
  eq("accepted label", U.statusLabel({ status: "accepted" }), "Friends");
  eq("friend id input is cleaned", U.cleanFriendIdInput("cq-ab cd!-12345678901"), "CQ-ABCD-1234");
  eq("ago", [U.ago("2026-12-04T10:00:00Z", Date.parse("2026-12-04T10:00:20Z")), U.ago("2026-12-04T10:00:00Z", Date.parse("2026-12-04T10:05:00Z")), U.ago("2026-12-04T10:00:00Z", Date.parse("2026-12-04T13:00:00Z"))], ["now", "5m", "3h"]);
  eq("picker: loading hides it", U.pickerState({ loaded: false, loadFailed: false, locked: "" }), "loading");
  eq("picker: frozen shows lock only", U.pickerState({ loaded: true, loadFailed: false, locked: "x" }), "locked");
  eq("picker: lock wins while loading", U.pickerState({ loaded: false, loadFailed: false, locked: "x" }), "locked");
  eq("picker: not frozen opens", U.pickerState({ loaded: true, loadFailed: false, locked: "" }), "open");
  eq("picker: load failure hides it", U.pickerState({ loaded: false, loadFailed: true, locked: "" }), "load_error");
  eq("picker: failed reload after load still hides it", U.pickerState({ loaded: true, loadFailed: true, locked: "" }), "load_error");
  eq("late load: implicit load while loading applies", U.lateLoadView("loading", "landing", false), "landing");
  eq("late load: implicit load from builder applies", U.lateLoadView("builder", "landing", false), "landing");
  eq("late load: does not snap Friends back to landing", U.lateLoadView("friends", "landing", false), "");
  eq("late load: does not override landing/today/home", ["landing", "today", "home", "practice"].map((v) => U.lateLoadView(v, "landing", false)), ["", "", "", ""]);
  eq("late load: explicit load always applies", U.lateLoadView("practice", "home", true), "home");
  const cqs = fs.readFileSync(path.join(root, "src/components/clewquest/ClewQuestStudent.js"), "utf8");
  t("student shell guards load() with lateLoadView", /lateLoadView\(viewRef\.current/.test(cqs) && !/setView\(r\.character \?/.test(cqs));
  const stick = fs.readFileSync(path.join(root, "src/components/clewquest/Stickers.js"), "utf8");
  t("every sticker in the catalog has art", C.CATALOG.filter((c) => c.kind === "sticker").every((c) => stick.includes(c.id + ":")));
  t("stickers load no remote images", !/https?:\/\//.test(stick) && !/<image|<img/.test(stick));
}

// ---- Parent Friends tab helpers (MVP 5/N) ----
{
  const U = await import("../src/lib/parentFriendsUi.js");
  t("tab needs all three", U.friendsTabAvailable({ serverAuth: true, friendsFlag: true, child: { serverId: "x" } }) && !U.friendsTabAvailable({ serverAuth: false, friendsFlag: true, child: { serverId: "x" } }) && !U.friendsTabAvailable({ serverAuth: true, friendsFlag: false, child: { serverId: "x" } }) && !U.friendsTabAvailable({ serverAuth: true, friendsFlag: true, child: {} }) && !U.friendsTabAvailable({ serverAuth: true, friendsFlag: true, child: null }));
  const g = U.groupFriendships([{ id: "1", status: "pending_parent", needsApproval: true }, { id: "2", status: "accepted" }, { id: "3", status: "blocked", blockedByMe: true }, { id: "4", status: "blocked", blockedByMe: false }, { id: "5", status: "pending_student" }]);
  eq("group sizes", [g.waiting.length, g.friends.length, g.blocked.length, g.pending.length], [1, 1, 1, 1]);
  t("decline only on incoming", U.canDecline({ status: "pending_student", direction: "incoming" }) && !U.canDecline({ status: "pending_student", direction: "outgoing" }) && !U.canDecline({ status: "accepted", direction: "incoming" }));
  t("pending label has direction", /Sent by your child/.test(U.pendingLabel({ status: "pending_student", direction: "outgoing" })) && /Received by your child/.test(U.pendingLabel({ status: "pending_parent", direction: "incoming" })));
  eq("friendly 409", U.friendlyError("that is not possible now") !== "that is not possible now", true);
  eq("merge dedupes", U.mergeMessages([{ id: "a" }], [{ id: "a" }, { id: "b" }]).map((m) => m.id), ["a", "b"]);
  eq("bad date", U.shortDate("nope"), "");
  t("dashboard wires the tab", /ParentFriends/.test(fs.readFileSync(path.join(root, "src/components/ParentDashboard.js"), "utf8")));
}

// ---- No emoji / Korean in the new files ----
for (const f of ["src/lib/studentFriends.js", "src/lib/studentFriendsCatalog.js", "src/lib/studentFriendsServer.js", "src/lib/studentFriendsCards.js", "src/lib/parentFriendsUi.js", "src/components/ParentFriends.js", "src/app/api/parent/friends/child-mailbox/route.js", "src/app/api/parent/friends/child-friends/route.js", "tools/student_friends_selftest.mjs", "supabase/migrations/20261212000000_student_friends_and_inbox.sql", "supabase/migrations/20261213000000_friends_moderation.sql", "src/lib/friendsModeration.js", "src/lib/friendsModerationServer.js", "src/app/admin/friend-reports/page.js", "src/app/api/admin/friend-reports/route.js", "src/app/api/admin/friend-reports/act/route.js", "src/app/api/admin/friend-reports/reinstate/route.js", "src/lib/friendsUi.js", "src/components/clewquest/Stickers.js", "src/components/clewquest/FriendsScreen.js", "src/components/clewquest/FriendsButton.js"]) {
  const s = fs.readFileSync(path.join(root, f), "utf8");
  t(`${f}: no emoji / Korean`, !new RegExp("\\p{Extended_Pictographic}|\\uFE0F|[\\u1100-\\u11FF\\u3130-\\u318F\\uAC00-\\uD7AF]", "u").test(s));
}

console.log(`student_friends_selftest: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
