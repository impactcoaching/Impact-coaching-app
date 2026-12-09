"use client";

import { useState, useTransition } from "react";
import { setClientFeature, setCoachFeature } from "@/app/actions/features";
import { FEATURE_GROUPS, type FeatureKey, type FeatureMap, type Features } from "@/lib/features";

function Status({ pending, ok, error }: { pending: boolean; ok: boolean; error: string | null }) {
  if (pending) return <span className="muted small">Saving…</span>;
  if (error) return <span className="alert error small" style={{ margin: 0 }}>{error}</span>;
  return ok ? <span className="chip pink">Saved</span> : null;
}

/** Everyone: one switch per feature. Saves on each tap. */
export function CoachFeatureSwitches({ initial, locked = [] }: { initial: Features; locked?: FeatureKey[] }) {
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flip = (k: FeatureKey) => {
    const before = f;
    const on = !f[k];
    setF({ ...f, [k]: on });
    setOk(false);
    setError(null);
    start(async () => {
      const res = await setCoachFeature(k, on);
      if (res.error) {
        setF(before);
        setError(res.error);
      } else setOk(true);
    });
  };
  return (
    <>
      <div className="fs-status">
        <Status pending={pending} ok={ok} error={error} />
      </div>
      {FEATURE_GROUPS.map((g) => (
        <section key={g.name} className="card stack" style={{ gap: 0 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
            <h2 style={{ margin: 0 }}>{g.name}</h2>
            {"note" in g ? <span className="muted small">{g.note}</span> : null}
          </div>
          {g.items.map((i) => (
            <div key={i.key} className="wu-opt">
              <span>
                <b className="small">{i.label}</b>
                {"hint" in i ? <span className="muted small" style={{ display: "block" }}>{i.hint}</span> : null}
              </span>
              <button type="button" className={`sw${f[i.key] ? "" : " off"}`} role="switch" aria-checked={f[i.key]} aria-label={i.label} disabled={locked.includes(i.key)} onClick={() => flip(i.key)} />
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

/** One client: Same as everyone / On / Off for each feature. Saves on each tap. */
export function ClientFeatureSwitches({ clientId, everyone, initial }: { clientId: string; everyone: Features; initial: FeatureMap }) {
  const [m, setM] = useState(initial);
  const [pending, start] = useTransition();
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = (k: FeatureKey, v: boolean | null) => {
    const before = m;
    const next = { ...m };
    if (v === null) delete next[k];
    else next[k] = v;
    setM(next);
    setOk(false);
    setError(null);
    start(async () => {
      const res = await setClientFeature(clientId, k, v);
      if (res.error) {
        setM(before);
        setError(res.error);
      } else setOk(true);
    });
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <Status pending={pending} ok={ok} error={error} />
      {FEATURE_GROUPS.filter((g) => !("coachOnly" in g && g.coachOnly)).map((g) => (
        <div key={g.name} className="stack" style={{ gap: 0 }}>
          <span className="eyebrow">{g.name}</span>
          {g.items.map((i) => {
            const v = m[i.key];
            return (
              <div key={i.key} className="wu-opt">
                <span>
                  <b className="small">{i.label}</b>
                  <span className="muted small" style={{ display: "block" }}>
                    Everyone: {everyone[i.key] ? "on" : "off"}
                  </span>
                </span>
                <div className="seg" role="group" aria-label={i.label}>
                  <button type="button" className={v === undefined ? "on" : ""} aria-pressed={v === undefined} onClick={() => pick(i.key, null)}>
                    Same
                  </button>
                  <button type="button" className={v === true ? "on" : ""} aria-pressed={v === true} onClick={() => pick(i.key, true)}>
                    On
                  </button>
                  <button type="button" className={v === false ? "on" : ""} aria-pressed={v === false} onClick={() => pick(i.key, false)}>
                    Off
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
