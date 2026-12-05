// Mailbox. GET: one entry per friend (last item + unread count). POST: send a catalog item { friendshipId, kind, presetKey, payload? }.
// Only kind + preset_key (and a validated card payload) are stored; the caption always comes from the catalog.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadSettings, loadFriendships, loadFriendship, isMember, burst, dbErr, missingTable, otherOf, sgtDayStart } from "@/lib/studentFriendsServer";
import { verifyCard } from "@/lib/studentFriendsCards";
import { lookupPreset, captionFor } from "@/lib/studentFriendsCatalog";
import { loadModeration, friendsBlocked, noticeView } from "@/lib/friendsModeration";
import { capProblem, canMessage, peerView, messageView } from "@/lib/studentFriends";

export const runtime = "nodejs";
const visibleTo = (id) => `and(recipient_id.eq.${id},hidden_by_recipient_at.is.null),and(sender_id.eq.${id},hidden_by_sender_at.is.null)`;

// Fixed catalog notices (for example a warning). Fail-soft: until the SQL is applied there are none.
async function loadNotices(admin, id) {
  const r = await admin.from("student_notices").select("id,notice_key,created_at,read_at").eq("child_id", id).order("created_at", { ascending: false }).limit(10);
  return r.error ? [] : (r.data || []).map(noticeView).filter((n) => n.text);
}

export async function GET() {
  const g = await studentGuard(); if (g.err) return g.err;
  const done = (res) => g.t.apply(res);
  // Round 1 (guard): profile + moderation. Round 2: notices, my settings, friendships. Round 3: peer settings, peer moderation and
  // messages together (messages are read for every accepted friend and filtered to live peers in memory).
  const [notices, s, f] = await Promise.all([loadNotices(g.admin, g.id), loadMySettings(g.admin, g.id), loadFriendships(g.admin, g.id)]);
  if (!s.ok) return done(dbErr(s.error));
  if (!s.row || !s.row.enabled) return done(jok({ enabled: false, threads: [], notices }));
  if (f.error) return done(dbErr(f.error));
  const friends = f.rows.filter((r) => r.status === "accepted");
  if (!friends.length) return done(jok({ enabled: true, threads: [], notices }));
  const peerIds = friends.map((r) => otherOf(r, g.id));
  const [peers, pm, ms] = await Promise.all([
    loadSettings(g.admin, peerIds),
    loadModeration(g.admin, peerIds),
    g.admin.from("student_messages").select("*").in("friendship_id", friends.map((r) => r.id)).or(visibleTo(g.id)).order("created_at", { ascending: false }).limit(500),
  ]);
  if (!peers.ok) return done(dbErr(peers.error));
  const live = friends.filter((r) => { const p = peers.map.get(otherOf(r, g.id)); return p && p.enabled; });
  if (!live.length) return done(jok({ enabled: true, threads: [], notices }));
  if (ms.error) return done(dbErr(ms.error));
  const threads = live.map((r) => {
    const mine = (ms.data || []).filter((m) => m.friendship_id === r.id);
    const last = mine[0];
    return {
      ...peerView(r, g.id, peers.map.get(otherOf(r, g.id))),
      frozen: !!r.frozen_at || (pm.ok && friendsBlocked(pm.map.get(otherOf(r, g.id)))),
      unread: mine.filter((m) => m.recipient_id === g.id && !m.read_at).length,
      last: last ? messageView(last, g.id, captionFor(last.kind, last.preset_key, last.payload)) : null,
    };
  }).sort((a, b) => String((b.last && b.last.createdAt) || "").localeCompare(String((a.last && a.last.createdAt) || "")));
  return done(jok({ enabled: true, threads, notices }));
}

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const body = await readJson(request);
  const kind = String(body.kind || ""), key = String(body.presetKey || "");
  const preset = lookupPreset(kind, key);
  if (!preset) return jerr("That item is not available.", 400);
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return dbErr(s.error);
  if (!s.row || !s.row.enabled) return jerr("friends are off", 403);
  const f = await loadFriendship(g.admin, String(body.friendshipId || ""));
  if (f.error) return dbErr(f.error);
  if (!isMember(f.row, g.id)) return jerr("not found", 404);
  const peerId = otherOf(f.row, g.id);
  const ps = await loadSettings(g.admin, [peerId]); if (!ps.ok) return dbErr(ps.error);
  const peer = ps.map.get(peerId);
  const pm = await loadModeration(g.admin, [peerId]);
  if (!pm.ok && !missingTable(pm.error)) return dbErr(pm.error);
  const suspended = pm.ok && friendsBlocked(pm.map.get(peerId));
  // frozen_at: a report is waiting for the admin; suspended peer: existing friendships are frozen.
  if (!canMessage(f.row) || f.row.frozen_at || suspended || !peer || !peer.enabled) return jerr("You cannot send to this friend now.", 409);
  const day = sgtDayStart();
  const [all, one] = await Promise.all([
    g.admin.from("student_messages").select("id", { count: "exact", head: true }).eq("sender_id", g.id).gte("created_at", day),
    g.admin.from("student_messages").select("id", { count: "exact", head: true }).eq("sender_id", g.id).eq("friendship_id", f.row.id).gte("created_at", day),
  ]);
  if (all.error || one.error) return dbErr(all.error || one.error);
  const why = capProblem("message", { msgToday: all.count || 0, msgToFriendToday: one.count || 0 });
  if (why) return jerr("You have sent enough messages today. Try tomorrow.", 429);
  let payload = {};
  if (preset.kind === "card") {
    const v = await verifyCard(g.admin, g.id, key, body.payload);
    if (!v.ok) return jerr(v.error, v.status);
    payload = v.payload;
  }
  const ins = await g.admin.from("student_messages").insert({ friendship_id: f.row.id, sender_id: g.id, recipient_id: peerId, kind, preset_key: key, payload }).select("*").single();
  if (ins.error) return dbErr(ins.error);
  return jok({ message: messageView(ins.data, g.id, captionFor(kind, key, payload)) });
}
