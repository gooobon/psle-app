'use client';
// Parent "Friends" tab (Friends MVP 5/N). Opt-in per child, default OFF. Turning ON needs a consent tick; turning OFF is one tap, immediate.
// Read-only mailbox and notices: parents never send, never mark read. Friend names only; no other child's real name or school.
import React from 'react';
import { SERVER_AUTH, serverGet, serverPost, serverPut } from '@/lib/serverClient';
import { STUDENT_FRIENDS } from '@/lib/supabase/config';
import { friendsTabAvailable, groupFriendships, mergeMessages, directionLabel, canDecline, pendingLabel, friendlyError, shortDate } from '@/lib/parentFriendsUi';

const box = { background: '#fff', border: '1px solid #E2DBCF', borderRadius: 14, padding: '12px 14px', marginBottom: 12 };
const h = { fontSize: 13, fontWeight: 800, color: '#1B2340', marginBottom: 8 };
const small = { fontSize: 12, color: '#6B6F7B', lineHeight: 1.6 };
const btn = { background: '#1F3F95', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 800, cursor: 'pointer', fontSize: 12 };
const btn2 = { ...btn, background: '#F6F2EA', color: '#1B2340' };
const danger = { ...btn, background: '#B3261E' };
const inp = { padding: '7px 8px', borderRadius: 8, border: '1px solid #E2DBCF', fontSize: 13, width: 180 };
const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid #F0EADD', flexWrap: 'wrap' };

