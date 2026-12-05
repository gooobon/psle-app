// Session restore: returns the logged-in profile (and, for parents, linked children).
import { adminClient, currentUser, serverAuthEnabled, jerr, jok, publicProfile } from "@/lib/supabase/server";

import { startTiming } from "@/lib/supabase/timing";
import { usesPictureCode } from "@/lib/clewquest/pictureFlag";

export const runtime = "nodejs";

export async function GET() {
  if (!serverAuthEnabled()) return jerr("server auth disabled", 404);
  const t = startTiming();
  const me = await currentUser();
  if (!me) return t.apply(jerr("not logged in", 401));
  t.add(2); // currentUser: profile + moderation (one parallel round)
  let children = [];
  if (me.profile.role === "parent") {
    const admin = t.count(adminClient());
    const { data: kids } = await admin.from("parent_child").select("child_id").eq("parent_id", me.profile.id);
    const ids = (kids || []).map(k => k.child_id);
    if (ids.length) { const { data } = await admin.from("profiles").select("*").in("id", ids); children = (data || []).map(publicProfile); }
  }
  return t.apply(jok({ profile: publicProfile(me.profile, me.profile.role === "student" && usesPictureCode(me.user)), children }));
}
