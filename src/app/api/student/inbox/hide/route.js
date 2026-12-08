// Soft-hide one message for the caller only. Never deletes; the other side still sees it.
import { jerr, jok, readJson } from "@/lib/supabase/server";
import { studentGuard, burst, dbErr, UUID } from "@/lib/studentFriendsServer";

export const runtime = "nodejs";

export async function POST(request) {
  const g = await studentGuard({ strict: true }); if (g.err) return g.err;
  const b = await burst(g.admin, g.id); if (b) return b;
  const id = String((await readJson(request)).id || "");
  if (!UUID.test(id)) return jerr("bad id", 400);
  const m = await g.admin.from("student_messages").select("id,sender_id,recipient_id").eq("id", id).maybeSingle();
  if (m.error) return dbErr(m.error);
  if (!m.data || (m.data.sender_id !== g.id && m.data.recipient_id !== g.id)) return jerr("not found", 404);
  const col = m.data.sender_id === g.id ? "hidden_by_sender_at" : "hidden_by_recipient_at";
  const up = await g.admin.from("student_messages").update({ [col]: new Date().toISOString() }).eq("id", id);
  if (up.error) return dbErr(up.error);
  return jok({});
}
