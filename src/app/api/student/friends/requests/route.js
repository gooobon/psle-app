// Send a friend request by Friend ID. Every failure (miss, self, blocked, disabled, already linked, peer full) gives the SAME generic reply,
// so this is not a way to find out who exists. Misses are counted durably: 5 in 15 minutes locks lookups.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadFriendships, loadSettings, lookupLocked, lookupMiss, burst, countsFrom, dbErr, missingTable, GENERIC_ID_MSG, pairOrder } from "@/lib/studentFriendsServer";
import { loadModeration, friendsBlocked } from "@/lib/friendsModeration";
import { normalizeFriendId, capProblem, expiresAtFor, peerView, REOPENABLE, CAPS, PENDING } from "@/lib/studentFriends";

export const runtime = "nodejs";
const generic = () => jerr(GENERIC_ID_MSG, 400);
const CAP_MSG = { daily_requests: "You have sent enough requests today. Try tomorrow.", pending_out: "You have too many waiting requests.", friends_full: "Your friends list is full." };

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const lock = await lookupLocked(g.admin, g.id);
  if (lock.error) return jerr("temporarily unavailable", 503);
  if (lock.locked) return jerr("too many tries, try again later", 429);
  const norm = normalizeFriendId(body.friendId);
  const miss = async () => { const ok = await lookupMiss(g.admin, g.id); return ok ? generic() : jerr("temporarily unavailable", 503); };
  if (!norm) return miss();
  const code = await g.admin.from("student_friend_codes").select("child_id").eq("code_norm", norm).maybeSingle();
  if (code.error) return dbErr(code.error);
  const target = code.data && code.data.child_id;
  if (!target) return miss();
  if (target === g.id) return generic();
  const peer = await loadSettings(g.admin, [target]);
  if (!peer.ok) return dbErr(peer.error);
  const ps = peer.map.get(target);
  if (!ps || !ps.enabled) return miss();
  const tm = await loadModeration(g.admin, [target]);
  if (!tm.ok && !missingTable(tm.error)) return dbErr(tm.error);
  if (tm.ok && friendsBlocked(tm.map.get(target))) return miss();

  const mine = await loadFriendships(g.admin, g.id); if (mine.error) return dbErr(mine.error);
  const why = capProblem("request", countsFrom(mine.rows, g.id));
  if (why) return jerr(CAP_MSG[why] || "limit reached", 429);
  const theirs = await loadFriendships(g.admin, target); if (theirs.error) return dbErr(theirs.error);
  if (capProblem("incoming", countsFrom(theirs.rows, target))) return generic();

  const pair = pairOrder(g.id, target);
  const existing = mine.rows.find((r) => r.user_low === pair.user_low && r.user_high === pair.user_high);
  const now = new Date();
  const fresh = { requester_id: g.id, addressee_id: target, status: "pending_student", expires_at: expiresAtFor(now), parent_approved_at: null, parent_decided_at: null, parent_decided_by: null, accepted_at: null, removed_at: null, blocked_by: null, blocked_at: null };
  let row;
  if (existing) {
    if (!REOPENABLE.includes(existing.status)) return generic(); // blocked, pending or already friends
    const up = await g.admin.from("student_friendships").update({ ...fresh, created_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", existing.id).eq("status", existing.status).select("*").maybeSingle();
    if (up.error) return dbErr(up.error);
    if (!up.data) return generic();
    row = up.data;
  } else {
    const ins = await g.admin.from("student_friendships").insert({ ...pair, ...fresh }).select("*").single();
    if (ins.error) return ins.error.code === "23505" ? generic() : dbErr(ins.error);
    row = ins.data;
  }
  await g.admin.rpc("clewquest_login_ok", { p_scope: "user", p_key: `friendlookup:${g.id}` }); // best effort
  return jok({ request: peerView(row, g.id, ps) });
}
