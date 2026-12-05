// Rotate the Friend ID (max 3 per SGT day). Existing friendships stay.
import { jerr, jok } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, rotateCode, burst, dbErr } from "@/lib/studentFriendsServer";
import { formatFriendId } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function POST() {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const r = await rotateCode(g.admin, g.id);
  if (r.error) return dbErr(r.error);
  if (r.capped) return jerr("You can change your Friend ID 3 times a day.", 429);
  return jok({ friendId: formatFriendId(r.code) });
}
