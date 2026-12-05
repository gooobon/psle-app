// Latency work (#173): Server-Timing helper, parallel lockout begin (still counts BEFORE sign-in, still fails closed),
// deferred reset, and the "no second moderation read" / "mark read after response" structure of the routes.
import fs from "node:fs";
import { startTiming } from "../src/lib/supabase/timing.js";
import { createLoginGuard } from "../src/lib/clewquest/lockout.js";
import { runPictureLogin } from "../src/lib/clewquest/pictureLoginFlow.js";
let pass = 0, fail = 0;
const ok = (c, n) => { c ? pass++ : (fail++, console.log("FAIL", n)); };
const src = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");

{ const t = startTiming(); const c = t.count({ from: () => ({}), rpc: () => ({}), other: () => 1 }); c.from("a"); c.rpc("b"); c.other(); t.add(2);
  const h = t.apply(new Response("x")).headers.get("Server-Timing");
  ok(/^app;dur=\d+, db;desc="calls 4"$/.test(h), "Server-Timing counts from/rpc + added calls: " + h); }

const mem = () => { const m = new Map(); return { hit: (k, { max }) => { const n = (m.get(k) || 0) + 1; m.set(k, n); return n <= max; }, clear: (k) => m.delete(k) }; };
const mkAdmin = (over = {}) => { const calls = []; return { calls, async rpc(name) { calls.push(name); if (over[name] === "err") return { error: { message: "x" } }; return { data: name === "clewquest_login_try" ? (over.try ?? true) : name === "clewquest_login_status" ? (over.ipLocked ?? false) : null, error: null }; } }; };
{ const a = mkAdmin(); const g = createLoginGuard({ memory: mem() }); const r = await g.begin(a, "kid", "ip");
  ok(!r.locked && a.calls.includes("clewquest_login_status") && a.calls.includes("clewquest_login_try"), "begin issues status and try"); }
{ const a = mkAdmin({ ipLocked: true }); const r = await createLoginGuard({ memory: mem() }).begin(a, "kid", "ip"); ok(r.locked === true, "IP locked -> locked"); }
{ const a = mkAdmin({ clewquest_login_status: "err" }); ok((await createLoginGuard({ memory: mem() }).begin(a, "kid", "ip")).error === true, "status error fails closed"); }
{ const a = mkAdmin({ clewquest_login_try: "err" }); ok((await createLoginGuard({ memory: mem() }).begin(a, "kid", "ip")).error === true, "try error fails closed"); }
{ const a = mkAdmin({ try: false }); ok((await createLoginGuard({ memory: mem() }).begin(a, "kid", "ip")).locked === true, "6th attempt locked"); }

{ // deferred reset: response does not wait for it, but it is started on success
  const a = mkAdmin(); let deferred = null; const g = createLoginGuard({ memory: mem() });
  const r = await runPictureLogin({ guard: g, admin: a, username: "kid", ipHash: "ip", signIn: async () => ({ user: { id: "u" } }), loadProfile: async () => ({ id: "u", role: "student" }), signOut: async () => {}, defer: (p) => { deferred = p; } });
  ok(r.status === 200 && deferred && typeof deferred.then === "function", "success defers the reset");
  await deferred; ok(a.calls.includes("clewquest_login_ok"), "deferred reset still clears the counter");
  const b = mkAdmin(); const r2 = await runPictureLogin({ guard: createLoginGuard({ memory: mem() }), admin: b, username: "kid", ipHash: "ip", signIn: async () => ({ user: { id: "u" } }), loadProfile: async () => ({ id: "u", role: "student" }), signOut: async () => {} });
  ok(r2.status === 200 && b.calls.includes("clewquest_login_ok"), "without defer the reset is awaited"); }

const thread = src("src/app/api/student/inbox/thread/route.js"), inbox = src("src/app/api/student/inbox/route.js"), guard = src("src/lib/studentFriendsServer.js"), srv = src("src/lib/supabase/server.js"), pl = src("src/app/api/auth/student/picture-login/route.js");
ok(/after\(/.test(thread) && thread.indexOf("after(") < thread.indexOf("return done(jok("), "thread marks read via after()");
ok(!/loadModeration\(g\.admin, \[g\.id\]/.test(guard) && /me\.moderation/.test(guard), "studentGuard reuses the moderation row from currentUser");
ok(/moderation: m \|\| null/.test(srv), "currentUser returns the moderation row");
ok(/Promise\.all\(\[loadNotices/.test(inbox) && /Promise\.all\(\[loadMySettings\(g\.admin, g\.id\), loadFriendship/.test(thread), "inbox/thread read in parallel");
ok(/readIslandState/.test(pl) && /state \? \{ state \}/.test(pl) && /defer: \(p\) => after/.test(pl), "picture-login returns state and defers the reset");
ok(!/getClaims/.test(src("src/app/api/auth/logout/route.js")), "logout does not use local claims");
ok(/strict \? \(await sb\.auth\.getUser\(\)\)/.test(srv), "currentUser({strict}) uses getUser");
for (const f of ["friends/act", "friends/code", "friends/name", "friends/report", "friends/requests", "friends/requests/act", "inbox/hide"]) ok(/studentGuard\(\{ strict: true \}\)/.test(src(`src/app/api/student/${f}/route.js`)), f + " write route is strict");
ok(/studentGuard\(\{ strict: true \}\)/.test(inbox), "inbox POST is strict");
console.log(`latency_selftest: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
