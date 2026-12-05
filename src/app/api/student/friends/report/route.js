// Report a friend or one of their messages (rude / stranger / other). Max 10 per SGT day. Freezes the thread; the admin decides (issue #158).
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadFriendship, isMember, burst, dbErr, otherOf, sgtDayStart, UUID } from "@/lib/studentFriendsServer";
import { freezeFriendship } from "@/lib/friendsModeration";
import { capProblem, REPORT_REASONS } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const reason = String(body.reason || "");
  if (!REPORT_REASONS.includes(reason)) return jerr("bad reason", 400);
  const f = await loadFriendship(g.admin, String(body.friendshipId || ""));
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.id)) return jerr("not found", 404);
  let messageId = null;
  if (body.messageId != null && body.messageId !== "") {
    messageId = String(body.messageId);
    if (!UUID.test(messageId)) return jerr("bad message", 400);
    const m = await g.admin.from("student_messages").select("id").eq("id", messageId).eq("friendship_id", f.row.id).maybeSingle();
    if (m.error) return dbErr(m.error);
    if (!m.data) return jerr("not found", 404);
  }
  const n = await g.admin.from("student_social_reports").select("id", { count: "exact", head: true }).eq("reporter_id", g.id).gte("created_at", sgtDayStart());
  if (n.error) return dbErr(n.error);
  if (capProblem("report", { reportsToday: n.count || 0 })) return jerr("You have sent enough reports today.", 429);
  const ins = await g.admin.from("student_social_reports").insert({ reporter_id: g.id, subject_child_id: otherOf(f.row, g.id), friendship_id: f.row.id, message_id: messageId, reason });
  if (ins.error) return dbErr(ins.error);
  await freezeFriendship(g.admin, f.row.id); // no new messages either way until the admin decides (best effort; the report is already stored)
  return jok({});
}
