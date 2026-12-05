// Picture-code login lockout: an in-memory first layer (lib/rateLimit.js, fast, per instance) in front of a DURABLE layer in
// Supabase (clewquest_login_attempts / clewquest_login_ip_users via the clewquest_login_* functions), shared by every
// serverless instance.
// Username: every attempt is counted ATOMICALLY BEFORE the sign-in (clewquest_login_try), so parallel requests cannot all
// pass a check; 5 attempts per 15 min, the 6th is refused and locks 15 min; a success clears the counter.
// IP (keyed hash only): more than ipMax DISTINCT usernames failing from one IP in the window locks that IP.
// Any error from the durable store is reported as { error: true } and the caller must fail closed (503).
// Server-only. Pure of Next/Supabase imports so it can be self-tested with a mock client (admin only needs .rpc(name, args)).
import { CLEWQUEST } from "./config.js";

const norm = (u) => String(u).trim().toLowerCase();
export const memKey = (u) => `cqpl:${norm(u)}`;

// memory = { hit(key, {max, windowMs}) -> boolean (counts; false = over the limit), clear(key) }
export function createLoginGuard({ memory, cfg = CLEWQUEST.lockout }) {
  const memLim = { max: cfg.max, windowMs: cfg.windowMs };
  const winSecs = Math.round(cfg.windowMs / 1000), lockSecs = Math.round((cfg.lockMs || cfg.windowMs) / 1000);
  return {
    // BEFORE the sign-in. -> { locked: boolean } or { error: true }
    async begin(admin, username, ipHash) {
      if (!memory.hit(memKey(username), memLim)) return { locked: true };
      // IP status and the atomic username count are independent: one round trip. The count is still made BEFORE the sign-in.
      const [ip, u] = await Promise.all([
        admin.rpc("clewquest_login_status", { p_scope: "ip", p_key: String(ipHash) }),
        admin.rpc("clewquest_login_try", { p_scope: "user", p_key: norm(username), p_max: cfg.max, p_window_secs: winSecs, p_lock_secs: lockSecs }),
      ]);
      if (ip.error) return { error: true };
      if (u.error || typeof u.data !== "boolean") return { error: true };
      if (ip.data) return { locked: true };
      return { locked: u.data === false };
    },
    // AFTER a failed sign-in: record the username against the IP (distinct-username cap). -> { error: boolean }
    async fail(admin, username, ipHash) {
      const r = await admin.rpc("clewquest_login_ip_fail", { p_ip: String(ipHash), p_user: norm(username), p_max: cfg.ipMax, p_window_secs: winSecs, p_lock_secs: lockSecs });
      return { error: !!r.error };
    },
    // AFTER a failed sign-in: how many attempts this username has used in the window (includes the one just made). -> { count } | { error: true }
    async count(admin, username) {
      const r = await admin.rpc("clewquest_login_fails", { p_scope: "user", p_key: norm(username), p_window_secs: winSecs });
      return r.error || typeof r.data !== "number" ? { error: true } : { count: r.data };
    },
    max: cfg.max,
    // Success, or a parent resetting the code: clear the username counter and lock (the IP record is left alone).
    async reset(admin, username) {
      memory.clear(memKey(username));
      const r = await admin.rpc("clewquest_login_ok", { p_scope: "user", p_key: norm(username) });
      return { error: !!r.error };
    },
  };
}
