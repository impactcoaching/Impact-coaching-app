"use client";

import { useState, useTransition } from "react";
import { deleteWorkoutLog, updateWorkoutLog } from "@/app/actions/training";
import { useBrand } from "@/components/BrandProvider";

export type EditSet = {
  id: string;
  exercise_name: string;
  set_kind: "warmup" | "work";
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  intensifier_done: boolean;
  position: number;
};

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function LogEditor({ logId, note, sets, readOnly }: { logId: string; note: string | null; sets: EditSet[]; readOnly: boolean }) {
  const { COACH_NAME } = useBrand();
  const [vals, setVals] = useState(() => Object.fromEntries(sets.map((s) => [s.id, { kg: s.weight_kg != null ? String(Number(s.weight_kg)) : "", reps: s.reps != null ? String(s.reps) : "" }])));
  const [text, setText] = useState(note ?? "");
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();

  const groups: { name: string; sets: EditSet[] }[] = [];
  sets.forEach((s) => {
    const g = groups[groups.length - 1];
    if (g && g.name === s.exercise_name) g.sets.push(s);
    else groups.push({ name: s.exercise_name, sets: [s] });
  });

  const changed = sets.filter((s) => {
    const v = vals[s.id];
    return num(v.kg) !== (s.weight_kg != null ? Number(s.weight_kg) : null) || num(v.reps) !== s.reps;
  });
  const dirty = changed.length > 0 || text !== (note ?? "");

  function save() {
    const bad = changed.find((s) => {
      const kg = num(vals[s.id].kg);
      const reps = num(vals[s.id].reps);
      return (kg != null && (Number.isNaN(kg) || kg < 0 || kg > 1000)) || (reps != null && (!Number.isInteger(reps) || reps < 0 || reps > 1000));
    });
    if (bad) return setMsg({ error: `Check ${bad.exercise_name}: kg up to 1000, reps as a whole number.` });
    setMsg(null);
    start(async () => {
      const r = await updateWorkoutLog({ logId, note: text.trim() || null, sets: changed.map((s) => ({ id: s.id, weight_kg: num(vals[s.id].kg), reps: num(vals[s.id].reps) })) });
      setMsg(r);
    });
  }

  return (
    <div className="stack">
      {!readOnly ? (
        <p className="muted small" style={{ margin: 0 }}>
          Put a weight or reps in wrong? Change it here. Your next session&apos;s &ldquo;last time&rdquo; numbers come from this, and {COACH_NAME} sees the update.
        </p>
      ) : null}
      {groups.length ? (
        groups.map((g) => (
          <section key={g.name + g.sets[0].id} className="card stack" style={{ gap: 8 }}>
            <h2 style={{ margin: 0 }}>{g.name}</h2>
            <div className="lfix">
              <span />
              <span>kg</span>
              <span>Reps</span>
              {g.sets.map((s) => (
                <div key={s.id} className="lfix-row">
                  <b>
                    {s.set_kind === "warmup" ? `Warm-up ${s.set_number}` : `Set ${s.set_number}`}
                    {s.intensifier_done ? <span className="muted"> ⚡</span> : null}
                  </b>
                  <input
                    className="ctl"
                    inputMode="decimal"
                    aria-label={`${g.name} set ${s.set_number} kg`}
                    placeholder="BW"
                    value={vals[s.id].kg}
                    disabled={readOnly}
                    onChange={(e) => setVals({ ...vals, [s.id]: { ...vals[s.id], kg: e.target.value } })}
                  />
                  <input
                    className="ctl"
                    inputMode="numeric"
                    aria-label={`${g.name} set ${s.set_number} reps`}
                    placeholder="–"
                    value={vals[s.id].reps}
                    disabled={readOnly}
                    onChange={(e) => setVals({ ...vals, [s.id]: { ...vals[s.id], reps: e.target.value } })}
                  />
                </div>
              ))}
            </div>
          </section>
        ))
      ) : (
        <p className="card muted" style={{ margin: 0 }}>
          No sets were logged in this one.
        </p>
      )}
      <section className="card stack" style={{ gap: 8 }}>
        <label className="field">
          <span>Your note to {COACH_NAME}</span>
          <textarea className="ctl" rows={3} value={text} disabled={readOnly} onChange={(e) => setText(e.target.value)} placeholder="How did it feel?" />
        </label>
      </section>
      {!readOnly ? (
        <>
          <button type="button" className="btn primary" disabled={!dirty || pending} aria-busy={pending} onClick={save} style={{ alignSelf: "flex-start" }}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          {msg?.error ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {msg.error}
            </p>
          ) : msg?.ok && !dirty ? (
            <p className="alert ok small" role="status" style={{ margin: 0 }}>
              {msg.ok}
            </p>
          ) : null}
          <details className="danger-zone">
            <summary>Logged this by mistake?</summary>
            <p className="muted small">This deletes the whole workout, its sets and any videos you added. It can&apos;t be undone.</p>
            {sure ? (
              <form action={deleteWorkoutLog} className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                <input type="hidden" name="id" value={logId} />
                <button className="btn danger">Yes, delete this workout</button>
                <button type="button" className="btn" onClick={() => setSure(false)}>
                  Keep it
                </button>
              </form>
            ) : (
              <button type="button" className="btn danger" onClick={() => setSure(true)}>
                Delete this workout
              </button>
            )}
          </details>
        </>
      ) : null}
    </div>
  );
}
