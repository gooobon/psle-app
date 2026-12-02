// Friends moderation engine (issue #158). Takes a Supabase-like `admin` client, so it can be self-tested with a fake. No Next imports.
// Rules: nothing is ever deleted. Suspension = a timestamp flag, reversible (reinstate). Every decision writes an audit row.
// Warnings are catalog notices only (no admin free text reaches a child).

export const ADMIN_ACTIONS = Object.freeze(["dismiss", "warn", "suspend_friends", "suspend_account"]);
export const AUDIT_ACTIONS = Object.freeze([...ADMIN_ACTIONS, "reinstate"]);
export const NOTE_MAX = 500;
export const SUSPENDED_MSG = "This feature is not available for your account right now.";

// Fixed notices a student (and parent) can see. Plain ASCII, no emoji.
export const NOTICES = Object.freeze({
  friends_warning: "A report about your messages was reviewed. Please be kind and follow the Friends rules. Another report may turn Friends off for you.",
});
export const noticeText = (key) => (Object.prototype.hasOwnProperty.call(NOTICES, key) ? NOTICES[key] : "");
export const noticeView = (r) => ({ id: r.id, key: r.notice_key, text: noticeText(r.notice_key), createdAt: r.created_at, read: !!r.read_at });

// Flags from a student_moderation row (or null).
export const accountBlocked = (m) => !!(m && m.account_suspended_at);
export const friendsBlocked = (m) => !!(m && (m.friends_suspended_at || m.account_suspended_at));

const err = (status, error) => ({ ok: false, status, error });
const cleanNote = (n) => String(n == null ? "" : n).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, NOTE_MAX);

export async function loadModeration(admin, ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  if (!list.length) return { ok: true, map: new Map() };
  const { data, error } = await admin.from("student_moderation").select("child_id,friends_suspended_at,account_suspended_at").in("child_id", list);
  if (error) return { ok: false, error };
  return { ok: true, map: new Map((data || []).map((r) => [r.child_id, r])) };
}

// Freeze one friendship thread (called when a report is filed). Best effort for the caller.
export async function freezeFriendship(admin, friendshipId, now = new Date()) {
  if (!friendshipId) return { ok: true };
  const r = await admin.from("student_friendships").update({ frozen_at: now.toISOString() }).eq("id", friendshipId).is("frozen_at", null);
  return r.error ? { ok: false, error: r.error } : { ok: true };
}

// Unfreeze a thread only when no other open report still points at it.
async function unfreezeIfClear(admin, friendshipId) {
  if (!friendshipId) return null;
  const open = await admin.from("student_social_reports").select("id").eq("friendship_id", friendshipId).eq("status", "open").limit(1);
  if (open.error) return open.error;
  if ((open.data || []).length) return null;
  const up = await admin.from("student_friendships").update({ frozen_at: null }).eq("id", friendshipId);
  return up.error || null;
}

async function audit(admin, row, now) {
  const r = await admin.from("student_moderation_audit").insert({ report_id: row.reportId || null, child_id: row.childId, action: row.action, note: row.note, created_at: now.toISOString() });
  return r.error || null;
}

async function setFlags(admin, childId, patch, now) {
  const cur = await admin.from("student_moderation").select("child_id,friends_suspended_at,account_suspended_at").eq("child_id", childId).maybeSingle();
  if (cur.error) return cur.error;
  const row = { child_id: childId, friends_suspended_at: null, account_suspended_at: null, ...(cur.data || {}), ...patch, updated_at: now.toISOString() };
  const w = await admin.from("student_moderation").upsert(row, { onConflict: "child_id" });
  return w.error || null;
}

const RESOLUTION = { dismiss: ["closed", "dismissed"], warn: ["reviewed", "warned"], suspend_friends: ["reviewed", "friends_suspended"], suspend_account: ["reviewed", "account_suspended"] };

