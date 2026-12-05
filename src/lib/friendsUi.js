// Pure helpers for the student Friends + Mailbox screens (issue #161). No React, no network, no Next imports.

// Badge on the Friends button: unread messages + incoming requests. 0 hides it; large numbers cap at 9+.
export function badgeCount(summary) {
  if (!summary || summary.enabled !== true) return 0;
  const n = (Number(summary.unread) || 0) + (Number(summary.pendingRequests) || 0);
  return n > 0 ? n : 0;
}
export const badgeLabel = (n) => (n > 9 ? "9+" : String(n));

// Friends entry is shown only when the build flag AND server auth are on and the student has a server account.
export const showFriendsEntry = ({ friendsFlag, serverAuth, serverId }) => !!(friendsFlag && serverAuth && serverId);

// Catalog entries grouped for the picker. Cards need a subject chosen when their caption holds {subject}.
export function groupCatalog(catalog) {
  const list = Array.isArray(catalog) ? catalog : [];
  return { sticker: list.filter((c) => c.kind === "sticker"), phrase: list.filter((c) => c.kind === "phrase"), card: list.filter((c) => c.kind === "card") };
}
export const cardNeedsSubject = (entry) => !!entry && entry.kind === "card" && String(entry.caption || "").includes("{subject}");
// Caption shown in the picker (a card with {subject} reads "I finished today's English target." once chosen).
export function pickerCaption(entry, subject) {
  if (!entry) return "";
  if (!cardNeedsSubject(entry)) return entry.caption;
  return entry.caption.replace("{subject} ", subject ? subject + " " : "").replace("{subject}", subject || "");
}

// Body of POST /api/student/inbox.
export function sendBody(friendshipId, entry, subject) {
  const b = { friendshipId, kind: entry.kind, presetKey: entry.id };
  if (cardNeedsSubject(entry)) b.payload = { subject };
  return b;
}

// Label for a friendship row from peerView. Accepted -> "Friends"; waiting for MY parent -> "Waiting for your parent".
export function statusLabel(f) {
  if (!f) return "";
  if (f.status === "pending_parent") return f.direction === "incoming" ? "Waiting for your parent" : "Waiting for their parent";
  if (f.status === "pending_student") return f.direction === "incoming" ? "Wants to be friends" : "Request sent";
  if (f.status === "accepted") return "Friends";
  if (f.status === "blocked") return f.blockedByMe ? "Blocked" : "";
  return "";
}

// Friend ID input is a text field, so it is the only typed value: keep it to the Friend ID alphabet shape, never free text.
export const cleanFriendIdInput = (raw) => String(raw || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);

// Short relative time for messages ("now", "5m", "3h", "2d"). `now` is injectable for tests.
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "now"; if (s < 3600) return Math.floor(s / 60) + "m"; if (s < 86400) return Math.floor(s / 3600) + "h"; return Math.floor(s / 86400) + "d";
}

// Whether the send picker may be shown for a thread. The frozen state is only known once the thread fetch succeeds,
// so until then (and after a failed fetch) the picker must not be offered. A lock always wins.
// Returns "locked" | "loading" | "load_error" | "open".
export function pickerState({ loaded, loadFailed, locked }) {
  if (locked) return "locked";
  if (loadFailed) return "load_error";
  if (!loaded) return "loading";
  return "open";
}

// Which view a finished load() may switch to. An explicit load (the caller named a target, e.g. after practice) always applies.
// An implicit load (first load, or the re-run after "Skip for now") only applies while the screen is still the loading/builder
// screen: if the student already moved on (landing, Friends, ...), the late response must not snap them back. Returns "" for "leave the view alone".
export function lateLoadView(current, target, explicit) {
  if (explicit) return target;
  return current === "loading" || current === "builder" ? target : "";
}
