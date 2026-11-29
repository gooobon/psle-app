// Admin-only: decide an open report. POST { reportId, action: dismiss | warn | suspend_friends | suspend_account, note }.
// Soft only: sets flags / writes a catalog notice / writes an audit row. Nothing is deleted.
import { adminClient, serverAuthEnabled, jerr, jok, readJson } from "@/lib/supabase/server";
import { isAdminRequest } from "@/lib/adminSession";
import { UUID } from "@/lib/studentFriendsServer";
import { applyReportAction } from "@/lib/friendsModeration";

export const runtime = "nodejs";

export async function POST(request) {
  if (!serverAuthEnabled()) return jerr("server auth disabled", 404);
  if (!isAdminRequest(request)) return jerr("admin login required", 401);
  const b = await readJson(request);
  if (!UUID.test(String(b.reportId || ""))) return jerr("bad report", 400);
  const r = await applyReportAction(adminClient(), { reportId: String(b.reportId), action: String(b.action || ""), note: b.note });
  return r.ok ? jok({ status: r.status, resolution: r.resolution }) : jerr(r.error, r.status);
}
