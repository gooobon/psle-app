// Pure helpers for student Friends (issue #155): Friend ID, caps, request state machine, redaction. No Next/Supabase imports.
import crypto from "node:crypto";
import { cleanNickname } from "./clewquest/logic.js";

// ---- Friend ID: CQ-XXXX-XXXX, 8 chars from a Crockford-style alphabet (no I, L, O, U). ----
export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LEN = 8;
export function newFriendCode(randomInt = crypto.randomInt) {
  let s = "";
  for (let i = 0; i < CODE_LEN; i++) s += ALPHABET[randomInt(0, ALPHABET.length)];
  return s;
}
export const formatFriendId = (norm) => `CQ-${norm.slice(0, 4)}-${norm.slice(4, 8)}`;
// Accepts "cq-abcd-efgh", "ABCD EFGH", "abcdefgh". Crockford folding: O -> 0, I/L -> 1. Returns the 8-char norm or null.
export function normalizeFriendId(raw) {
  if (typeof raw !== "string" || raw.length > 40) return null;
  let s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length === 10 && s.startsWith("CQ")) s = s.slice(2);
  if (s.length !== CODE_LEN) return null;
  for (const ch of s) if (!ALPHABET.includes(ch)) return null;
  return s;
}

// ---- Caps (server-enforced) ----
export const CAPS = Object.freeze({
  friends: 20, pendingIn: 8, pendingOut: 8, requestsPerDay: 8, msgPerFriendPerDay: 15, msgPerDay: 40,
  rotationsPerDay: 3, reportsPerDay: 10, lookupFails: 5, lookupWindowSecs: 900, requestTtlDays: 14,
  burstMax: 60, burstWindowSecs: 60,
});
// counts: { friends, pendingIn, pendingOut, requestsToday, msgToday, msgToFriendToday, rotationsToday, reportsToday }
// Returns "" when allowed, else a short reason key.
export function capProblem(what, c) {
  const n = (k) => Number((c && c[k]) || 0);
  switch (what) {
    case "request": return n("requestsToday") >= CAPS.requestsPerDay ? "daily_requests" : n("pendingOut") >= CAPS.pendingOut ? "pending_out" : n("friends") >= CAPS.friends ? "friends_full" : "";
    case "accept": return n("friends") >= CAPS.friends ? "friends_full" : "";
    case "incoming": return n("pendingIn") >= CAPS.pendingIn ? "pending_in" : "";
    case "message": return n("msgToday") >= CAPS.msgPerDay ? "daily_messages" : n("msgToFriendToday") >= CAPS.msgPerFriendPerDay ? "daily_messages_friend" : "";
    case "rotate": return n("rotationsToday") >= CAPS.rotationsPerDay ? "daily_rotations" : "";
    case "report": return n("reportsToday") >= CAPS.reportsPerDay ? "daily_reports" : "";
    default: return "cap_unknown";
  }
}
export const expiresAtFor = (now = new Date()) => new Date(now.getTime() + CAPS.requestTtlDays * 86400000).toISOString();
export const isExpired = (row, now = new Date()) => (row.status === "pending_student" || row.status === "pending_parent") && !!row.expires_at && new Date(row.expires_at).getTime() <= now.getTime();

// ---- Pair ordering ----
export function pairOrder(a, b) { return String(a) < String(b) ? { user_low: a, user_high: b } : { user_low: b, user_high: a }; }
export const otherOf = (row, me) => (row.user_low === me ? row.user_high : row.user_low);

// ---- State machine ----
export const STATUSES = Object.freeze(["pending_student", "pending_parent", "accepted", "declined", "cancelled", "expired", "removed", "blocked"]);
export const PENDING = Object.freeze(["pending_student", "pending_parent"]);
// A new request may reuse the pair row when it is in one of these (blocked and live states never reopen).
export const REOPENABLE = Object.freeze(["declined", "cancelled", "expired", "removed"]);

