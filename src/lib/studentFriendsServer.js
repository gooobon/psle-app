// Server-only glue for student Friends (issue #155). Routes stay thin; every DB rule lives here.
// Fails closed: a missing table (SQL not applied yet) -> 503, a rate-limit store error -> 503. Never throws to the caller.
import { adminClient, currentUser, serverAuthEnabled, jerr } from "@/lib/supabase/server";
import { STUDENT_FRIENDS } from "@/lib/supabase/config";
import { sgtDate } from "@/lib/activity";
import { startTiming } from "@/lib/supabase/timing";
import { friendsBlocked, SUSPENDED_MSG } from "@/lib/friendsModeration";
import { CAPS, ALPHABET, newFriendCode, isExpired, pairOrder, otherOf, PENDING } from "@/lib/studentFriends";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GENERIC_ID_MSG = "That Friend ID did not work.";
export const friendsOn = () => serverAuthEnabled() && STUDENT_FRIENDS;
export const sgtDayStart = (ymd = sgtDate()) => new Date(`${ymd}T00:00:00+08:00`).toISOString();

export function missingTable(e) {
  if (!e) return false;
  const m = `${e.code || ""} ${e.message || ""}`;
  return /42P01|PGRST205|PGRST202|42883|42703|PGRST204|does not exist|schema cache/i.test(m);
}
// Map a Supabase error to a route response.
export const dbErr = (e) => (missingTable(e) ? jerr("friends are not set up yet", 503) : jerr("could not complete", 500));

// strict: true (every write route) asks Supabase Auth to confirm the session is not revoked (getUser) instead of trusting local claims.
export async function studentGuard({ strict = false } = {}) {
  if (!friendsOn()) return { err: jerr("friends disabled", 404) };
  const t = startTiming();
  const me = await currentUser({ strict });
  if (!me || me.profile.role !== "student") return { err: jerr("student login required", 401) };
  t.add(2); // currentUser: profile + moderation (one parallel round)
  const admin = t.count(adminClient());
  // Suspension (friends-only or whole account) is enforced here for every student friends route. One generic message.
  // currentUser already read student_moderation for this student: reuse it instead of a second round trip.
  if (me.moderationError && !missingTable(me.moderationError)) return { err: jerr("could not complete", 500) }; // table missing = SQL not applied = nobody suspended
  if (friendsBlocked(me.moderation)) return { err: jerr(SUSPENDED_MSG, 403) };
  return { me, id: me.profile.id, admin, t };
}
// work (optional): admin => Promise, started at the same time as the parent_child link check (one round instead of two).
// Its result is returned as `extra` and is only handed to the route when the link check passes.
export async function parentGuard(childId, work) {
  if (!friendsOn()) return { err: jerr("friends disabled", 404) };
  const t = startTiming();
  const me = await currentUser();
  if (!me || me.profile.role !== "parent") return { err: jerr("parent login required", 401) };
  if (!UUID.test(childId || "")) return { err: jerr("bad child", 400) };
  t.add(2); // currentUser: profile + moderation (one parallel round)
  const admin = t.count(adminClient());
  const [{ data, error }, extra] = await Promise.all([
    admin.from("parent_child").select("child_id").eq("parent_id", me.profile.id).eq("child_id", childId).maybeSingle(),
    work ? work(admin) : null,
  ]);
  if (error) return { err: jerr("could not complete", 500) };
  if (!data) return { err: jerr("not your child", 403) };
  return { me, admin, parentId: me.profile.id, childId, extra, t };
}

// Durable burst limit on a mutating route (fail closed). Returns a Response when blocked, else null.
export async function burst(admin, userId) {
  const r = await admin.rpc("clewquest_login_try", { p_scope: "user", p_key: `friendmut:${userId}`, p_max: CAPS.burstMax, p_window_secs: CAPS.burstWindowSecs, p_lock_secs: CAPS.burstWindowSecs });
  if (r.error || typeof r.data !== "boolean") return jerr("temporarily unavailable", 503);
  return r.data ? null : jerr("too many requests, try again later", 429);
}
// Friend ID lookup failures: 5 per 15 minutes, then locked. Check BEFORE the lookup; count only misses.
export async function lookupLocked(admin, userId) {
  const r = await admin.rpc("clewquest_login_fails", { p_scope: "user", p_key: `friendlookup:${userId}`, p_window_secs: CAPS.lookupWindowSecs });
  if (r.error || typeof r.data !== "number") return { error: true };
  return { locked: r.data >= CAPS.lookupFails };
}
export async function lookupMiss(admin, userId) {
  const r = await admin.rpc("clewquest_login_try", { p_scope: "user", p_key: `friendlookup:${userId}`, p_max: CAPS.lookupFails, p_window_secs: CAPS.lookupWindowSecs, p_lock_secs: CAPS.lookupWindowSecs });
  return !(r.error || typeof r.data !== "boolean");
}

export async function loadSettings(admin, ids) {
  const list = [...new Set(ids)].filter(Boolean);
  if (!list.length) return { ok: true, map: new Map() };
  const { data, error } = await admin.from("student_social_settings").select("child_id,enabled,parent_must_approve,friend_name,friends_consent_at").in("child_id", list);
  if (error) return { ok: false, error };
  return { ok: true, map: new Map((data || []).map((r) => [r.child_id, r])) };
}
export async function loadMySettings(admin, id) {
  const r = await loadSettings(admin, [id]);
  return r.ok ? { ok: true, row: r.map.get(id) || null } : r;
}

