"use client";
// "Friends" button for the island landing bar and Clew home. One summary fetch when it mounts (no polling); renders nothing when Friends is off.
import React, { useEffect, useState } from "react";
import { STUDENT_FRIENDS, SERVER_AUTH } from "@/lib/supabase/config";
import { cqGet } from "@/lib/clewquest/client";
import { badgeCount, badgeLabel, showFriendsEntry } from "@/lib/friendsUi";
import { T, secondaryBtn } from "./Shell";

const btn = { ...secondaryBtn, width: "auto", height: 40, padding: "0 18px", fontSize: 15, borderRadius: 999, position: "relative" };

export default function FriendsButton({ serverId, onOpen, testId = "cq-friends-btn" }) {
  const on = showFriendsEntry({ friendsFlag: STUDENT_FRIENDS, serverAuth: SERVER_AUTH, serverId });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    cqGet("/api/student/friends/summary").then((r) => { if (live && r && r.ok) setN(badgeCount(r)); });
    return () => { live = false; };
  }, [on]);
  if (!on) return null;
  return (
    <button type="button" data-testid={testId} onClick={onOpen} aria-label={n ? `Friends, ${n} new` : "Friends"} style={btn}>
      Friends
      {n > 0 && <span data-testid="cq-friends-badge" style={{ position: "absolute", top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, background: T.error, color: "#fff", fontSize: 12, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>{badgeLabel(n)}</span>}
    </button>
  );
}
