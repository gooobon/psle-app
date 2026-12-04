// Pure helpers for the parent Friends tab (Friends MVP 5/N). No Next/Supabase/node imports: safe in the browser.

// The tab is shown only with server auth, the friends flag and a child linked to a server account.
export const friendsTabAvailable = ({ serverAuth, friendsFlag, child }) => !!(serverAuth && friendsFlag && child && child.serverId);

const LABELS = { pending_student: "Waiting for the student", pending_parent: "Waiting for a parent", accepted: "Friends", blocked: "Blocked", declined: "Declined", cancelled: "Cancelled", expired: "Expired", removed: "Removed" };
export const statusLabel = (s) => LABELS[s] || "Unknown";

// Splits the server friendship list into the sections the tab shows.
export function groupFriendships(items) {
  const list = Array.isArray(items) ? items : [];
  return {
    waiting: list.filter((i) => i.needsApproval),
    friends: list.filter((i) => i.status === "accepted"),
    blocked: list.filter((i) => i.status === "blocked" && i.blockedByMe),
    pending: list.filter((i) => (i.status === "pending_student" || i.status === "pending_parent") && !i.needsApproval),
  };
}

// Appends a mailbox page, dropping duplicate ids (a new message may shift page edges).
export function mergeMessages(prev, next) {
  const seen = new Set((prev || []).map((m) => m.id));
  return [...(prev || []), ...(next || []).filter((m) => !seen.has(m.id))];
}

export const directionLabel = (d) => (d === "sent" ? "Sent to" : "Received from");

export function shortDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
