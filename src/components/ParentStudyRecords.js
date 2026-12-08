"use client";
// Parent Learning tab add-on (issue #177): first-attempt accuracy from the explicit marker, and the list of study sessions.
// "First attempt" = the first time the question was answered. Read-only; renders nothing when the server data is unavailable.
import React from "react";
import { serverGet } from "@/lib/serverClient";
import { fmtSgt } from "@/lib/studyRecordsView";

const card = { background: "#fff", borderRadius: 14, padding: "12px 14px", marginTop: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.05)" };

export default function ParentStudyRecords({ childId, subject }) {
  const [d, setD] = React.useState(null);
  React.useEffect(() => {
    let alive = true; setD(null);
    serverGet("/api/parent/learning-records?child=" + encodeURIComponent(childId) + "&subject=" + encodeURIComponent(subject)).then((r) => { if (alive && r.ok) setD(r); });
    return () => { alive = false; };
  }, [childId, subject]);
  if (!d) return null;
  const fa = d.firstAttempt || {};
  return (
    <div data-testid="study-records">
      <div style={card}>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#1B2340" }}>First attempt accuracy</div>
        <div style={{ fontSize: 11, color: "#6B6F7B", margin: "2px 0 6px" }}>First attempt means the first time a question was answered.</div>
        <div data-testid="first-attempt-note" style={{ fontSize: 11, color: "#6B6F7B", margin: "0 0 6px" }}>Counts the first time each question was answered, right or wrong. The skill chart above counts only answers that were right first time without a hint or a guess, and keeps one result per question, so the two numbers can differ.</div>
        <div data-testid="first-attempt-pct" style={{ fontSize: 13, color: "#1B2340" }}>
          {fa.total ? fa.pct + "% (" + fa.correct + " of " + fa.total + " questions)" : "Not recorded yet"}
        </div>
      </div>
      <div style={card}>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#1B2340", marginBottom: 6 }}>Study sessions ({subject})</div>
        {(d.sessions || []).length === 0 && <div style={{ fontSize: 12, color: "#6B6F7B" }}>No sessions recorded yet.</div>}
        {(d.sessions || []).map((s) => (
          <div key={s.id} data-testid="study-session" style={{ fontSize: 12, color: "#1B2340", padding: "5px 0", borderTop: "1px solid #F0EBDD" }}>
            {fmtSgt(s.startedAt)} to {s.open ? (s.stale ? "not closed" + (s.lastSeenAt ? " (last seen " + fmtSgt(s.lastSeenAt) + ")" : "") : "in progress") : fmtSgt(s.endedAt)} (SGT)
            {"  |  "}{s.activeMin == null ? "active time not recorded" : s.activeMin + " min active"}
            {s.mode ? "  |  " + s.mode : ""}{s.items ? "  |  " + s.items + " questions" : ""}
          </div>
        ))}
      </div>
    </div>
  );
}