// Friend ID for a child, created on first use. Retries on a unique collision.
export async function ensureCode(admin, id) {
  const cur = await admin.from("student_friend_codes").select("code_norm").eq("child_id", id).maybeSingle();
  if (cur.error) return { error: cur.error };
  if (cur.data) return { code: cur.data.code_norm };
  for (let i = 0; i < 6; i++) {
    const code = newFriendCode();
    const ins = await admin.from("student_friend_codes").insert({ child_id: id, code_norm: code });
    if (!ins.error) return { code };
    if (ins.error.code === "23505") { // collision on the code or a concurrent create for this child
      const again = await admin.from("student_friend_codes").select("code_norm").eq("child_id", id).maybeSingle();
      if (again.data) return { code: again.data.code_norm };
      continue;
    }
    return { error: ins.error };
  }
  return { error: new Error("code generation failed") };
}
export async function rotateCode(admin, id) {
  const today = sgtDate();
  const cur = await ensureCode(admin, id); if (cur.error) return cur;
  const row = await admin.from("student_friend_codes").select("rotations_day,rotations_today").eq("child_id", id).maybeSingle();
  if (row.error) return { error: row.error };
  const used = row.data && String(row.data.rotations_day) === today ? Number(row.data.rotations_today) || 0 : 0;
  if (used >= CAPS.rotationsPerDay) return { capped: true };
  for (let i = 0; i < 6; i++) {
    const code = newFriendCode();
    const up = await admin.from("student_friend_codes").update({ code_norm: code, rotations_day: today, rotations_today: used + 1, updated_at: new Date().toISOString() }).eq("child_id", id);
    if (!up.error) return { code };
    if (up.error.code !== "23505") return { error: up.error };
  }
  return { error: new Error("code generation failed") };
}

// Rows for one student; lazily marks overdue pending requests as expired (row kept).
export async function loadFriendships(admin, id) {
  const { data, error } = await admin.from("student_friendships").select("*").or(`user_low.eq.${id},user_high.eq.${id}`).order("created_at", { ascending: false }).limit(300);
  if (error) return { error };
  const rows = data || [];
  const now = new Date();
  const stale = rows.filter((r) => isExpired(r, now));
  if (stale.length) {
    await admin.from("student_friendships").update({ status: "expired", updated_at: now.toISOString() }).in("id", stale.map((r) => r.id)).in("status", PENDING);
    stale.forEach((r) => { r.status = "expired"; });
  }
  return { rows };
}
export async function loadFriendship(admin, fid) {
  if (!UUID.test(fid || "")) return { row: null };
  const { data, error } = await admin.from("student_friendships").select("*").eq("id", fid).maybeSingle();
  if (error) return { error };
  if (data && isExpired(data)) { await admin.from("student_friendships").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", data.id).in("status", PENDING); data.status = "expired"; }
  return { row: data || null };
}
export const isMember = (row, id) => !!row && (row.user_low === id || row.user_high === id);

export function countsFrom(rows, id) {
  const day = sgtDayStart();
  return {
    friends: rows.filter((r) => r.status === "accepted").length,
    pendingIn: rows.filter((r) => PENDING.includes(r.status) && r.addressee_id === id).length,
    pendingOut: rows.filter((r) => PENDING.includes(r.status) && r.requester_id === id).length,
    requestsToday: rows.filter((r) => r.requester_id === id && r.created_at >= day).length,
  };
}
export { pairOrder, otherOf, ALPHABET };

export async function setStatus(admin, row, status, patch) {
  const { data, error } = await admin.from("student_friendships").update({ ...patch, status, updated_at: new Date().toISOString() }).eq("id", row.id).eq("status", row.status).select("*").maybeSingle();
  if (error) return { error };
  if (!data) return { conflict: true }; // someone else changed it first
  return { row: data };
}

// Read-only parent guard (issue #157). Unlike parentGuard, a child that is missing, malformed or not linked
// to this parent all return the same 404, so a parent cannot probe which child ids exist.
export async function parentReadGuard(childId) {
  if (!friendsOn()) return { err: jerr("friends disabled", 404) };
  const me = await currentUser();
  if (!me || me.profile.role !== "parent") return { err: jerr("parent login required", 401) };
  const notFound = { err: jerr("not found", 404) };
  if (!UUID.test(childId || "")) return notFound;
  const admin = adminClient();
  const { data, error } = await admin.from("parent_child").select("child_id").eq("parent_id", me.profile.id).eq("child_id", childId).maybeSingle();
  if (error) return { err: jerr("could not complete", 500) };
  if (!data) return notFound;
  return { me, admin, parentId: me.profile.id, childId };
}
// Keyset page filter on (created_at desc, id desc). The cursor is a row id; its created_at is read server-side
// from rows that already pass `scope`, so a forged cursor cannot reach another child's data.
export async function cursorFilter(admin, table, scope, cursor) {
  if (!cursor) return { ok: true, filter: "" };
  if (!UUID.test(cursor)) return { ok: false };
  const { data, error } = await scope(admin.from(table).select("id,created_at").eq("id", cursor)).maybeSingle();
  if (error) return { ok: false, error };
  if (!data) return { ok: false };
  const t = `"${data.created_at}"`;
  return { ok: true, filter: `or(created_at.lt.${t},and(created_at.eq.${t},id.lt.${data.id}))` };
}
