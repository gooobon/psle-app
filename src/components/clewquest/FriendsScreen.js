"use client";
// Student Friends + Mailbox (issue #161). Lazy chunk: opened only from the island landing / Clew home, never from practice or marking screens.
// Everything here is a closed catalog (stickers, phrases, study cards) and Friend-ID entry. The server enforces every limit; we show its message.
import React, { useCallback, useEffect, useState } from "react";
import { Page, Card, Segmented, ErrorText, T, FONT, mainBtn, secondaryBtn, inputStyle, linkBtn } from "./Shell";
import { Sticker } from "./Stickers";
import { cqGet, cqPost, takePrefetchedInbox } from "@/lib/clewquest/client";
import { groupCatalog, cardNeedsSubject, pickerCaption, sendBody, statusLabel, cleanFriendIdInput, ago, pickerState } from "@/lib/friendsUi";

const small = { ...secondaryBtn, width: "auto", height: 34, padding: "0 12px", fontSize: 14, borderRadius: 999 };
const smallMain = { ...mainBtn(false), width: "auto", height: 34, padding: "0 14px", fontSize: 14, borderRadius: 999 };
const REASONS = [["rude", "Rude"], ["stranger", "I do not know them"], ["other", "Something else"]];
const SUBJECTS = ["English", "Chinese"];
const msg = (r, fallback) => (r && r.error) || fallback;

function Row({ children, testId }) { return <div data-testid={testId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "10px 0", borderTop: `1px solid ${T.border}`, flexWrap: "wrap" }}>{children}</div>; }
const Title = ({ children }) => <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{children}</div>;

