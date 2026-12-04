"use client";
// Catalog stickers drawn as inline SVG, keyed by catalog id. No emoji, no image files, no third-party downloads.
import React from "react";

const GOLD = "#E8B33C", INK = "#1B2340", RED = "#D8432F", BLUE = "#3A62D8", GREEN = "#5BA463", SKIN = "#F5CFA0";
const ART = {
  sticker_star: <polygon points="32,6 39,24 58,25 43,37 48,56 32,45 16,56 21,37 6,25 25,24" fill={GOLD} stroke={INK} strokeWidth="3" strokeLinejoin="round" />,
  sticker_thumbsup: <g fill={SKIN} stroke={INK} strokeWidth="3" strokeLinejoin="round"><rect x="10" y="28" width="12" height="26" rx="3" fill={BLUE} /><path d="M26 30 L36 8 C42 8 44 14 41 22 L55 22 C59 22 60 28 57 31 C59 34 58 38 55 40 C57 44 55 48 51 49 C52 53 49 56 45 56 L26 56 Z" /></g>,
  sticker_clew: <g fill="none" stroke={RED} strokeWidth="3.5" strokeLinecap="round"><circle cx="32" cy="32" r="22" fill="#F4E4E0" /><path d="M14 26 C26 36 40 20 52 30" /><path d="M12 38 C26 48 42 30 54 40" /><path d="M20 12 C26 26 40 40 46 52" /></g>,
  sticker_smile: <g stroke={INK} strokeWidth="3" strokeLinecap="round"><circle cx="32" cy="32" r="24" fill={GOLD} /><circle cx="24" cy="26" r="3" fill={INK} /><circle cx="40" cy="26" r="3" fill={INK} /><path d="M20 38 Q32 52 44 38" fill="none" /></g>,
  sticker_clap: <g fill={SKIN} stroke={INK} strokeWidth="3" strokeLinejoin="round"><path d="M14 44 L24 16 C26 12 31 14 30 18 L28 30 L38 20 C41 17 45 20 43 23 L36 36 L46 30 C49 28 52 32 49 35 L38 50 C32 58 20 56 14 44 Z" /><path d="M8 14 L14 20 M54 10 L48 16 M32 4 L32 12" fill="none" stroke={GOLD} strokeLinecap="round" /></g>,
  sticker_book: <g stroke={INK} strokeWidth="3" strokeLinejoin="round"><path d="M32 16 C24 10 14 10 8 12 L8 48 C14 46 24 46 32 52 Z" fill="#fff" /><path d="M32 16 C40 10 50 10 56 12 L56 48 C50 46 40 46 32 52 Z" fill="#EAF0FF" /><path d="M32 16 L32 52" fill="none" /><path d="M14 20 L26 22 M14 28 L26 30 M38 22 L50 20 M38 30 L50 28" fill="none" stroke={BLUE} strokeLinecap="round" /></g>,
  sticker_thread: <g fill="none" strokeLinecap="round"><circle cx="32" cy="32" r="22" fill="#FBF1D6" stroke={INK} strokeWidth="3" /><path d="M14 28 C26 38 40 22 52 32" stroke={GOLD} strokeWidth="4" /><path d="M13 38 C26 48 42 32 53 42" stroke={GOLD} strokeWidth="4" /><path d="M20 14 C26 28 40 42 46 52" stroke={GOLD} strokeWidth="4" /></g>,
  sticker_trophy: <g stroke={INK} strokeWidth="3" strokeLinejoin="round"><path d="M18 8 L46 8 L44 28 C44 36 38 40 32 40 C26 40 20 36 20 28 Z" fill={GOLD} /><path d="M18 14 C8 14 8 28 20 30 M46 14 C56 14 56 28 44 30" fill="none" /><path d="M32 40 L32 50 M20 56 L44 56 L44 50 L20 50 Z" fill={GOLD} /></g>,
  sticker_heart: <path d="M32 54 C8 38 6 22 16 14 C24 8 32 14 32 20 C32 14 40 8 48 14 C58 22 56 38 32 54 Z" fill={RED} stroke={INK} strokeWidth="3" strokeLinejoin="round" />,
  sticker_highfive: <g fill={SKIN} stroke={INK} strokeWidth="3" strokeLinejoin="round"><path d="M20 56 L16 34 C15 30 20 28 22 32 L24 38 L22 14 C22 10 28 10 28 14 L29 30 L30 8 C30 4 36 4 36 8 L36 30 L39 12 C40 8 46 10 45 14 L42 32 L48 22 C50 19 54 22 52 25 L46 42 C44 50 42 56 40 56 Z" /></g>,
};

export const stickerIds = Object.keys(ART);
export function Sticker({ id, size = 56, label }) {
  const art = ART[id];
  if (!art) return <span aria-hidden="true" style={{ display: "inline-block", width: size, height: size, borderRadius: 12, background: "#E4DDD0" }} />;
  return <svg data-testid={`sticker-${id}`} role="img" aria-label={label || id} width={size} height={size} viewBox="0 0 64 64" style={{ display: "block" }}>{art}</svg>;
}
