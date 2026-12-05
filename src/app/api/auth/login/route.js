// Parent login (real email + password).
import { startTiming } from "@/lib/supabase/timing";
import { sessionClient, adminClient, serverAuthEnabled, jerr, jok, readJson, publicProfile } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request) {
  if (!serverAuthEnabled()) return jerr("server auth disabled", 404);
  const b = await readJson(request);
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (!email || !password) return jerr("invalid credentials", 401);
  const sb = await sessionClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") return jerr("email not confirmed", 401); // owner: Confirm email is ON
  if (error || !data?.user) return jerr("invalid credentials", 401);
  const t = startTiming();
  const admin = t.count(adminClient());
  // Round 2: profile and the child links together (the links are only used when the profile is a parent). Round 3: child profiles.
  const [{ data: profile }, { data: kids }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", data.user.id).maybeSingle(),
    admin.from("parent_child").select("child_id").eq("parent_id", data.user.id),
  ]);
  if (!profile || profile.role !== "parent") { await sb.auth.signOut(); return t.apply(jerr("invalid credentials", 401)); }
  const ids = (kids || []).map(k => k.child_id);
  const { data: cp } = ids.length ? await admin.from("profiles").select("*").in("id", ids) : { data: [] };
  return t.apply(jok({ profile: publicProfile(profile), children: (cp || []).map(publicProfile) }));
}
