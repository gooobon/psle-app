// One friend's messages (oldest first, newest 100). Messages addressed to the caller that are shown are marked read.
import { jerr, jok } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadSettings, loadFriendship, isMember, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { captionFor } from "@/lib/studentFriendsCatalog";
import { messageView, peerView } from "@/lib/studentFriends";
import { loadModeration, friendsBlocked } from "@/lib/friendsModeration";

export const runtime = "nodejs";

export async function GET(request) {
  const g = await studentGuard(); if (g.err) return g.err;
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const f = await loadFriendship(g.admin, new URL(request.url).searchParams.get("id") || "");
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.id) || f.row.status !== "accepted") return jerr("not found", 404);
  const peerId = otherOf(f.row, g.id);
  const ps = await loadSettings(g.admin, [peerId]); if (!ps.ok) return dbErr(ps.error);
  if (!ps.map.get(peerId) || !ps.map.get(peerId).enabled) return jerr("not found", 404);
  const pm = await loadModeration(g.admin, [peerId]);
  const suspended = pm.ok && friendsBlocked(pm.map.get(peerId));
  const ms = await g.admin.from("student_messages").select("*").eq("friendship_id", f.row.id)
    .or(`and(recipient_id.eq.${g.id},hidden_by_recipient_at.is.null),and(sender_id.eq.${g.id},hidden_by_sender_at.is.null)`)
    .order("created_at", { ascending: false }).limit(100);
  if (ms.error) return dbErr(ms.error);
  const rows = (ms.data || []).reverse();
  const unread = rows.filter((m) => m.recipient_id === g.id && !m.read_at).map((m) => m.id);
  if (unread.length) {
    const now = new Date().toISOString();
    await g.admin.from("student_messages").update({ read_at: now }).in("id", unread).is("read_at", null);
    rows.forEach((m) => { if (unread.includes(m.id)) m.read_at = now; });
  }
  return jok({ friendship: { ...peerView(f.row, g.id, ps.map.get(peerId)), frozen: !!f.row.frozen_at || suspended }, messages: rows.map((m) => messageView(m, g.id, captionFor(m.kind, m.preset_key, m.payload))) });
}
