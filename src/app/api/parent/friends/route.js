// Parent view of a linked child's Friends: opt-in settings, friends and requests (redacted names only), requests waiting for approval.
import { jerr, jok } from "@/lib/supabase/server";
import { parentGuard, loadMySettings, loadSettings, loadFriendships, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { parentView } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function GET(request) {
  const g = await parentGuard(new URL(request.url).searchParams.get("child") || ""); if (g.err) return g.err;
  const s = await loadMySettings(g.admin, g.childId);
  if (!s.ok) return dbErr(s.error);
  const settings = { enabled: !!(s.row && s.row.enabled), parentMustApprove: s.row ? s.row.parent_must_approve !== false : true, friendName: (s.row && s.row.friend_name) || null, consentAt: (s.row && s.row.friends_consent_at) || null };
  const f = await loadFriendships(g.admin, g.childId); if (f.error) return dbErr(f.error);
  const peers = await loadSettings(g.admin, f.rows.map((r) => otherOf(r, g.childId))); if (!peers.ok) return dbErr(peers.error);
  const items = f.rows.map((r) => parentView(r, g.childId, peers.map.get(otherOf(r, g.childId))));
  return jok({ settings, awaitingApproval: items.filter((i) => i.needsApproval), friendships: items });
}
