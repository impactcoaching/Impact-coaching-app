"use client";

import { InfoButton } from "@/components/ExerciseGuide";
import { useState, useTransition } from "react";
import { saveOwnWorkout } from "@/app/actions/own-plans";
import { NumField } from "@/components/NumField";
import { ExerciseSearch, type LibExercise } from "@/components/ExerciseSearch";
import { SETS, isAbs, workingSets } from "@/lib/own-plans";
import { IntensifierPanel } from "@/components/IntensifierPanel";
import { INTENSIFIERS, type Intensifier } from "@/lib/training";
import { useBrand } from "@/components/BrandProvider";

export type BuilderRow = { exercise_id: string; name: string; muscle: string; work_sets: number; reps_min: number; reps_max: number; rest_seconds: number; intensifier: Intensifier | null; intensifier_on: "last" | "all" };

export function OwnWorkoutBuilder({ id, startName, startRows, library }: { id: string | null; startName: string; startRows: BuilderRow[]; library: LibExercise[] }) {
  const { COACH_NAME } = useBrand();
  const [name, setName] = useState(startName);
  const [rows, setRows] = useState<BuilderRow[]>(startRows);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [panel, setPanel] = useState<number | null>(null);
  const sets = workingSets(rows);
  const over = sets > SETS.max;
  const patch = (i: number, p: Partial<BuilderRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const next = rs.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  function save() {
    setError(null);
    start(async () => {
      const res = await saveOwnWorkout({ id, name, exercises: rows.map(({ exercise_id, work_sets, reps_min, reps_max, rest_seconds, intensifier, intensifier_on }) => ({ exercise_id, work_sets, reps_min, reps_max, rest_seconds, intensifier, intensifier_on })) });
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="stack">
      <label className="field">
        Name
        <input className="ctl" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Push day" />
      </label>
      <div className={`alert${over ? " error" : ""}`}>
        <b className="num">{sets} working sets</b>
        {over
          ? ` · take it down to ${SETS.max} or fewer. Fewer, harder sets build more than lots of tired ones.`
          : sets > SETS.typical
            ? ` · good. ${COACH_NAME}'s sessions usually come to about ${SETS.typical}, and ${SETS.max} is the most.`
            : ` · up to ${SETS.max}, usually about ${SETS.typical}. Abs don't count.`}
      </div>
      {rows.map((r, i) => (
        <div key={`${r.exercise_id}-${i}`} className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span className="nm">
              <b>
                {i + 1}. {r.name}
                {isAbs(r) ? <span className="muted small"> · abs</span> : null}
              </b>
              <InfoButton exerciseId={r.exercise_id} name={r.name} small />
            </span>
            <div className="row" style={{ gap: 4 }}>
              <button type="button" className="btn small" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}>
                ↑
              </button>
              <button type="button" className="btn small" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>
                ↓
              </button>
              <button type="button" className="btn small" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
            <label className="field">
              Sets
              <NumField className="ctl" value={r.work_sets} onValue={(n) => patch(i, { work_sets: n ?? 1 })} fallback={3} min={1} max={8} inputMode="numeric" />
            </label>
            <label className="field">
              Reps from
              <NumField className="ctl" value={r.reps_min} onValue={(n) => patch(i, { reps_min: n ?? 1 })} fallback={8} min={1} max={100} inputMode="numeric" />
            </label>
            <label className="field">
              to
              <NumField className="ctl" value={r.reps_max} onValue={(n) => patch(i, { reps_max: n ?? 1 })} fallback={12} min={1} max={100} inputMode="numeric" />
            </label>
            <label className="field">
              Rest (s)
              <NumField className="ctl" value={r.rest_seconds} onValue={(n) => patch(i, { rest_seconds: n ?? 0 })} fallback={90} min={0} max={600} inputMode="numeric" />
            </label>
          </div>
          {/* The intensifier sits beside the set, opening a side panel. */}
          <div className="setrow">
            <div className="sum">
              <b>
                {r.work_sets} × {r.reps_min === r.reps_max ? r.reps_min : `${r.reps_min}–${r.reps_max}`}
              </b>
              {r.rest_seconds ? ` · ${r.rest_seconds} s rest` : ""}
            </div>
            <button type="button" className={`inttab${r.intensifier ? " on" : ""}`} onClick={() => setPanel(i)}>
              {r.intensifier ? `⚡ ${INTENSIFIERS[r.intensifier.type].label}` : "+ Intensifier"}
            </button>
          </div>
        </div>
      ))}
      {panel !== null && rows[panel] ? (
        <IntensifierPanel
          exerciseName={rows[panel].name}
          intensifier={rows[panel].intensifier}
          on={rows[panel].intensifier_on}
          onChange={(p) => patch(panel, p)}
          onClose={() => setPanel(null)}
          seesLabel="You'll see"
        />
      ) : null}
      <div className="card stack" style={{ gap: 8 }}>
        <span className="eyebrow">Add an exercise</span>
        <ExerciseSearch
          library={library}
          canCreate
          onPick={(e) => setRows((rs) => [...rs, { exercise_id: e.id, name: e.name, muscle: e.muscle, work_sets: SETS.sets, reps_min: isAbs(e) ? 12 : SETS.repsMin, reps_max: isAbs(e) ? 15 : SETS.repsMax, rest_seconds: isAbs(e) ? 60 : SETS.rest, intensifier: null, intensifier_on: "last" }])}
        />
      </div>
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="button" className="btn primary" onClick={save} disabled={saving || over || !rows.length || !name.trim()}>
        {saving ? "Saving…" : "Save workout"}
      </button>
    </div>
  );
}
