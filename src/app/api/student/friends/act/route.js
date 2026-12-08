// Student actions on a friendship: remove, block, unblock (only the blocker can unblock; it returns to "removed", not to friends).
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadFriendship, loadSettings, isMember, setStatus, burst, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { transition, peerView, STUDENT_FRIEND_ACTIONS } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const action = String(body.action || "");
  if (!STUDENT_FRIEND_ACTIONS.includes(action)) return jerr("bad action", 400);
  const f = await loadFriendship(g.admin, String(body.id || ""));
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.id)) return jerr("not found", 404);
  const t = transition(f.row, action, { role: "student", id: g.id });
  if (!t.ok) return jerr("that is not possible now", 409);
  const r = await setStatus(g.admin, f.row, t.status, t.patch);
  if (r.error) return dbErr(r.error);
  if (r.conflict) return jerr("that is not possible now", 409);
  const peers = await loadSettings(g.admin, [otherOf(r.row, g.id)]);
  return jok({ friendship: peerView(r.row, g.id, peers.ok ? peers.map.get(otherOf(r.row, g.id)) : null) });
}
