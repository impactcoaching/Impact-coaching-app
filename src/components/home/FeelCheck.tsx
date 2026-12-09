"use client";

import { useState, useTransition } from "react";
import { saveRecoveryCheck } from "@/app/actions/stage";
import { PERIOD_LABEL, type PeriodAnswer } from "@/lib/stage";
import { useBrand } from "@/components/BrandProvider";

const KEYS = [
  { k: "hunger", label: "Hunger", low: "Not hungry", high: "Starving" },
  { k: "energy", label: "Energy", low: "Flat", high: "Buzzing" },
  { k: "mood", label: "Mood", low: "Low", high: "Great" },
  { k: "sleep", label: "Sleep", low: "Poor", high: "Brilliant" },
] as const;
type Scores = { hunger: number; energy: number; mood: number; sleep: number };

/** A 30 second weekly check after a show. Adam sees it on the client's Stage page. */
export function FeelCheck({ weekStart, saved, askPeriod, readOnly }: { weekStart: string; saved: (Scores & { period: string | null }) | null; askPeriod: boolean; readOnly: boolean }) {
  const { COACH_NAME } = useBrand();
  const [s, setS] = useState<Scores>({ hunger: saved?.hunger ?? 5, energy: saved?.energy ?? 5, mood: saved?.mood ?? 5, sleep: saved?.sleep ?? 5 });
  const [period, setPeriod] = useState<PeriodAnswer | null>((saved?.period as PeriodAnswer | null) ?? null);
  const [editing, setEditing] = useState(!saved);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveRecoveryCheck({ week_start: weekStart, ...s, period: askPeriod ? period : null });
      if (r.error) setMsg(r.error);
      else setEditing(false);
    });
  }

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Weekly feel check</h2>
        <span className="muted small">30 seconds</span>
      </div>
      {!editing ? (
        <>
          <span className="small muted">
            Saved for this week. Hunger {s.hunger}, energy {s.energy}, mood {s.mood}, sleep {s.sleep}
            {askPeriod && period ? `. Period back: ${PERIOD_LABEL[period].toLowerCase()}` : ""}. {COACH_NAME} sees this with your check-in.
          </span>
          {readOnly ? null : (
            <button type="button" className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(true)}>
              Change it
            </button>
          )}
        </>
      ) : (
        <>
          {KEYS.map(({ k, label, low, high }) => (
            <label key={k} className="st-slider">
              <span className="row small" style={{ justifyContent: "space-between" }}>
                <span>{label}</span>
                <b className="num">{s[k]}/10</b>
              </span>
              <input type="range" min={1} max={10} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} />
              <span className="row small muted" style={{ justifyContent: "space-between" }}>
                <span>{low}</span>
                <span>{high}</span>
              </span>
            </label>
          ))}
          {askPeriod ? (
            <div className="stack" style={{ gap: 6 }}>
              <span className="small">Has your period come back?</span>
              <div className="seg">
                {(Object.keys(PERIOD_LABEL) as PeriodAnswer[]).map((p) => (
                  <button key={p} type="button" className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>
                    {PERIOD_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <button type="button" className="btn primary block" disabled={busy || readOnly} onClick={save}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      )}
      {msg ? <p className="alert error small" style={{ margin: 0 }}>{msg}</p> : null}
    </section>
  );
}
