// ClewQuest: student login with a picture code. Reuses kidEmail() + signInWithPassword like the password login.
// Lockout (lib/clewquest/lockout.js): in-memory first layer (lib/rateLimit.js) + a durable layer in Supabase. The attempt is
// counted ATOMICALLY BEFORE the sign-in, so parallel requests cannot bypass it; any lockout store error fails closed (503).
// Reset on success. Flag off => 404.
import { sessionClient, adminClient, jerr, jok, readJson, publicProfile } from "@/lib/supabase/server";
import { after } from "next/server";
import { loadModeration, accountBlocked, SUSPENDED_MSG } from "@/lib/friendsModeration";
import { missingTable } from "@/lib/studentFriendsServer";
import { readIslandState, finishIslandState } from "@/lib/clewquest/stateServer";
import { startTiming } from "@/lib/supabase/timing";
import { kidEmail, normUsername } from "@/lib/supabase/config";
import { clewquestRoutesOn, notFound } from "@/lib/clewquest/guard";
import { normalizeSequence } from "@/lib/clewquest/pictures";
import { clientIp } from "@/lib/rateLimit";
import { derivePicturePassword, loginGuard, hashIp } from "@/lib/clewquest/pictureServer";
import { runPictureLogin, MSG } from "@/lib/clewquest/pictureLoginFlow";

export const runtime = "nodejs";

export async function POST(request) {
  if (!clewquestRoutesOn()) return notFound();
  const b = await readJson(request);
  const username = normUsername(b.username);
  const seq = normalizeSequence(b.sequence);
  if (!username || !seq) return jerr(MSG.invalid, 401);
  let password;
  try { password = derivePicturePassword(process.env.CLEWQUEST_PICTURE_PEPPER, username, seq); } catch { return jerr("picture sign-in unavailable", 503); }
  const t = startTiming();
  const admin = t.count(adminClient());
  const sb = await sessionClient();
  // Round 1 (inside runPictureLogin): IP status + atomic attempt count. Round 2: sign-in. Round 3: profile, moderation and the island
  // state together (all keyed on the signed-in id). Lockout reset runs after the response. A stage write happens only on a level-up.
  let side = null;
  const r = await runPictureLogin({
    guard: loginGuard, admin, username,
    ipHash: hashIp(process.env.CLEWQUEST_PICTURE_PEPPER, clientIp(request)),
    signIn: async () => { const { data, error } = await sb.auth.signInWithPassword({ email: kidEmail(username), password }); return error || !data?.user ? { error: true } : { user: data.user }; },
    loadProfile: async (id) => {
      const [p, mod, reads] = await Promise.all([admin.from("profiles").select("*").eq("id", id).maybeSingle(), loadModeration(admin, [id]), readIslandState(admin, id)]);
      side = { mod, reads };
      return p.data;
    },
    signOut: () => sb.auth.signOut(),
    defer: (p) => after(() => p),
  });
  if (r.status !== 200) return t.apply(jerr(r.error, r.status)); // never says which picture was wrong
  // Same decision as suspendedCheck(), from the moderation row already read above. Fails closed on a real DB error.
  const susp = !side.mod.ok ? (missingTable(side.mod.error) ? null : { status: 503, msg: "temporarily unavailable" }) : accountBlocked(side.mod.map.get(r.profile.id)) ? { status: 403, msg: SUSPENDED_MSG } : null;
  if (susp) { await sb.auth.signOut(); return t.apply(jerr(susp.msg, susp.status)); } // soft block only: no data is touched
  // The island state rides along so the client skips its second request. If it cannot be built the client falls back to GET /api/clewquest/state.
  let state = null;
  try { const f = await finishIslandState(admin, r.profile.id, side.reads); if (f.ok) state = f.out; } catch {}
  return t.apply(jok({ profile: publicProfile(r.profile, true), ...(state ? { state } : {}) }));
}
