// Server-only: study cards are only sendable when the fact is true in the DB today (SGT). The client never asserts it.
import { sgtDate, resolveDailyTarget, dailyGoalMet } from "@/lib/activity";
import { loadChildSetting } from "@/lib/rewardsServer";
import { clewquestEnabled } from "@/lib/clewquest/config";
import { CARD_SUBJECTS } from "@/lib/studentFriendsCatalog";
import { cleanCardPayload } from "@/lib/studentFriends";
import { sgtDayStart } from "@/lib/studentFriendsServer";

// -> { ok:true, payload } | { ok:false, status, error }
export async function verifyCard(admin, uid, presetKey, rawPayload) {
  const today = sgtDate();
  const no = { ok: false, status: 409, error: "That card is not earned yet today." };
  const down = { ok: false, status: 503, error: "temporarily unavailable" };
  if (presetKey === "card_finished_target") {
    const payload = cleanCardPayload(rawPayload, CARD_SUBJECTS);
    if (!payload.subject) return { ok: false, status: 400, error: "Choose English or Chinese." };
    const [act, set] = await Promise.all([
      admin.from("daily_activity").select("sets_completed").eq("user_id", uid).eq("date", today).eq("subject", payload.subject).maybeSingle(),
      loadChildSetting(admin, uid, today),
    ]);
    if (act.error || !set.ok) return down;
    const target = resolveDailyTarget(set.setting && set.setting.dailyTarget)[payload.subject];
    return dailyGoalMet(act.data ? act.data.sets_completed : 0, target) ? { ok: true, payload } : no;
  }
  if (presetKey === "card_did_homework") {
    const { data, error } = await admin.from("parent_homework").select("solved_at").eq("child_id", uid).eq("assigned_for", today);
    if (error) return down;
    return (data || []).length > 0 && (data || []).every((r) => !!r.solved_at) ? { ok: true, payload: {} } : no;
  }
  if (presetKey === "card_earned_thread") {
    if (!clewquestEnabled()) return no;
    const { data, error } = await admin.from("clewquest_thread_ledger").select("id").eq("user_id", uid).gte("created_at", sgtDayStart(today)).limit(1);
    if (error) return down;
    return data && data.length ? { ok: true, payload: {} } : no;
  }
  return { ok: false, status: 400, error: "unknown card" };
}