export default function ParentFriends({ child }) {
  const on = friendsTabAvailable({ serverAuth: SERVER_AUTH, friendsFlag: STUDENT_FRIENDS, child });
  const cid = child && child.serverId ? encodeURIComponent(child.serverId) : '';
  const [d, setD] = React.useState(null);
  const [err, setErr] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [consent, setConsent] = React.useState(false);
  const [name, setName] = React.useState('');
  const [mail, setMail] = React.useState(null);
  const [mailErr, setMailErr] = React.useState('');

  const load = React.useCallback(async () => {
    const r = await serverGet('/api/parent/friends?child=' + cid);
    if (r.ok) { setD(r); setErr(''); setName((n) => n || (r.settings && r.settings.friendName) || ''); } else setErr(r.error || 'Could not load Friends.');
  }, [cid]);
  const loadMail = React.useCallback(async (cursor) => {
    const r = await serverGet('/api/parent/friends/child-mailbox?child=' + cid + '&limit=20' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    if (!r.ok) { setMailErr(r.error || 'Could not load the mailbox.'); return; }
    setMailErr('');
    setMail((m) => (cursor && m ? { messages: mergeMessages(m.messages, r.messages), notices: m.notices, nextCursor: r.nextCursor } : { messages: r.messages || [], notices: r.notices || [], nextCursor: r.nextCursor }));
  }, [cid]);

  React.useEffect(() => { setD(null); setMail(null); setErr(''); setMsg(''); setConsent(false); setName(''); }, [cid]);
  React.useEffect(() => { if (on) { load(); loadMail(''); } }, [on, load, loadMail]);

  if (!on) return null;
  if (err) return (
    <div style={{ ...box, color: '#B3261E', fontSize: 13 }} role="alert">
      <div>{err}</div>
      <button style={{ ...btn, marginTop: 8 }} onClick={() => { load(); loadMail(''); }}>Retry</button>
    </div>
  );
  if (!d) return <div style={{ ...box, ...small }}>Loading…</div>;

  const s = d.settings || {};
  const g = groupFriendships(d.friendships);
  const run = async (fn) => { setBusy(true); setMsg(''); const r = await fn(); setBusy(false); if (!r.ok) setMsg(friendlyError(r.error) || 'Something went wrong.'); await load(); await loadMail(''); return r; };
  const setEnabled = (enabled) => run(() => serverPut('/api/parent/friends/settings', { child: child.serverId, enabled, ...(enabled ? { confirmFriends: true } : {}) })).then((r) => { if (r.ok) setConsent(false); });
  const setApprove = (v) => run(() => serverPut('/api/parent/friends/settings', { child: child.serverId, enabled: !!s.enabled, parentMustApprove: v }));
  const saveName = () => run(() => serverPut('/api/parent/friends/settings', { child: child.serverId, enabled: !!s.enabled, friendName: name })).then((r) => { if (r.ok) setMsg('Friend name saved.'); });
  const act = (id, action) => run(() => serverPost('/api/parent/friends/act', { child: child.serverId, id, action }));

  return (
    <div>
      <div style={box}>
        <div style={h}>Friends for {child.name || 'your child'}: {s.enabled ? 'ON' : 'OFF'}</div>
        <div style={small}>Friends lets {child.name || 'your child'} swap short, pre-written stickers and phrases with friends they add by Friend ID. There is no free text, no photos and no chat. Friends see a friend name only, never a real name or school. You can read everything here and turn Friends off at any time.</div>
        {!s.enabled ? (
          <div style={{ marginTop: 10 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 700, color: '#1B2340' }}>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I understand how Friends works
            </label>
            <button style={{ ...btn, marginTop: 8, opacity: consent && !busy ? 1 : 0.5 }} disabled={!consent || busy} onClick={() => setEnabled(true)}>Turn Friends ON</button>
          </div>
        ) : (
          <div style={{ marginTop: 10 }}>
            <button style={danger} disabled={busy} onClick={() => setEnabled(false)}>Turn Friends OFF now</button>
            <div style={{ ...small, marginTop: 6 }}>Takes effect immediately. Existing friendships are kept but nobody can message while Friends is off.</div>
          </div>
        )}
        {msg && <div role="status" style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: msg === 'Friend name saved.' ? '#1F7A3E' : '#B3261E' }}>{msg}</div>}
      </div>

      {s.enabled && (
        <>
          <div style={box}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 700, color: '#1B2340' }}>
              <input type="checkbox" checked={!!s.parentMustApprove} disabled={busy} onChange={(e) => setApprove(e.target.checked)} /> Approve new friends
            </label>
            <div style={small}>When on, a friend request the child accepts waits here for your approval.</div>
            <div style={{ ...h, marginTop: 12 }}>Friend name</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input aria-label="Friend name" style={inp} value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Name friends see" />
              <button style={btn} disabled={busy} onClick={saveName}>Save name</button>
            </div>
          </div>

          <div style={box}>
            <div style={h}>Waiting approvals ({g.waiting.length})</div>
            {g.waiting.length === 0 && <div style={small}>No requests are waiting.</div>}
            {g.waiting.map((f) => (
              <div key={f.id} style={row}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{f.friendName}</span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button style={btn} disabled={busy} onClick={() => act(f.id, 'approve')}>Approve</button>
                  <button style={btn2} disabled={busy} onClick={() => act(f.id, 'decline')}>Decline</button>
                </span>
              </div>
            ))}
          </div>

          <div style={box}>
            <div style={h}>Friends ({g.friends.length})</div>
            {g.friends.length === 0 && <div style={small}>No friends yet.</div>}
            {g.friends.map((f) => (
              <div key={f.id} style={row}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{f.friendName}</span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button style={btn2} disabled={busy} onClick={() => act(f.id, 'remove')}>Remove</button>
                  <button style={danger} disabled={busy} onClick={() => act(f.id, 'block')}>Block</button>
                </span>
              </div>
            ))}
            {g.pending.map((f) => (
              <div key={f.id} style={row}>
                <span style={{ fontSize: 13 }}>{f.friendName} <span style={small}>({pendingLabel(f)})</span></span>
                {canDecline(f) && <button style={btn2} disabled={busy} onClick={() => act(f.id, 'decline')}>Decline</button>}
              </div>
            ))}
            {g.blocked.length > 0 && <div style={{ ...h, marginTop: 10 }}>Blocked</div>}
            {g.blocked.map((f) => (
              <div key={f.id} style={row}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{f.friendName}</span>
                <button style={btn2} disabled={busy} onClick={() => act(f.id, 'unblock')}>Unblock</button>
              </div>
            ))}
          </div>
        </>
      )}

      <div style={box}>
        <div style={h}>Mailbox (read only)</div>
        {mailErr && <div style={{ fontSize: 12, color: '#B3261E' }}>{mailErr}</div>}
        {mail && mail.notices.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            {mail.notices.map((n) => (
              <div key={n.id} style={{ background: '#FFF4E5', border: '1px solid #F0D9B0', borderRadius: 10, padding: '8px 10px', fontSize: 12, color: '#1B2340', marginBottom: 6 }}>{n.text} <span style={small}>{shortDate(n.createdAt)}</span></div>
            ))}
          </div>
        )}
        {mail && mail.messages.length === 0 && <div style={small}>No messages yet.</div>}
        {mail && mail.messages.map((m) => (
          <div key={m.id} style={row}>
            <span style={{ fontSize: 13 }}><b>{directionLabel(m.direction)} {m.friendName}:</b> {m.caption || m.label}</span>
            <span style={small}>{shortDate(m.createdAt)}</span>
          </div>
        ))}
        {mail && mail.nextCursor && <button style={{ ...btn2, marginTop: 8 }} onClick={() => loadMail(mail.nextCursor)}>Load more</button>}
        {!mail && !mailErr && <div style={small}>Loading…</div>}
      </div>
    </div>
  );
}
