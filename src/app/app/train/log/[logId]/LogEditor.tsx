"use client";

import { useState, useTransition } from "react";
import { deleteWorkoutLog, updateWorkoutLog } from "@/app/actions/training";
import { FIELDS, toNumbers, type Measure, type SetNumbers } from "@/lib/athlete";
import { useBrand } from "@/components/BrandProvider";

export type EditSet = SetNumbers & {
  /** What this set logs: kg and reps, or an athlete's seconds, cm or metres. */
  measure: Measure;
  id: string;
  exercise_name: string;
  set_kind: "warmup" | "work";
  set_number: number;
  intensifier_done: boolean;
  position: number;
};

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
const txt = (v: number | null | undefined) => (v != null ? String(Number(v)) : "");
/** The set's one or two boxes, as text. */
const boxesOf = (s: EditSet) =>
  s.measure === "time" ? { a: txt(s.secs), b: "" } : s.measure === "jump" ? { a: txt(s.cm), b: "" } : s.measure === "carry" ? { a: txt(s.weight_kg), b: txt(s.metres) } : { a: txt(s.weight_kg), b: txt(s.reps) };

/** An emptied box has to be saved as empty. Lifts leave the athlete columns alone (they may not be there yet). */
const clearedToo = (m: Measure) => (m === "time" ? { secs: null } : m === "jump" ? { cm: null } : m === "carry" ? { metres: null } : {});

export function LogEditor({ logId, note, sets, readOnly }: { logId: string; note: string | null; sets: EditSet[]; readOnly: boolean }) {
  const { COACH_NAME } = useBrand();
  const [vals, setVals] = useState(() => Object.fromEntries(sets.map((s) => [s.id, boxesOf(s)])));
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
    const was = boxesOf(s);
    return num(v.a) !== num(was.a) || num(v.b) !== num(was.b);
  });
  const dirty = changed.length > 0 || text !== (note ?? "");

  function save() {
    const bad = changed.find((s) => {
      const a = num(vals[s.id].a);
      const b = num(vals[s.id].b);
      return (a != null && (Number.isNaN(a) || a < 0 || a > 1000)) || (b != null && (Number.isNaN(b) || (s.measure === "lift" && !Number.isInteger(b)) || b < 0 || b > 1000));
    });
    if (bad) return setMsg({ error: `Check ${bad.exercise_name}: ${bad.measure === "lift" ? "kg up to 1000, reps as a whole number" : "use a number up to 1000"}.` });
    setMsg(null);
    start(async () => {
      const r = await updateWorkoutLog({ logId, note: text.trim() || null, sets: changed.map((s) => ({ id: s.id, ...clearedToo(s.measure), ...toNumbers(s.measure, num(vals[s.id].a), num(vals[s.id].b)) })) });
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
        groups.map((g) => {
          const f = FIELDS[g.sets[0].measure];
          return (
          <section key={g.name + g.sets[0].id} className="card stack" style={{ gap: 8 }}>
            <h2 style={{ margin: 0 }}>{g.name}</h2>
            <div className="lfix">
              <span />
              <span>{f[0]?.label ?? ""}</span>
              <span>{f[1]?.label ?? ""}</span>
              {g.sets.map((s) => (
                <div key={s.id} className="lfix-row">
                  <b>
                    {s.set_kind === "warmup" ? `Warm-up ${s.set_number}` : `Set ${s.set_number}`}
                    {s.intensifier_done ? <span className="muted"> ⚡</span> : null}
                  </b>
                  {(["a", "b"] as const).map((box, fi) =>
                    f[fi] ? (
                      <input
                        key={box}
                        className="ctl"
                        inputMode={fi === 1 && s.measure === "lift" ? "numeric" : "decimal"}
                        aria-label={`${g.name} set ${s.set_number} ${f[fi].label}`}
                        placeholder={fi === 0 && s.measure === "lift" ? "BW" : "–"}
                        value={vals[s.id][box]}
                        disabled={readOnly}
                        onChange={(e) => setVals({ ...vals, [s.id]: { ...vals[s.id], [box]: e.target.value } })}
                      />
                    ) : (
                      <span key={box} className="muted small">
                        {fi === 0 ? "Done" : ""}
                      </span>
                    ),
                  )}
                </div>
              ))}
            </div>
          </section>
          );
        })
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
