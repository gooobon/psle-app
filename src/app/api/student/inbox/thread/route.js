// One friend's messages (oldest first, newest 100). Messages addressed to the caller that are shown are marked read.
import { after } from "next/server";
import { jerr, jok } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadSettings, loadFriendship, isMember, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { captionFor } from "@/lib/studentFriendsCatalog";
import { messageView, peerView } from "@/lib/studentFriends";
import { loadModeration, friendsBlocked } from "@/lib/friendsModeration";

export const runtime = "nodejs";

export async function GET(request) {
  const g = await studentGuard(); if (g.err) return g.err;
  const done = (res) => g.t.apply(res);
  const fid = new URL(request.url).searchParams.get("id") || "";
  // Round 1 (guard): profile + moderation. Round 2: my settings + the friendship. Round 3: peer settings, peer moderation and
  // messages together. The messages query is scoped to this caller (recipient or sender), so reading it early leaks nothing.
  const [s, f] = await Promise.all([loadMySettings(g.admin, g.id), loadFriendship(g.admin, fid)]);
  if (!s.ok) return done(dbErr(s.error));
  if (!s.row || !s.row.enabled) return done(jerr("friends are off", 403));
  if (f.error) return done(dbErr(f.error));
  if (!isMember(f.row, g.id) || f.row.status !== "accepted") return done(jerr("not found", 404));
  const peerId = otherOf(f.row, g.id);
  const [ps, pm, ms] = await Promise.all([
    loadSettings(g.admin, [peerId]),
    loadModeration(g.admin, [peerId]),
    g.admin.from("student_messages").select("*").eq("friendship_id", f.row.id)
      .or(`and(recipient_id.eq.${g.id},hidden_by_recipient_at.is.null),and(sender_id.eq.${g.id},hidden_by_sender_at.is.null)`)
      .order("created_at", { ascending: false }).limit(100),
  ]);
  if (!ps.ok) return done(dbErr(ps.error));
  if (!ps.map.get(peerId) || !ps.map.get(peerId).enabled) return done(jerr("not found", 404));
  const suspended = pm.ok && friendsBlocked(pm.map.get(peerId));
  if (ms.error) return done(dbErr(ms.error));
  const rows = (ms.data || []).reverse();
  const unread = rows.filter((m) => m.recipient_id === g.id && !m.read_at).map((m) => m.id);
  if (unread.length) {
    const now = new Date().toISOString();
    // Mark read AFTER the response is sent: the student does not wait for the write. The rows below already show read_at.
    after(async () => { try { await g.admin.from("student_messages").update({ read_at: now }).in("id", unread).is("read_at", null); } catch {} });
    rows.forEach((m) => { if (unread.includes(m.id)) m.read_at = now; });
  }
  return done(jok({ friendship: { ...peerView(f.row, g.id, ps.map.get(peerId)), frozen: !!f.row.frozen_at || suspended }, messages: rows.map((m) => messageView(m, g.id, captionFor(m.kind, m.preset_key, m.payload))) }));
}
