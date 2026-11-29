// Admin-only: lift a friends or account suspension. POST { childId, note }. Reversible counterpart of the suspend actions.
import { adminClient, serverAuthEnabled, jerr, jok, readJson } from "@/lib/supabase/server";
import { isAdminRequest } from "@/lib/adminSession";
import { UUID } from "@/lib/studentFriendsServer";
import { reinstateStudent } from "@/lib/friendsModeration";

export const runtime = "nodejs";

export async function POST(request) {
  if (!serverAuthEnabled()) return jerr("server auth disabled", 404);
  if (!isAdminRequest(request)) return jerr("admin login required", 401);
  const b = await readJson(request);
  if (!UUID.test(String(b.childId || ""))) return jerr("bad student", 400);
  const r = await reinstateStudent(adminClient(), { childId: String(b.childId), note: b.note });
  return r.ok ? jok({}) : jerr(r.error, r.status);
}
