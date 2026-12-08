// Practice session start/end log (issues #128, #177). Service role only; the student id comes from the login, never the body.
// Flags: NEXT_PUBLIC_SERVER_AUTH + NEXT_PUBLIC_LEARNING_DASHBOARD_ENABLED. No longer gated on NEXT_PUBLIC_ANSWER_TIMING_ENABLED (#177).
// Fail soft: if practice_sessions does not exist yet, answer ok:true / skipped so the client never shows an error.
// sendBeacon / keepalive on pagehide reach this route too, so the body may arrive as text/plain.
import { adminClient, currentUser, serverAuthEnabled, jerr, jok } from "@/lib/supabase/server";
import { LEARNING_DASHBOARD } from "@/lib/supabase/config";
import { rateLimit, clientIp } from "@/lib/rateLimit";
import { saveSession } from "@/lib/attemptsServer";

export const runtime = "nodejs";

export async function POST(request) {
  if (!serverAuthEnabled() || !LEARNING_DASHBOARD) return jerr("disabled", 404);
  const me = await currentUser();
  if (!me || me.profile.role !== "student") return jerr("student login required", 401);
  if (!rateLimit(`ps:${me.profile.id}:${clientIp(request)}`, { max: 60, windowMs: 60_000 })) return jerr("too many requests", 429);
  let body = {}; try { body = JSON.parse(await request.text()); } catch { /* bad body -> 400 below */ }
  const r = await saveSession({ admin: adminClient(), studentId: me.profile.id, body });
  if (r.error) return jerr(r.error, r.status || 500);
  return jok(r.skipped ? { skipped: true } : { ok: true });
}
