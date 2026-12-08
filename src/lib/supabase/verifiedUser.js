// Verifies the session locally against the public JWKS (asymmetric JWT keys) instead of a round trip to Supabase Auth.
// Any failure (legacy HS256 token, expired, tampered, JWKS unreachable) falls back to getUser(), which is authoritative.
// Revocation-sensitive routes (logout, password change, admin) must keep calling sb.auth.getUser() themselves.
export async function verifiedAuthUser(sb) {
  try {
    if (typeof sb.auth.getClaims === "function") {
      const { data, error } = await sb.auth.getClaims();
      const c = data && data.claims;
      if (!error && c && c.sub && (!c.exp || c.exp * 1000 > Date.now())) {
        return { id: c.sub, email: c.email, role: c.role, app_metadata: c.app_metadata || {}, user_metadata: c.user_metadata || {}, aud: c.aud };
      }
    }
  } catch {}
  const { data } = await sb.auth.getUser();
  return data?.user || null;
}

