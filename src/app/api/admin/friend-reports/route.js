// Admin-only (admin cookie, same as /api/admin/alert-preview): GET /api/admin/friend-reports?offset=0
// Friend reports, open first then decided, newest first, 20 per page. Shows friend names, internal ids, reason and the last mailbox
// items (catalog id + label only). Never selects real names, school, email or phone.
import { adminClient, serverAuthEnabled, jerr, jok } from "@/lib/supabase/server";
import { isAdminRequest } from "@/lib/adminSession";
import { loadSettings, dbErr } from "@/lib/studentFriendsServer";
import { loadModeration, queueItem } from "@/lib/friendsModeration";
import { labelFor } from "@/lib/studentFriendsCatalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PAGE = 20, MSGS = 10;

export async function GET(request) {
  if (!serverAuthEnabled()) return jerr("server auth disabled", 404);
  if (!isAdminRequest(request)) return jerr("admin login required", 401);
  const offset = Math.max(0, Math.min(100000, parseInt(new URL(request.url).searchParams.get("offset") || "0", 10) || 0));
  const admin = adminClient();
  const open = await admin.from("student_social_reports").select("*", { count: "exact" }).eq("status", "open").order("created_at", { ascending: false }).range(offset, offset + PAGE - 1);
  if (open.error) return dbErr(open.error);
  let rows = open.data || [];
  const openCount = open.count || 0;
  if (rows.length < PAGE) {
    const need = PAGE - rows.length;
    const from = Math.max(0, offset - openCount);
    const done = await admin.from("student_social_reports").select("*").neq("status", "open").order("created_at", { ascending: false }).range(from, from + need - 1);
    if (done.error) return dbErr(done.error);
    rows = rows.concat(done.data || []);
  }
  const ids = rows.flatMap((r) => [r.reporter_id, r.subject_child_id]);
  const [names, mods] = await Promise.all([loadSettings(admin, ids), loadModeration(admin, ids)]);
  if (!names.ok) return dbErr(names.error);
  if (!mods.ok) return dbErr(mods.error);
  const items = [];
  for (const r of rows) {
    let messages = [];
    if (r.friendship_id) {
      const m = await admin.from("student_messages").select("id,sender_id,kind,preset_key,created_at").eq("friendship_id", r.friendship_id).order("created_at", { ascending: false }).limit(MSGS);
      if (m.error) return dbErr(m.error);
      messages = (m.data || []).reverse().map((x) => ({ id: x.id, from: x.sender_id === r.reporter_id ? "reporter" : "reported", kind: x.kind, presetKey: x.preset_key, label: labelFor(x.kind, x.preset_key), createdAt: x.created_at, flagged: x.id === r.message_id }));
    }
    const a = await admin.from("student_moderation_audit").select("action,note,created_at").eq("report_id", r.id).order("created_at", { ascending: true }).limit(10);
    if (a.error) return dbErr(a.error);
    const nameOf = (id) => (names.map.get(id) || {}).friend_name || "Friend";
    items.push(queueItem(r, { reporterName: nameOf(r.reporter_id), reportedName: nameOf(r.subject_child_id), mod: mods.map.get(r.subject_child_id), messages, audits: (a.data || []).map((x) => ({ action: x.action, note: x.note, at: x.created_at })) }));
  }
  return jok({ openCount, offset, pageSize: PAGE, reports: items, nextOffset: rows.length === PAGE ? offset + PAGE : null });
}