// Decide an open report. Returns { ok, status?, error? }.
export async function applyReportAction(admin, { reportId, action, note }, now = new Date()) {
  if (!ADMIN_ACTIONS.includes(action)) return err(400, "bad action");
  const rep = await admin.from("student_social_reports").select("*").eq("id", reportId || "").maybeSingle();
  if (rep.error) return err(500, "could not complete");
  if (!rep.data) return err(404, "report not found");
  if (rep.data.status !== "open") return err(409, "report already decided");
  const [status, resolution] = RESOLUTION[action];
  // Claim first so two admins cannot both act on one report.
  const claim = await admin.from("student_social_reports").update({ status, resolution, reviewed_at: now.toISOString() }).eq("id", rep.data.id).eq("status", "open").select("*").maybeSingle();
  if (claim.error) return err(500, "could not complete");
  if (!claim.data) return err(409, "report already decided");
  const childId = rep.data.subject_child_id;
  let e = null;
  if (action === "warn") {
    const ins = await admin.from("student_notices").insert({ child_id: childId, notice_key: "friends_warning", report_id: rep.data.id, created_at: now.toISOString() });
    e = ins.error;
  } else if (action === "suspend_friends") {
    e = await setFlags(admin, childId, { friends_suspended_at: now.toISOString() }, now);
  } else if (action === "suspend_account") {
    e = await setFlags(admin, childId, { friends_suspended_at: now.toISOString(), account_suspended_at: now.toISOString() }, now);
  }
  // Dismiss and warn end the freeze; suspensions leave the thread frozen (the reinstate action releases it).
  if (!e && (action === "dismiss" || action === "warn")) e = await unfreezeIfClear(admin, rep.data.friendship_id);
  if (e) {
    await admin.from("student_social_reports").update({ status: "open", resolution: null, reviewed_at: null }).eq("id", rep.data.id); // let the admin retry
    return err(500, "could not complete");
  }
  const ae = await audit(admin, { reportId: rep.data.id, childId, action, note: cleanNote(note) }, now);
  if (ae) return err(500, "decision applied but the audit row failed; check the log");
  return { ok: true, status, resolution };
}

// Lift both suspensions for a student and release threads that no open report still holds. Rows are updated, never deleted.
export async function reinstateStudent(admin, { childId, note }, now = new Date()) {
  const cur = await admin.from("student_moderation").select("child_id,friends_suspended_at,account_suspended_at").eq("child_id", childId || "").maybeSingle();
  if (cur.error) return err(500, "could not complete");
  if (!cur.data || (!cur.data.friends_suspended_at && !cur.data.account_suspended_at)) return err(404, "student is not suspended");
  const e = await setFlags(admin, childId, { friends_suspended_at: null, account_suspended_at: null }, now);
  if (e) return err(500, "could not complete");
  for (const col of ["user_low", "user_high"]) {
    const fr = await admin.from("student_friendships").select("id,frozen_at").eq(col, childId);
    if (fr.error) return err(500, "could not complete");
    for (const f of fr.data || []) if (f.frozen_at) { const ue = await unfreezeIfClear(admin, f.id); if (ue) return err(500, "could not complete"); }
  }
  const ae = await audit(admin, { reportId: null, childId, action: "reinstate", note: cleanNote(note) }, now);
  if (ae) return err(500, "student reinstated but the audit row failed; check the log");
  return { ok: true };
}

// Admin queue row. Only friend names and internal ids; never real names, school, email or phone.
export function queueItem(rep, { reporterName, reportedName, mod, messages, audits }) {
  return {
    id: rep.id, status: rep.status, resolution: rep.resolution || null, reason: rep.reason,
    createdAt: rep.created_at, reviewedAt: rep.reviewed_at || null, friendshipId: rep.friendship_id || null,
    reporter: { id: rep.reporter_id, friendName: reporterName },
    reported: { id: rep.subject_child_id, friendName: reportedName, friendsSuspended: !!(mod && mod.friends_suspended_at), accountSuspended: !!(mod && mod.account_suspended_at) },
    messages: messages || [], audit: audits || [],
  };
}
