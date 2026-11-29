// Friends badge numbers for the student. Fail-soft: until the SQL is applied (or Friends is off for this child) it reports enabled:false.
import { jerr, jok } from "@/lib/supabase/server";
import { studentGuard, loadMySettings, loadFriendships, missingTable } from "@/lib/studentFriendsServer";
import { PENDING } from "@/lib/studentFriends";

export const runtime = "nodejs";
const off = { enabled: false, unread: 0, pendingRequests: 0 };

export async function GET() {
  const g = await studentGuard(); if (g.err) return g.err;
  const s = await loadMySettings(g.admin, g.id);
  if (!s.ok) return missingTable(s.error) ? jok(off) : jerr("could not complete", 500);
  if (!s.row || !s.row.enabled) return jok(off);
  const [f, u] = await Promise.all([
    loadFriendships(g.admin, g.id),
    g.admin.from("student_messages").select("id", { count: "exact", head: true }).eq("recipient_id", g.id).is("read_at", null).is("hidden_by_recipient_at", null),
  ]);
  if (f.error || u.error) return jerr("could not complete", 500);
  return jok({ enabled: true, unread: u.count || 0, pendingRequests: f.rows.filter((r) => PENDING.includes(r.status) && r.addressee_id === g.id).length });
}
