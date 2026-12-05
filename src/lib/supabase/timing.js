// Server-Timing for API routes: total handler time plus how many Supabase calls (from/rpc) the route made.
// Usage: const t = startTiming(); const admin = t.count(adminClient()); ... return t.apply(jok(...)).
// Counts calls only; parallel calls in one Promise.all are one round trip but still count individually.
export function startTiming() {
  const t0 = Date.now();
  let n = 0;
  return {
    count(client) {
      return new Proxy(client, {
        get(o, p) {
          const v = o[p];
          if ((p === "from" || p === "rpc") && typeof v === "function") return (...a) => { n++; return v.apply(o, a); };
          return typeof v === "function" ? v.bind(o) : v;
        },
      });
    },
    add(k) { n += k; },
    header() { return `app;dur=${Date.now() - t0}, db;desc="calls ${n}"`; },
    apply(res) { try { res.headers.set("Server-Timing", this.header()); } catch {} return res; },
  };
}
