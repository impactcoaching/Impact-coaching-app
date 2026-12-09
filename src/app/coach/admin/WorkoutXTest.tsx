"use client";

import { useState } from "react";
import { testWorkoutX } from "@/app/actions/demos";

/** Try the WorkoutX key once and show the answer, so a change in their API shows up straight away. */
export function WorkoutXTest() {
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <span className="eyebrow">Stock demos</span>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setOut(await testWorkoutX());
          } catch {
            setOut("That didn't run. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Testing…" : "Test WorkoutX key"}
      </button>
      {out ? (
        <pre className="small" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0, maxHeight: 360, overflow: "auto" }}>
          {out}
        </pre>
      ) : null}
    </div>
  );
}