// row: { status, requester_id, addressee_id, blocked_by }. ctx: { parentMustApprove } (addressee setting, for accept).
// actor: { role: "student"|"parent", id (the student concerned: the actor themself, or the child of the parent) }
// Returns { ok, status?, patch?, error? }. patch = extra columns to set.
export function transition(row, action, actor, ctx = {}, now = new Date()) {
  const bad = (error) => ({ ok: false, error });
  if (!row || !actor) return bad("not_found");
  const st = isExpired(row, now) ? "expired" : row.status;
  const stamp = now.toISOString();
  const isReq = actor.id === row.requester_id, isAddr = actor.id === row.addressee_id;
  if (!isReq && !isAddr) return bad("not_found");
  const byParent = actor.role === "parent";
  switch (action) {
    case "accept": // addressee student only
      if (byParent || !isAddr || st !== "pending_student") return bad("not_allowed");
      return ctx.parentMustApprove ? { ok: true, status: "pending_parent", patch: {} } : { ok: true, status: "accepted", patch: { accepted_at: stamp } };
    case "approve": // addressee's parent only
      if (!byParent || !isAddr || st !== "pending_parent") return bad("not_allowed");
      return { ok: true, status: "accepted", patch: { accepted_at: stamp, parent_approved_at: stamp, parent_decided_by: actor.parentId || null } };
    case "decline":
      if (!isAddr || !PENDING.includes(st)) return bad("not_allowed");
      if (!byParent && st !== "pending_student") return bad("not_allowed");
      return { ok: true, status: "declined", patch: byParent ? { parent_decided_at: stamp, parent_decided_by: actor.parentId || null } : {} };
    case "cancel":
      if (byParent || !isReq || !PENDING.includes(st)) return bad("not_allowed");
      return { ok: true, status: "cancelled", patch: {} };
    case "remove":
      if (st !== "accepted") return bad("not_allowed");
      return { ok: true, status: "removed", patch: { removed_at: stamp } };
    case "block":
      if (st === "blocked") return bad("not_allowed");
      return { ok: true, status: "blocked", patch: { blocked_by: actor.id, blocked_at: stamp } };
    case "unblock": // only whoever's child set the block; it returns to "removed" (no automatic friendship)
      if (st !== "blocked" || row.blocked_by !== actor.id) return bad("not_allowed");
      return { ok: true, status: "removed", patch: { blocked_by: null, blocked_at: null, removed_at: stamp } };
    default: return bad("bad_action");
  }
}
export const STUDENT_REQUEST_ACTIONS = Object.freeze(["accept", "decline", "cancel"]);
export const STUDENT_FRIEND_ACTIONS = Object.freeze(["remove", "block", "unblock"]);
export const PARENT_ACTIONS = Object.freeze(["approve", "decline", "remove", "block", "unblock"]);
export const REPORT_REASONS = Object.freeze(["rude", "stranger", "other"]);

// Whether two students may exchange messages right now.
export const canMessage = (row, now = new Date()) => !!row && row.status === "accepted" && !isExpired(row, now);

// ---- Friend name ----
export function cleanFriendName(raw) {
  const r = cleanNickname(raw);
  if (!r.ok) return r;
  if (!r.value) return { ok: false, error: "Friend name must be 2-24 letters, numbers or spaces." };
  return r;
}

// ---- Redaction: what a peer may see. Never username / first_name / last_name / display_name / email / school / grade / ids. ----
export const FORBIDDEN_PEER_KEYS = Object.freeze(["username", "first_name", "last_name", "display_name", "email", "school", "grade", "firstName", "lastName", "name", "id_user"]);
export function friendNameOf(settingsRow) {
  const n = settingsRow && typeof settingsRow.friend_name === "string" ? settingsRow.friend_name : "";
  return n || "Friend";
}
// row = student_friendships row. peerSettings = peer's student_social_settings row (or null). Returns the only shape a student sees.
export function peerView(row, me, peerSettings, now = new Date()) {
  const status = isExpired(row, now) ? "expired" : row.status;
  return {
    id: row.id, status, friendName: friendNameOf(peerSettings),
    direction: row.requester_id === me ? "outgoing" : "incoming",
    createdAt: row.created_at, expiresAt: PENDING.includes(status) ? row.expires_at : null,
    blockedByMe: status === "blocked" ? row.blocked_by === me : false,
    // Additive: a report froze this friendship (frozen_at). Routes also OR in a suspended peer.
    frozen: !!row.frozen_at,
  };
}
// Message as the reader sees it: caption is looked up by the caller (never stored).
export function messageView(m, me, caption) {
  return { id: m.id, mine: m.sender_id === me, kind: m.kind, presetKey: m.preset_key, caption, payload: m.payload && typeof m.payload === "object" ? m.payload : {}, createdAt: m.created_at, read: !!m.read_at };
}
// Parent view of a friendship for a child they are linked to. Parents see the friend's redacted name only.
export function parentView(row, child, peerSettings, now = new Date()) {
  return { ...peerView(row, child, peerSettings, now), needsApproval: !isExpired(row, now) && row.status === "pending_parent" && row.addressee_id === child };
}
// Sticks to the catalog payload shape; any other key is dropped.
export function cleanCardPayload(payload, subjects) {
  const s = payload && typeof payload.subject === "string" ? payload.subject : "";
  return s && subjects.includes(s) ? { subject: s } : {};
}

// ---- Parent read-only listing helpers (issue #157). Pure; no I/O. ----
export const PARENT_PAGE = Object.freeze({ def: 20, max: 50 });
export function clampLimit(raw, def = PARENT_PAGE.def, max = PARENT_PAGE.max) {
  const n = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return def;
  return Math.min(n, max);
}
// One message as the linked parent sees it. Friend name only; no peer ids, no free text. label/caption come from the catalog.
export function parentMessageView(m, child, friendName, label, caption) {
  return {
    id: m.id, friendshipId: m.friendship_id, friendName: friendName || "Friend",
    direction: m.sender_id === child ? "sent" : "received",
    kind: m.kind, presetKey: m.preset_key, label: label || "", caption: caption || "",
    payload: m.payload && typeof m.payload === "object" ? m.payload : {},
    createdAt: m.created_at, read: !!m.read_at, readAt: m.read_at || null,
  };
}
// One friendship as the linked parent sees it: friend name, status, since-date. No peer ids.
export function parentFriendView(row, child, peerSettings, now = new Date()) {
  const v = parentView(row, child, peerSettings, now);
  return { id: v.id, friendName: v.friendName, status: v.status, direction: v.direction, since: row.accepted_at || row.created_at, createdAt: row.created_at, expiresAt: v.expiresAt, needsApproval: v.needsApproval };
}
