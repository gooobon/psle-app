// Server-only helpers. SUPABASE_SERVICE_ROLE_KEY must never be imported from client code.
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { SERVER_AUTH, kidEmail } from "./config";
import { verifiedAuthUser } from "./verifiedUser";

export function serverAuthEnabled() {
  return SERVER_AUTH && !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

// Cookie-session client (anon key; RLS applies as the logged-in user).
export async function sessionClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {} },
    },
  });
}

// Service-role client: bypasses RLS. Use only after verifying the caller in the route.
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export const noStore = { "Cache-Control": "no-store" };
export const jerr = (error, status) => Response.json({ error }, { status, headers: noStore });
export const jok = (body = {}) => Response.json({ ok: true, ...body }, { headers: noStore });

export async function readJson(request) { try { return (await request.json()) || {}; } catch { return {}; } }

// Returns { user, profile } for a logged-in caller, or null.
// strict: true skips the local JWT check and asks Supabase Auth (getUser), so a revoked session is refused. Use for writes / sensitive actions.
export async function currentUser({ strict = false } = {}) {
  const sb = await sessionClient();
  const user = strict ? (await sb.auth.getUser()).data?.user || null : await verifiedAuthUser(sb);
  if (!user) return null;
  const admin = adminClient();
  // Profile and moderation are independent reads: one round trip, not two. Errors / missing table = not suspended.
  const [{ data: profile }, { data: m, error: modErr }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    admin.from("student_moderation").select("child_id,friends_suspended_at,account_suspended_at").eq("child_id", user.id).maybeSingle(),
  ]);
  if (!profile) return null;
  // Soft account suspension (friends moderation): a suspended student is treated as signed out. Nothing is deleted.
  if (profile.role === "student" && m && m.account_suspended_at) return null;
  // moderation / moderationError are handed on so student Friends routes do not read student_moderation a second time.
  return { user, profile, moderation: m || null, moderationError: modErr || null };
}

// pictureCode (optional, ClewQuest): true only for a student whose server account signs in with a picture code (app_metadata).
export function publicProfile(p, pictureCode) {
  return { id: p.id, role: p.role, username: p.username, name: p.display_name, ...(p.first_name ? { firstName: p.first_name } : {}), ...(p.last_name ? { lastName: p.last_name } : {}), grade: p.grade, school: p.school, ...(pictureCode ? { pictureCode: true } : {}) };
}

// Create student auth user + profile (+ optional parent link). Rolls back the auth user on failure.
// appMetadata (optional, additive): server-only flags set at creation, e.g. ClewQuest's { picture_code: true }.
export { createStudent } from "./createStudent";

// Case-insensitive "is this student display name already used?" (profiles.display_name, role student).
// No DB unique index (an additive index could fail on existing duplicates), so this is checked in the routes. Returns true/false.
export async function displayNameTaken(admin, name) {
  const pat = String(name || "").trim().replace(/[\\%_]/g, "\\$&");
  if (!pat) return false;
  const { data, error } = await admin.from("profiles").select("id").eq("role", "student").ilike("display_name", pat).limit(1);
  if (error) throw new Error("name check failed");
  return !!(data && data.length);
}
