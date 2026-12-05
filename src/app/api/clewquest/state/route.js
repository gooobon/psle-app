// ClewQuest: the student's character, lifetime thread (per subject + total) and stage. Flag off => 404.
import { adminClient, currentUser, jerr, jok } from "@/lib/supabase/server";
import { clewquestRoutesOn, notFound } from "@/lib/clewquest/guard";
import { groupThreadsByDay } from "@/lib/clewquest/logic";
import { loadIslandState } from "@/lib/clewquest/stateServer";
import { startTiming } from "@/lib/supabase/timing";

export const runtime = "nodejs";

export async function GET(req) {
  if (!clewquestRoutesOn()) return notFound();
  const me = await currentUser();
  if (!me || me.profile.role !== "student") return jerr("student login required", 401);
  const t = startTiming();
  const admin = t.count(adminClient()), id = me.profile.id;
  const r = await loadIslandState(admin, id);
  if (!r.ok) return t.apply(jerr("could not load", 500));
  const out = r.out;
  if (new URL(req.url).searchParams.get("history") === "1") {
    const hist = await admin.from("clewquest_thread_ledger").select("amount,subject,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(500);
    out.threadHistory = hist.error ? [] : groupThreadsByDay(hist.data || []).slice(0, 30);
  }
  return t.apply(jok(out));
}
