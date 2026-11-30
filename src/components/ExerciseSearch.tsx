"use client";

import { useMemo, useState } from "react";

export type LibExercise = { id: string; name: string; muscle: string; equipment: string[] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Search the exercise library by name or muscle. Forgiving: every word typed must appear somewhere. */
export function ExerciseSearch({ library, onPick, busy }: { library: LibExercise[]; onPick: (e: LibExercise) => void; busy?: boolean }) {
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const words = norm(q).split(" ").filter(Boolean);
    if (!words.length) return [];
    return library
      .filter((e) => {
        const hay = norm(`${e.name} ${e.muscle} ${e.equipment.join(" ")}`);
        return words.every((w) => hay.includes(w.replace(/s$/, "")));
      })
      .slice(0, 8);
  }, [q, library]);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input className="ctl" placeholder="Search, e.g. hip thrust or shoulders" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
      {hits.map((e) => (
        <button key={e.id} type="button" className="rlog" disabled={busy} onClick={() => (onPick(e), setQ(""))} style={{ textAlign: "left", background: "none", border: 0, padding: "6px 0" }}>
          <span>{e.name}</span>
          <span className="muted small">{e.muscle}</span>
        </button>
      ))}
      {q.trim() && !hits.length ? <span className="muted small">Nothing found. Try another word, like the muscle or the kit.</span> : null}
    </div>
  );
}