// Reason picker shared by "report friend" and "report message".
function ReportPicker({ onPick, onCancel, testId }) {
  return (
    <div data-testid={testId} style={{ width: "100%", background: T.bg, borderRadius: 12, padding: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>Why are you reporting?</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {REASONS.map(([k, l]) => <button key={k} type="button" data-testid={`report-${k}`} onClick={() => onPick(k)} style={small}>{l}</button>)}
        <button type="button" onClick={onCancel} style={{ ...linkBtn, color: T.muted }}>Cancel</button>
      </div>
    </div>
  );
}

function OffState({ onBack, notices }) {
  return (
    <Page testId="cq-friends-off">
      <div style={{ padding: 18 }}>
        <button type="button" data-testid="fr-back" onClick={onBack} style={{ ...linkBtn, color: T.primary, marginBottom: 12 }}>Back</button>
        <Card><div style={{ textAlign: "center", padding: "20px 8px" }}>
          <div style={{ fontWeight: 800, fontSize: 20 }}>Ask your parent to turn on Friends</div>
          <div style={{ color: T.muted, marginTop: 8 }}>Your parent can switch Friends on from their ClewQuest page.</div>
        </div></Card>
        <Notices notices={notices} />
      </div>
    </Page>
  );
}
function Notices({ notices }) {
  if (!notices || !notices.length) return null;
  return <div data-testid="fr-notices" style={{ marginTop: 12 }}>{notices.map((n) => <div key={n.id} role="note" style={{ background: "#FBF1D6", borderRadius: 14, padding: "10px 14px", fontWeight: 700, marginBottom: 8 }}>{n.text}</div>)}</div>;
}

function FriendsTab({ data, reload, setToast }) {
  const [idText, setIdText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // `${id}:${action}`
  const [reporting, setReporting] = useState(null);
  async function run(fn, ok) { setBusy(true); setErr(""); const r = await fn(); setBusy(false); if (!r.ok) { setErr(msg(r, "Something went wrong.")); return r; } if (ok) setToast(ok); await reload(); return r; }
  const add = async () => { const r = await run(() => cqPost("/api/student/friends/requests", { friendId: idText }), "Request sent"); if (r.ok) setIdText(""); };
  const reqAct = (id, action, ok) => run(() => cqPost("/api/student/friends/requests/act", { id, action }), ok);
  const act = (id, action, ok) => { setConfirm(null); return run(() => cqPost("/api/student/friends/act", { id, action }), ok); };
  const copy = async () => { try { await navigator.clipboard.writeText(data.friendId); setToast("Copied"); } catch { setToast("Copy not available"); } };
  const rotate = () => run(async () => { const r = await cqPost("/api/student/friends/code", {}); return r; }, "New Friend ID ready");
  const report = async (id, reason) => { setReporting(null); await run(() => cqPost("/api/student/friends/report", { friendshipId: id, reason }), "Report sent. Thank you."); };
  return (
    <div>
      <Card testId="fr-myid" style={{ marginBottom: 12 }}>
        <Title>My Friend ID</Title>
        <div data-testid="fr-friend-id" style={{ fontWeight: 900, fontSize: 26, letterSpacing: 1 }}>{data.friendId}</div>
        {data.friendName && <div style={{ color: T.muted, fontSize: 14 }}>Friends see you as {data.friendName}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="button" data-testid="fr-copy" onClick={copy} style={small}>Copy</button>
          <button type="button" data-testid="fr-rotate" disabled={busy} onClick={rotate} style={small}>Get a new ID</button>
        </div>
        <div style={{ color: T.muted, fontSize: 13, marginTop: 6 }}>Share your Friend ID only with people you know. Your current friends stay.</div>
      </Card>
      <Card testId="fr-add" style={{ marginBottom: 12 }}>
        <Title>Add a friend</Title>
        <div style={{ display: "flex", gap: 8 }}>
          <input data-testid="fr-add-input" aria-label="Friend ID" value={idText} maxLength={12} placeholder="CQ-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false}
            onChange={(e) => setIdText(cleanFriendIdInput(e.target.value))} style={{ ...inputStyle, flex: 1 }} />
          <button type="button" data-testid="fr-add-send" disabled={busy || !idText} onClick={add} style={{ ...smallMain, height: 48, opacity: busy || !idText ? 0.5 : 1 }}>Send</button>
        </div>
        <ErrorText testId="fr-error">{err}</ErrorText>
      </Card>
      {data.incoming.length > 0 && <Card testId="fr-incoming" style={{ marginBottom: 12 }}><Title>Friend requests</Title>
        {data.incoming.map((f) => <Row key={f.id} testId={`fr-in-${f.id}`}><b>{f.friendName}</b><span style={{ display: "flex", gap: 6 }}>
          <button type="button" data-testid="fr-accept" disabled={busy} onClick={() => reqAct(f.id, "accept", "Accepted")} style={smallMain}>Accept</button>
          <button type="button" data-testid="fr-decline" disabled={busy} onClick={() => reqAct(f.id, "decline", "Declined")} style={small}>Decline</button></span></Row>)}
      </Card>}
      {data.waitingForParent.length > 0 && <Card testId="fr-waiting" style={{ marginBottom: 12 }}><Title>Waiting for your parent</Title>
        {data.waitingForParent.map((f) => <Row key={f.id}><b>{f.friendName}</b><span style={{ color: T.muted, fontSize: 14 }}>{statusLabel(f)}</span></Row>)}
      </Card>}
      {data.outgoing.length > 0 && <Card testId="fr-outgoing" style={{ marginBottom: 12 }}><Title>Requests I sent</Title>
        {data.outgoing.map((f) => <Row key={f.id}><span><b>{f.friendName}</b> <span style={{ color: T.muted, fontSize: 14 }}>{statusLabel(f)}</span></span>
          <button type="button" data-testid="fr-cancel" disabled={busy} onClick={() => reqAct(f.id, "cancel", "Request cancelled")} style={small}>Cancel</button></Row>)}
      </Card>}
      <Card testId="fr-list" style={{ marginBottom: 12 }}><Title>My friends</Title>
        {data.friends.length === 0 && <div style={{ color: T.muted }}>No friends yet. Add one with their Friend ID.</div>}
        {data.friends.map((f) => (
          <Row key={f.id} testId={`fr-friend-${f.id}`}><b>{f.friendName}</b>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {["remove", "block"].map((a) => confirm === `${f.id}:${a}`
                ? <button key={a} type="button" data-testid={`fr-${a}-confirm`} onClick={() => act(f.id, a, a === "remove" ? "Friend removed" : "Blocked")} style={{ ...smallMain, background: T.error }}>Tap to confirm</button>
                : <button key={a} type="button" data-testid={`fr-${a}`} onClick={() => setConfirm(`${f.id}:${a}`)} style={small}>{a === "remove" ? "Remove" : "Block"}</button>)}
              <button type="button" data-testid="fr-report" onClick={() => setReporting(f.id)} style={small}>Report</button>
            </span>
            {reporting === f.id && <ReportPicker testId="fr-report-picker" onPick={(r) => report(f.id, r)} onCancel={() => setReporting(null)} />}
          </Row>))}
      </Card>
      {data.blocked.length > 0 && <Card testId="fr-blocked"><Title>Blocked</Title>
        {data.blocked.map((f) => <Row key={f.id}><b>{f.friendName}</b><button type="button" data-testid="fr-unblock" disabled={busy} onClick={() => act(f.id, "unblock", "Unblocked")} style={small}>Unblock</button></Row>)}
      </Card>}
    </div>
  );
}

const FROZEN_MSG = "This chat is paused while your report is checked.";

function Thread({ thread, catalog, onBack, setToast, onChanged }) {
  const [msgs, setMsgs] = useState(null);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(thread.frozen ? FROZEN_MSG : ""); // the mailbox already says frozen: render it locked at once, no picker flash
  const [loadFailed, setLoadFailed] = useState(false);
  const [tab, setTab] = useState("sticker");
  const [subject, setSubject] = useState("English");
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(null);
  const groups = groupCatalog(catalog);
  const pState = pickerState({ loaded: msgs !== null, loadFailed, locked });
  const load = useCallback(async () => {
    const r = await cqGet("/api/student/inbox/thread?id=" + encodeURIComponent(thread.id));
    if (r.ok) { setLoadFailed(false); setErr(""); setMsgs(r.messages); if (r.friendship && r.friendship.frozen) setLocked((cur) => cur || FROZEN_MSG); }
    else { setLoadFailed(true); setErr(msg(r, "Could not open this chat.")); }
    onChanged();
  }, [thread.id, onChanged]);
  const retry = () => { setErr(""); setLoadFailed(false); setMsgs(null); load(); };
  useEffect(() => { load(); }, [load]);
  async function send(entry) {
    setBusy(true); setErr("");
    const r = await cqPost("/api/student/inbox", sendBody(thread.id, entry, subject));
    setBusy(false);
    if (!r.ok) { setErr(msg(r, "Could not send.")); if (r.status === 409) setLocked(msg(r, "You cannot send to this friend now.")); return; }
    setToast("Sent"); await load();
  }
  async function hide(id) { const r = await cqPost("/api/student/inbox/hide", { id }); if (r.ok) { setToast("Message hidden"); await load(); } else setErr(msg(r, "Could not hide.")); }
  async function report(messageId, reason) {
    setReporting(null);
    const r = await cqPost("/api/student/friends/report", { friendshipId: thread.id, messageId, reason });
    if (r.ok) { setToast("Report sent. Thank you."); setLocked(FROZEN_MSG); } else setErr(msg(r, "Could not send the report."));
  }
  return (
    <div data-testid="fr-thread">
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <button type="button" data-testid="fr-thread-back" onClick={onBack} style={{ ...linkBtn, color: T.primary }}>Back</button>
        <b style={{ fontSize: 18 }}>{thread.friendName}</b>
      </div>
      <Card style={{ marginBottom: 10, minHeight: 120 }}>
        {msgs === null && !loadFailed && <div data-testid="fr-thread-skeleton" aria-busy="true" style={{ display: "grid", gap: 8 }}>{[70, 45, 60].map((w, k) => <div key={k} style={{ height: 16, width: w + "%", borderRadius: 8, background: T.border }} />)}</div>}
        {msgs && msgs.length === 0 && <div style={{ color: T.muted }}>No messages yet. Send a sticker!</div>}
        {(msgs || []).map((m) => (
          <div key={m.id} data-testid="fr-msg" style={{ display: "flex", flexDirection: "column", alignItems: m.mine ? "flex-end" : "flex-start", marginBottom: 10 }}>
            <div style={{ background: m.mine ? "#EAF0FF" : "#F4EFE4", borderRadius: 14, padding: "8px 12px", display: "flex", alignItems: "center", gap: 10, maxWidth: "88%" }}>
              {m.kind === "sticker" && <Sticker id={m.presetKey} size={48} label={m.caption} />}
              <span style={{ fontWeight: 700 }}>{m.caption}</span>
            </div>
            <div style={{ fontSize: 12, color: T.muted, display: "flex", gap: 10, marginTop: 2 }}>
              <span>{m.mine ? "You" : thread.friendName} {ago(m.createdAt)}</span>
              {!m.mine && <button type="button" data-testid="fr-msg-report" onClick={() => setReporting(m.id)} style={{ ...linkBtn, fontSize: 12, color: T.muted }}>Report</button>}
              <button type="button" data-testid="fr-msg-hide" onClick={() => hide(m.id)} style={{ ...linkBtn, fontSize: 12, color: T.muted }}>Hide</button>
            </div>
            {reporting === m.id && <ReportPicker testId="fr-msg-report-picker" onPick={(r) => report(m.id, r)} onCancel={() => setReporting(null)} />}
          </div>
        ))}
      </Card>
      <ErrorText testId="fr-thread-error">{err}</ErrorText>
      {pState === "locked" && <div data-testid="fr-locked" role="status" style={{ background: "#FBF1D6", borderRadius: 14, padding: "12px 14px", fontWeight: 700 }}>{locked}</div>}
      {pState === "loading" && <div data-testid="fr-picker-loading" role="status" style={{ color: T.muted, padding: "12px 14px" }}>Checking this chat...</div>}
      {pState === "load_error" && <button type="button" data-testid="fr-thread-retry" onClick={retry} style={small}>Try again</button>}
      {pState === "open" && (
        <Card testId="fr-picker">
          <Segmented testId="fr-picker-tabs" value={tab} onChange={setTab} options={[["sticker", "Stickers"], ["phrase", "Phrases"], ["card", "Study cards"]]} />
          <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8 }}>
            {tab === "card" && <div style={{ width: "100%", display: "flex", gap: 6 }}>{SUBJECTS.map((s) => <button key={s} type="button" aria-pressed={subject === s} data-testid={`fr-subject-${s}`} onClick={() => setSubject(s)} style={{ ...small, background: subject === s ? T.primary : "#fff", color: subject === s ? "#fff" : T.primary }}>{s}</button>)}</div>}
            {groups[tab].map((e) => (
              <button key={e.id} type="button" data-testid={`send-${e.id}`} disabled={busy} onClick={() => send(e)} aria-label={tab === "sticker" ? `${e.label}: ${e.caption}` : undefined}
                style={{ background: "#fff", border: `1.5px solid ${T.border}`, borderRadius: 14, padding: tab === "sticker" ? 6 : "8px 12px", cursor: "pointer", fontFamily: FONT, fontWeight: 700, color: T.ink, textAlign: "left" }}>
                {tab === "sticker" ? <Sticker id={e.id} size={52} label={e.label} /> : pickerCaption(e, cardNeedsSubject(e) ? subject : "")}
              </button>))}
          </div>
        </Card>)}
    </div>
  );
}

function MailboxTab({ inbox, catalog, reload, setToast }) {
  const [open, setOpen] = useState(null);
  if (open) return <Thread thread={open} catalog={catalog} setToast={setToast} onBack={() => { setOpen(null); reload(); }} onChanged={reload} />;
  const threads = inbox.threads || [];
  return (
    <div data-testid="fr-mailbox">
      <Notices notices={inbox.notices} />
      <Card style={{ marginTop: 8 }}>
        {threads.length === 0 && <div style={{ color: T.muted }}>No friends to message yet.</div>}
        {threads.map((t) => (
          <button key={t.id} type="button" data-testid={`fr-thread-${t.id}`} onClick={() => setOpen(t)} style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 10, background: "none", border: "none", borderTop: `1px solid ${T.border}`, padding: "12px 0", cursor: "pointer", fontFamily: FONT, color: T.ink, textAlign: "left" }}>
            <span><b>{t.friendName}</b><br /><span style={{ color: T.muted, fontSize: 14 }}>{t.last ? (t.last.mine ? "You: " : "") + t.last.caption : "No messages yet"}</span></span>
            {t.unread > 0 && <span data-testid="fr-unread" aria-label={`${t.unread} unread`} style={{ background: T.error, color: "#fff", borderRadius: 999, minWidth: 24, height: 24, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13, padding: "0 6px" }}>{t.unread}</span>}
          </button>))}
      </Card>
    </div>
  );
}

