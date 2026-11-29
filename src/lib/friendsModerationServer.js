// Sign-in check for soft account suspension (issue #158). Returns null when the student may sign in, else { status, msg }.
// Fails closed on a real DB error; a missing table (SQL not applied yet) means nobody is suspended.
import { loadModeration, accountBlocked, SUSPENDED_MSG } from "@/lib/friendsModeration";
import { missingTable } from "@/lib/studentFriendsServer";

export async function suspendedCheck(admin, studentId) {
  const m = await loadModeration(admin, [studentId]);
  if (!m.ok) return missingTable(m.error) ? null : { status: 503, msg: "temporarily unavailable" };
  return accountBlocked(m.map.get(studentId)) ? { status: 403, msg: SUSPENDED_MSG } : null;
}
