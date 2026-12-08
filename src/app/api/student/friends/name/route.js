// Set the name friends see (2-24 letters / numbers / spaces, deny-list; same rules as the ClewQuest nickname).
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, burst, dbErr } from "@/lib/studentFriendsServer";
import { cleanFriendName } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function PUT(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const n = cleanFriendName(body.friendName);
  if (!n.ok) return jerr(n.error, 400);
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const up = await g.admin.from("student_social_settings").update({ friend_name: n.value, updated_at: new Date().toISOString() }).eq("child_id", g.id);
  if (up.error) return dbErr(up.error);
  return jok({ friendName: n.value });
}
