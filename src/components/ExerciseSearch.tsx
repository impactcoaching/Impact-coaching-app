"use client";

import { useMemo, useState, useTransition } from "react";
import { InfoButton } from "@/components/ExerciseGuide";
import { addOwnExercise } from "@/app/actions/own-plans";
import { exerciseMatches } from "@/lib/exercise-search";
import { MUSCLES } from "@/lib/options";
import { useBrand } from "@/components/BrandProvider";

export type LibExercise = { id: string; name: string; muscle: string; equipment: string[] };

/**
 * Search the exercise library by name or muscle. Forgiving: hyphens, word order and gym shorthand don't matter.
 * With `canCreate`, a client can add their own exercise when it isn't there (only they and Adam see it).
 */
export function ExerciseSearch({ library, onPick, busy, canCreate }: { library: LibExercise[]; onPick: (e: LibExercise) => void; busy?: boolean; canCreate?: boolean }) {
  const { COACH_NAME } = useBrand();
  const [q, setQ] = useState("");
  const [made, setMade] = useState<LibExercise[]>([]);
  const [form, setForm] = useState<{ name: string; muscle: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const all = useMemo(() => [...library, ...made.filter((m) => !library.some((x) => x.id === m.id))], [library, made]);
  const hits = useMemo(() => (q.trim() ? all.filter((e) => exerciseMatches(q, e, e.equipment.join(" "))).slice(0, 8) : []), [q, all]);

  function create() {
    if (!form) return;
    setError(null);
    start(async () => {
      const res = await addOwnExercise({ name: form.name, muscle: form.muscle, equipment: [] });
      if (res.error || !res.exercise) return setError(res.error ?? "That didn't save. Try again.");
      const ex = { ...res.exercise, equipment: res.exercise.equipment ?? [] };
      setMade((m) => [...m, ex]);
      setForm(null);
      setQ("");
      onPick(ex);
    });
  }

  if (form)
    return (
      <div className="stack" style={{ gap: 8 }}>
        <label className="field">
          Exercise name
          <input className="ctl" value={form.name} maxLength={80} placeholder="e.g. Underhand lat pulldown" onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
        </label>
        <label className="field">
          Main muscle group
          <select className="ctl" value={form.muscle} onChange={(e) => setForm({ ...form, muscle: e.target.value })}>
            <option value="" disabled>
              Pick one
            </option>
            {MUSCLES.filter((m) => m !== "Cardio" && m !== "Mobility").map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <span className="muted small">Only you and {COACH_NAME} will see it.</span>
        {error ? (
          <p className="alert error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        ) : null}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn primary" onClick={create} disabled={saving || busy || form.name.trim().length < 2 || !form.muscle}>
            {saving ? "Adding…" : "Add exercise"}
          </button>
          <button type="button" className="btn" onClick={() => setForm(null)} disabled={saving}>
            Back to search
          </button>
        </div>
      </div>
    );

  return (
    <div className="stack" style={{ gap: 8 }}>
      <input className="ctl" placeholder="Search, e.g. hip thrust or shoulders" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
      {hits.map((e) => (
        <div key={e.id} className="rlog" style={{ padding: "6px 0", gap: 8 }}>
          <button type="button" disabled={busy} onClick={() => (onPick(e), setQ(""))} style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "space-between", gap: 8, textAlign: "left", background: "none", border: 0, padding: 0, color: "inherit", font: "inherit" }}>
            <span>{e.name}</span>
            <span className="muted small">{e.muscle}</span>
          </button>
          <InfoButton exerciseId={e.id} name={e.name} small />
        </div>
      ))}
      {q.trim() && !hits.length ? <span className="muted small">Nothing found. Try another word, like the muscle or the kit.</span> : null}
      {canCreate && q.trim() ? (
        <button
          type="button"
          className="btn small"
          disabled={busy}
          onClick={() => {
            const n = q.trim();
            setError(null);
            setForm({ name: n.charAt(0).toUpperCase() + n.slice(1), muscle: "" });
          }}
        >
          {hits.length ? `Not here? Add "${q.trim()}" as your own` : `+ Add "${q.trim()}" as your own exercise`}
        </button>
      ) : null}
    </div>
  );
}
