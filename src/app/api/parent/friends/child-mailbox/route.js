// Parent READ-ONLY view of one linked child's mailbox (sent + received), newest first (issue #157).
// GET ?child=<uuid>&limit=<1..50>&cursor=<message id>. Never writes: no read marks, no counters, no hide/delete.
// Shows catalog ids plus catalog label/caption and the friend's redacted friendName only.
import { jok, jerr } from "@/lib/supabase/server";
import { parentReadGuard, loadSettings, loadMySettings, cursorFilter, dbErr, otherOf } from "@/lib/studentFriendsServer";
import { clampLimit, parentMessageView, friendNameOf } from "@/lib/studentFriends";
import { captionFor, labelFor } from "@/lib/studentFriendsCatalog";

export const runtime = "nodejs";

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const g = await parentReadGuard(sp.get("child") || ""); if (g.err) return g.err;
  const id = g.childId;
  const s = await loadMySettings(g.admin, id); if (!s.ok) return dbErr(s.error);
  const enabled = !!(s.row && s.row.enabled);
  const limit = clampLimit(sp.get("limit"));
  const mine = `or(sender_id.eq.${id},recipient_id.eq.${id})`;
  const cur = await cursorFilter(g.admin, "student_messages", (q) => q.or(mine), sp.get("cursor") || "");
  if (!cur.ok) return cur.error ? dbErr(cur.error) : jerr("bad cursor", 400);
  const where = cur.filter ? `and(${mine},${cur.filter})` : mine;
  const ms = await g.admin.from("student_messages").select("id,friendship_id,sender_id,recipient_id,kind,preset_key,payload,read_at,created_at")
    .or(where).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (ms.error) return dbErr(ms.error);
  const rows = ms.data || [];
  const page = rows.slice(0, limit);
  const fids = [...new Set(page.map((m) => m.friendship_id))];
  const names = new Map();
  if (fids.length) {
    const fr = await g.admin.from("student_friendships").select("id,user_low,user_high").in("id", fids);
    if (fr.error) return dbErr(fr.error);
    const peers = await loadSettings(g.admin, (fr.data || []).map((r) => otherOf(r, id))); if (!peers.ok) return dbErr(peers.error);
    (fr.data || []).forEach((r) => names.set(r.id, friendNameOf(peers.map.get(otherOf(r, id)))));
  }
  const messages = page.map((m) => parentMessageView(m, id, names.get(m.friendship_id), labelFor(m.kind, m.preset_key), captionFor(m.kind, m.preset_key, m.payload)));
  return jok({ enabled, messages, nextCursor: rows.length > limit ? page[page.length - 1].id : null });
}
