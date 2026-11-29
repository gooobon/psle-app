// Parent actions on one of the child's friendships: approve / decline a waiting request, remove, block, unblock.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { parentGuard, loadFriendship, loadFriendships, loadSettings, isMember, setStatus, burst, countsFrom, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { transition, capProblem, parentView, PARENT_ACTIONS } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function POST(request) {
  const b = await readJson(request);
  const g = await parentGuard(String(b.child || "")); if (g.err) return g.err;
  const lim = await burst(g.admin, g.parentId); if (lim) return lim;
  const action = String(b.action || "");
  if (!PARENT_ACTIONS.includes(action)) return jerr("bad action", 400);
  const f = await loadFriendship(g.admin, String(b.id || ""));
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.childId)) return jerr("not found", 404);
  const t = transition(f.row, action, { role: "parent", id: g.childId, parentId: g.parentId });
  if (!t.ok) return jerr("that is not possible now", 409);
  if (action === "approve") {
    const mine = await loadFriendships(g.admin, g.childId); if (mine.error) return dbErr(mine.error);
    if (capProblem("accept", countsFrom(mine.rows, g.childId))) return jerr("The friends list is full.", 429);
  }
  const r = await setStatus(g.admin, f.row, t.status, t.patch);
  if (r.error) return dbErr(r.error);
  if (r.conflict) return jerr("that is not possible now", 409);
  const peers = await loadSettings(g.admin, [otherOf(r.row, g.childId)]);
  return jok({ friendship: parentView(r.row, g.childId, peers.ok ? peers.map.get(otherOf(r.row, g.childId)) : null) });
}
