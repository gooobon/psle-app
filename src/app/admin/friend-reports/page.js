"use client";
// Minimal admin-only review page (issue #158). Not linked from any student or parent screen. Protected by the admin cookie on every API call.
import { useCallback, useEffect, useState } from "react";

const ACTIONS = [
  ["dismiss", "Dismiss"], ["warn", "Warn"], ["suspend_friends", "Suspend friends"], ["suspend_account", "Suspend account"],
];
const box = { border: "1px solid #999", padding: 12, margin: "12px 0" };

export default function AdminFriendReports() {
  const [authed, setAuthed] = useState(null);
  const [pw, setPw] = useState("");
  const [data, setData] = useState(null);
  const [offset, setOffset] = useState(0);
  const [notes, setNotes] = useState({});
  const [msg, setMsg] = useState("");

  const load = useCallback(async (off) => {
    const r = await fetch(`/api/admin/friend-reports?offset=${off}`, { cache: "no-store" });
    if (r.status === 401) { setAuthed(false); return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || "Could not load."); return; }
    setAuthed(true); setData(j); setOffset(off); setMsg("");
  }, []);
  useEffect(() => { load(0); }, [load]);

  async function login(e) {
    e.preventDefault();
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    setPw("");
    if (r.ok) load(0); else setMsg("Login failed.");
  }
  async function post(url, body) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Done." : (j.error || "Failed."));
    load(offset);
  }
  const act = (rep, action) => {
    if ((action === "suspend_account" || action === "suspend_friends") && !window.confirm("Suspend this student? You can reinstate later.")) return;
    post("/api/admin/friend-reports/act", { reportId: rep.id, action, note: notes[rep.id] || "" });
  };

  if (authed === null) return <main style={{ padding: 16 }}>Loading...</main>;
  if (!authed) return (
    <main style={{ padding: 16, maxWidth: 360 }}>
      <h1>Admin login</h1>
      <form onSubmit={login}>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" style={{ display: "block", width: "100%", marginBottom: 8 }} />
        <button type="submit">Log in</button>
      </form>
      <p>{msg}</p>
    </main>
  );
  return (
    <main style={{ padding: 16, maxWidth: 820, fontFamily: "sans-serif" }}>
      <h1>Friend reports</h1>
      <p>Open reports: {data ? data.openCount : 0}. {msg}</p>
      {(data ? data.reports : []).map((rep) => (
        <section key={rep.id} style={box}>
          <div><b>{rep.status.toUpperCase()}</b>{rep.resolution ? ` (${rep.resolution})` : ""} - reason: {rep.reason} - {new Date(rep.createdAt).toLocaleString()}</div>
          <div>Reporter: {rep.reporter.friendName} ({rep.reporter.id})</div>
          <div>Reported: {rep.reported.friendName} ({rep.reported.id}){rep.reported.friendsSuspended ? " [friends suspended]" : ""}{rep.reported.accountSuspended ? " [account suspended]" : ""}</div>
          <ul>
            {rep.messages.map((m) => <li key={m.id}>{m.from}: {m.label} [{m.presetKey}]{m.flagged ? " <- reported item" : ""}</li>)}
            {!rep.messages.length && <li>No mailbox items.</li>}
          </ul>
          {rep.audit.length > 0 && <div>History: {rep.audit.map((a) => `${a.action}${a.note ? ` (${a.note})` : ""}`).join("; ")}</div>}
          {rep.status === "open" && (
            <div>
              <input placeholder="Admin note (never shown to the child)" maxLength={500} value={notes[rep.id] || ""} onChange={(e) => setNotes({ ...notes, [rep.id]: e.target.value })} style={{ width: "100%", margin: "6px 0" }} />
              {ACTIONS.map(([k, label]) => <button key={k} onClick={() => act(rep, k)} style={{ marginRight: 8 }}>{label}</button>)}
            </div>
          )}
          {(rep.reported.friendsSuspended || rep.reported.accountSuspended) && (
            <button onClick={() => post("/api/admin/friend-reports/reinstate", { childId: rep.reported.id, note: notes[rep.id] || "" })}>Reinstate student</button>
          )}
        </section>
      ))}
      <button disabled={offset === 0} onClick={() => load(Math.max(0, offset - (data ? data.pageSize : 20)))}>Previous</button>{" "}
      <button disabled={!data || data.nextOffset == null} onClick={() => load(data.nextOffset)}>Next</button>
    </main>
  );
}
