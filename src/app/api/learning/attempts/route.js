// Append-only attempt log (issue #177). Student reports ANSWERS (first answer and in-session retry); the server grades each one
// from the bank, numbers it (attempt_index across modes and sessions), stores timing + rapid-click flag, and resolves earlier
// wrong_answers rows when a later-session attempt is correct. learning_trials, mastery and rewards are NOT touched.
// NOT gated on NEXT_PUBLIC_ANSWER_TIMING_ENABLED. Flags: NEXT_PUBLIC_SERVER_AUTH + NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED.
// Fail soft: before 20261215000000_learning_records.sql is applied the route answers ok / skipped.
import { adminClient, currentUser, serverAuthEnabled, jerr, jok, readJson } from "@/lib/supabase/server";
import { LEARNING_DASHBOARD } from "@/lib/supabase/config";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { LEARNING_SUBJECTS } from "@/lib/learningServer";
import { itemIndex, resolveSubmitted } from "@/lib/learningGrade";
import { recordAttempts } from "@/lib/attemptsServer";
import { WA1_PRACTICE_SETS } from "@/data/p3/english/wa1_practice";
import { WA1_ZH_PRACTICE } from "@/data/p3/chinese/wa1_practice";
import WA1_ZH_DRILL from "@/data/p3/chinese/wa1_drill";

export const runtime = "nodejs";
const MAX_ITEMS = 300, MAX_BODY = 300_000;
const SETS = { English: () => WA1_PRACTICE_SETS, Chinese: () => [...WA1_ZH_PRACTICE, ...(WA1_ZH_DRILL || [])] };
const resolve = (subject, itemId, setId) => resolveSubmitted(itemIndex(subject, SETS[subject]), itemId, setId);

export async function POST(request) {
  if (!serverAuthEnabled() || !LEARNING_DASHBOARD) return jerr("learning dashboard disabled", 404);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return jerr("payload too large", 413);
  const me = await currentUser();
  if (!me || me.profile.role !== "student") return jerr("student login required", 401);
  if (!rateLimit(`qa:${me.profile.id}:${clientIp(request)}`, { max: 60, windowMs: 60_000 })) return jerr("too many requests", 429);
  const b = await readJson(request);
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length || items.length > MAX_ITEMS) return jerr("bad request", 400);
  const r = await recordAttempts({ admin: adminClient(), studentId: me.profile.id, items, subjects: LEARNING_SUBJECTS, resolve });
  if (r.error) return jerr(r.error, 500);
  return jok(r); // counts only: no per-item verdict, so this is not an answer oracle
}
