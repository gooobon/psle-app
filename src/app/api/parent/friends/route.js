// Parent view of a linked child's Friends: opt-in settings, friends and requests (redacted names only), requests waiting for approval.
import { jerr, jok } from "@/lib/supabase/server";
import { parentGuard, loadMySettings, loadSettings, loadFriendships, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { parentView } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function GET(request) {
  // Round 1: currentUser (profile + moderation). Round 2: parent link check, my settings and friendships together.
  // Round 3: peer settings (needs the friendship rows). Peer settings cannot be joined without new SQL.
  const child = new URL(request.url).searchParams.get("child") || "";
  const g = await parentGuard(child, (admin) => Promise.all([loadMySettings(admin, child), loadFriendships(admin, child)]));
  if (g.err) return g.err;
  const { t, admin } = g;
  const [s, f] = g.extra;
  if (!s.ok) return t.apply(dbErr(s.error));
  const settings = { enabled: !!(s.row && s.row.enabled), parentMustApprove: s.row ? s.row.parent_must_approve !== false : true, friendName: (s.row && s.row.friend_name) || null, consentAt: (s.row && s.row.friends_consent_at) || null };
  if (f.error) return t.apply(dbErr(f.error));
  const peers = await loadSettings(admin, f.rows.map((r) => otherOf(r, g.childId))); if (!peers.ok) return t.apply(dbErr(peers.error));
  const items = f.rows.map((r) => parentView(r, g.childId, peers.map.get(otherOf(r, g.childId))));
  return t.apply(jok({ settings, awaitingApproval: items.filter((i) => i.needsApproval), friendships: items }));
}
