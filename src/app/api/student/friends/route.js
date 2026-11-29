// The student's Friends page data: own Friend ID + friend name, friends, incoming / outgoing requests. Peers are redacted (friendName only).
import { jerr, jok } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadSettings, loadFriendships, ensureCode, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { formatFriendId, peerView, PENDING } from "@/lib/studentFriends";
import { publicCatalog } from "@/lib/studentFriendsCatalog";

export const runtime = "nodejs";

export async function GET() {
  const g = await studentGuard(); if (g.err) return g.err;
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jok({ enabled: false }); // no Friend ID is created before the parent opts in
  const c = await ensureCode(g.admin, g.id); if (c.error) return dbErr(c.error);
  const f = await loadFriendships(g.admin, g.id); if (f.error) return dbErr(f.error);
  const peers = await loadSettings(g.admin, f.rows.map((r) => otherOf(r, g.id)));
  if (!peers.ok) return dbErr(peers.error);
  // A friend whose parent has turned Friends off is hidden immediately.
  const live = f.rows.filter((r) => { const p = peers.map.get(otherOf(r, g.id)); return p && p.enabled; });
  const view = (r) => peerView(r, g.id, peers.map.get(otherOf(r, g.id)));
  return jok({
    enabled: true, friendId: formatFriendId(c.code), friendName: s.row.friend_name || null,
    friends: live.filter((r) => r.status === "accepted").map(view),
    incoming: live.filter((r) => PENDING.includes(r.status) && r.addressee_id === g.id && r.status === "pending_student").map(view),
    waitingForParent: live.filter((r) => r.status === "pending_parent" && r.addressee_id === g.id).map(view),
    outgoing: live.filter((r) => PENDING.includes(r.status) && r.requester_id === g.id).map(view),
    blocked: f.rows.filter((r) => r.status === "blocked" && r.blocked_by === g.id).map(view),
    catalog: publicCatalog(),
  });
}
