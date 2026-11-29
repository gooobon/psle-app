// Closed catalog of everything a student can send to a friend (issue #155). Pure: no Next/Supabase imports.
// IDs are stable keys stored in student_messages.preset_key. Labels are for accessibility, captions are shown to the reader.
// The client never supplies display text: the server looks the caption up here. Captions are NEVER stored in a row.
// Stickers are drawn later as in-app SVG/CSS art keyed by id; no emoji characters anywhere.

export const KINDS = Object.freeze(["sticker", "phrase", "card"]);

const S = (id, label, caption) => Object.freeze({ id, kind: "sticker", label, caption });
const P = (id, caption) => Object.freeze({ id, kind: "phrase", label: caption, caption });
const C = (id, caption, verify) => Object.freeze({ id, kind: "card", label: caption, caption, verify });

export const CATALOG = Object.freeze([
  S("sticker_star", "Star", "Nice work!"),
  S("sticker_thumbsup", "Thumbs up", "Well done!"),
  S("sticker_clew", "Clew yarn", "Go, Clew!"),
  S("sticker_smile", "Smile", "You can do it!"),
  S("sticker_clap", "Clap", "Clap clap!"),
  S("sticker_book", "Open book", "Let's practice!"),
  S("sticker_thread", "Gold thread", "Nice thread!"),
  S("sticker_trophy", "Trophy", "Great job!"),
  S("sticker_heart", "Heart", "I believe in you!"),
  S("sticker_highfive", "High five", "High five!"),
  P("phrase_nice_work", "Nice work today!"),
  P("phrase_you_can_do_it", "You can do it!"),
  P("phrase_review_mistakes", "Let's review our mistakes."),
  P("phrase_practice_english", "Want to practice English?"),
  P("phrase_practice_chinese", "Want to practice Chinese?"),
  C("card_finished_target", "I finished today's {subject} target.", "daily_target"),
  C("card_did_homework", "I finished my homework.", "homework"),
  C("card_earned_thread", "I earned thread today.", "thread"),
]);

export const CARD_SUBJECTS = Object.freeze(["English", "Chinese"]);
const BY_ID = new Map(CATALOG.map((c) => [c.id, c]));
const ID_RE = /^[a-z0-9_]{1,40}$/;

// Returns the catalog entry when kind + presetKey match exactly, else null. Rejects anything not a plain lowercase ASCII id.
export function lookupPreset(kind, presetKey) {
  if (typeof kind !== "string" || typeof presetKey !== "string" || !ID_RE.test(presetKey)) return null;
  const e = BY_ID.get(presetKey);
  return e && e.kind === kind ? e : null;
}

// Caption for a stored row. Cards with a subject fill {subject} from the (validated) payload.
export function captionFor(kind, presetKey, payload) {
  const e = lookupPreset(kind, presetKey);
  if (!e) return "";
  if (e.kind === "card" && e.caption.includes("{subject}")) {
    const s = payload && CARD_SUBJECTS.includes(payload.subject) ? payload.subject : "";
    return e.caption.replace("{subject} ", s ? `${s} ` : "").replace("{subject}", s);
  }
  return e.caption;
}
export const labelFor = (kind, presetKey) => (lookupPreset(kind, presetKey) || {}).label || "";

// Catalog as the client may see it (no verify internals).
export const publicCatalog = () => CATALOG.map(({ id, kind, label, caption }) => ({ id, kind, label, caption }));