export default function FriendsScreen({ onBack, onBadgeChange }) {
  const [data, setData] = useState(null);
  const [inbox, setInbox] = useState({ threads: [], notices: [] });
  const [tab, setTab] = useState("friends");
  const [failed, setFailed] = useState("");
  const [toast, setToastState] = useState(null);
  const setToast = (t) => { setToastState(t); setTimeout(() => setToastState(null), 2200); };
  const reload = useCallback(async () => {
    const pre = takePrefetchedInbox(); // warmed by the island; used only when ok, otherwise a fresh read
    const [f, i0] = await Promise.all([cqGet("/api/student/friends"), pre ? pre.catch(() => null) : null]);
    const i = i0 && i0.ok ? i0 : await cqGet("/api/student/inbox");
    if (!f.ok) { setFailed(msg(f, "Could not load Friends. Please try again.")); return; }
    setFailed(""); setData(f);
    setInbox(i.ok ? i : { threads: [], notices: [] });
    if (onBadgeChange) onBadgeChange({ enabled: !!f.enabled, unread: ((i.ok && i.threads) || []).reduce((n, t) => n + (t.unread || 0), 0), pendingRequests: (f.incoming || []).length });
  }, [onBadgeChange]);
  useEffect(() => { reload(); }, [reload]); // fetched once when the screen opens; no polling
  if (failed) return <Page testId="cq-friends"><div style={{ padding: 18 }}><button type="button" data-testid="fr-back" onClick={onBack} style={{ ...linkBtn, color: T.primary }}>Back</button><ErrorText testId="fr-load-error">{failed}</ErrorText><button type="button" onClick={reload} style={small}>Try again</button></div></Page>;
  if (!data) return <Page testId="cq-friends"><div role="status" aria-busy="true" aria-label="Loading Friends" style={{ padding: 18, display: "grid", gap: 10 }}>{[80, 55, 70].map((w, k) => <div key={k} style={{ height: 18, width: w + "%", borderRadius: 8, background: T.border }} />)}</div></Page>;
  if (!data.enabled) return <OffState onBack={onBack} notices={inbox.notices} />;
  return (
    <Page testId="cq-friends">
      <div style={{ padding: "14px 16px 40px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <button type="button" data-testid="fr-back" onClick={onBack} style={{ ...linkBtn, color: T.primary }}>Back</button>
          <b style={{ fontSize: 20 }}>Friends</b><span style={{ width: 40 }} />
        </div>
        <Segmented testId="fr-tabs" value={tab} onChange={setTab} options={[["friends", "Friends"], ["mailbox", "Mailbox"]]} />
        <div style={{ marginTop: 12 }}>
          {tab === "friends" ? <FriendsTab data={data} reload={reload} setToast={setToast} /> : <MailboxTab inbox={inbox} catalog={data.catalog} reload={reload} setToast={setToast} />}
        </div>
      </div>
      {toast && <div role="status" data-testid="fr-toast" style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: T.ink, color: "#fff", padding: "10px 18px", borderRadius: 14, fontWeight: 800 }}>{toast}</div>}
    </Page>
  );
}
