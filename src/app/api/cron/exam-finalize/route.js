// Vercel Cron target: hands in mock papers whose time ran out and whose student never came back (issue #179).
// Uses the same finalize code as the student and parent routes. Idempotent (the in_progress claim). Counts only in the response.
// Fails closed without CRON_SECRET.
import { adminClient, serverAuthEnabled, jerr, jok } from "@/lib/supabase/server";
import { MOCK_EXAMS_ENABLED } from "@/lib/supabase/config";
import { finalizeExpiredAttempts, cronAuthorized } from "@/lib/examFinalize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  if (!serverAuthEnabled() || !MOCK_EXAMS_ENABLED) return jerr("mock exams disabled", 404);
  if (!cronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) return jerr("unauthorized", 401);
  return jok({ summary: await finalizeExpiredAttempts(adminClient()) });
}
