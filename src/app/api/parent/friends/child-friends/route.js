// Parent READ-ONLY view of one linked child's friends and pending requests, newest first (issue #157).
// GET ?child=<uuid>&limit=<1..50>&cursor=<friendship id>. Friend name only; never writes (no lazy expiry update).
import { jok, jerr } from "@/lib/supabase/server";
import { parentReadGuard, loadSettings, loadMySettings, cursorFilter, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { clampLimit, parentFriendView } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const g = await parentReadGuard(sp.get("child") || ""); if (g.err) return g.err;
  const id = g.childId;
  const s = await loadMySettings(g.admin, id); if (!s.ok) return dbErr(s.error);
  const enabled = !!(s.row && s.row.enabled);
  const limit = clampLimit(sp.get("limit"));
  const mine = `or(user_low.eq.${id},user_high.eq.${id})`;
  const cur = await cursorFilter(g.admin, "student_friendships", (q) => q.or(mine), sp.get("cursor") || "");
  if (!cur.ok) return cur.error ? dbErr(cur.error) : jerr("bad cursor", 400);
  const where = cur.filter ? `and(${mine},${cur.filter})` : mine;
  const fr = await g.admin.from("student_friendships").select("id,user_low,user_high,requester_id,addressee_id,status,accepted_at,expires_at,created_at,blocked_by")
    .in("status", ["accepted", "pending_student", "pending_parent"]).or(where)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (fr.error) return dbErr(fr.error);
  const rows = fr.data || [];
  const page = rows.slice(0, limit);
  const peers = await loadSettings(g.admin, page.map((r) => otherOf(r, id))); if (!peers.ok) return dbErr(peers.error);
  const items = page.map((r) => parentFriendView(r, id, peers.map.get(otherOf(r, id))));
  return jok({
    enabled,
    friends: items.filter((i) => i.status === "accepted"),
    pending: items.filter((i) => i.status === "pending_student" || i.status === "pending_parent"),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  });
}
