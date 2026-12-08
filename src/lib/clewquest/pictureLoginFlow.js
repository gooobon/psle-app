// Server-only: the picture-code login decision, free of Next/Supabase imports so the self-test can drive it with mocks.
// Order: count the attempt atomically (guard.begin) -> sign in -> on failure record it (guard.fail) -> on success reset.
// Fails CLOSED: any lockout store error is 503, never 401. One generic 401 message for every wrong code / unknown user.
export const MSG = {
  unavailable: "sign-in temporarily unavailable",
  locked: "Ask a parent to help you sign in",
  invalid: "invalid credentials",
};

// deps: { guard, admin, username, ipHash, signIn(): Promise<{ user } | { error }>, loadProfile(id), signOut(), defer?(promise) }
// defer (optional): the counter reset is started at once (the in-memory layer clears synchronously) but its database write is
// handed to defer() so the response is not held up. Without defer the reset is awaited.
// -> { status, error? , profile? }
export async function runPictureLogin({ guard, admin, username, ipHash, signIn, loadProfile, signOut, defer }) {
  const g = await guard.begin(admin, username, ipHash);
  if (g.error) return { status: 503, error: MSG.unavailable };
  if (g.locked) return { status: 429, error: MSG.locked };
  const failed = async () => {
    const f = await guard.fail(admin, username, ipHash);
    if (f.error) return { status: 503, error: MSG.unavailable };
    // The max-th wrong code already shows the locked message (the next attempt would be refused). A count error is not fatal here.
    const c = guard.count ? await guard.count(admin, username) : { error: true };
    if (!c.error && c.count >= guard.max) return { status: 429, error: MSG.locked };
    return { status: 401, error: MSG.invalid };
  };
  const s = await signIn();
  if (!s || s.error || !s.user) return failed();
  const profile = await loadProfile(s.user.id);
  if (!profile || profile.role !== "student") { await signOut(); return failed(); }
  const reset = guard.reset(admin, username).catch(() => ({ error: true })); // a failed reset only leaves the counter as is; the child is already signed in
  if (defer) defer(reset); else await reset;
  return { status: 200, profile };
}
