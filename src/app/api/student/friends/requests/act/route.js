// Act on a request: addressee accept / decline, requester cancel. If the addressee's parent must approve, accept becomes pending_parent.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadFriendship, loadFriendships, loadSettings, isMember, setStatus, burst, countsFrom, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { transition, capProblem, peerView, STUDENT_REQUEST_ACTIONS } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const action = String(body.action || "");
  if (!STUDENT_REQUEST_ACTIONS.includes(action)) return jerr("bad action", 400);
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const f = await loadFriendship(g.admin, String(body.id || ""));
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.id)) return jerr("not found", 404);
  const t = transition(f.row, action, { role: "student", id: g.id }, { parentMustApprove: s.row.parent_must_approve !== false });
  if (!t.ok) return jerr(t.error === "not_allowed" ? "that is not possible now" : "not found", t.error === "not_allowed" ? 409 : 404);
  if (action === "accept") {
    const mine = await loadFriendships(g.admin, g.id); if (mine.error) return dbErr(mine.error);
    if (capProblem("accept", countsFrom(mine.rows, g.id))) return jerr("Your friends list is full.", 429);
  }
  const r = await setStatus(g.admin, f.row, t.status, t.patch);
  if (r.error) return dbErr(r.error);
  if (r.conflict) return jerr("that is not possible now", 409);
  const peers = await loadSettings(g.admin, [otherOf(r.row, g.id)]);
  return jok({ request: peerView(r.row, g.id, peers.ok ? peers.map.get(otherOf(r.row, g.id)) : null) });
}
