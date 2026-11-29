// Parent opt-in for a child's Friends. Default OFF. Enabling needs confirmFriends: true. Disabling takes effect IMMEDIATELY
// (this is not a versioned child setting). Per-friend parent approval defaults ON.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { parentGuard, loadMySettings, burst, dbErr } from "@/lib/studentFriendsServer";
import { cleanFriendName } from "@/lib/studentFriends";

export const runtime = "nodejs";

export async function PUT(request) {
  const b = await readJson(request);
  const g = await parentGuard(String(b.child || "")); if (g.err) return g.err;
  const lim = await burst(g.admin, g.parentId); if (lim) return lim;
  if (typeof b.enabled !== "boolean") return jerr("enabled must be true or false", 400);
  if (b.parentMustApprove != null && typeof b.parentMustApprove !== "boolean") return jerr("bad parentMustApprove", 400);
  const cur = await loadMySettings(g.admin, g.childId);
  if (!cur.ok) return dbErr(cur.error);
  if (b.enabled && !(cur.row && cur.row.enabled) && b.confirmFriends !== true) return jerr("Please confirm you understand how Friends works.", 400);
  const now = new Date().toISOString();
  const row = { child_id: g.childId, enabled: b.enabled, parent_must_approve: b.parentMustApprove == null ? (cur.row ? cur.row.parent_must_approve !== false : true) : b.parentMustApprove, updated_by: g.parentId, updated_at: now };
  if (b.friendName != null && b.friendName !== "") {
    const n = cleanFriendName(b.friendName);
    if (!n.ok) return jerr(n.error, 400);
    row.friend_name = n.value;
  }
  if (b.enabled && !(cur.row && cur.row.friends_consent_at)) row.friends_consent_at = now;
  const up = await g.admin.from("student_social_settings").upsert(row, { onConflict: "child_id" });
  if (up.error) return dbErr(up.error);
  return jok({ enabled: row.enabled, parentMustApprove: row.parent_must_approve });
}
