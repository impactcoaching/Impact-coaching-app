"use client";

import { useActionState } from "react";
import { extendTrial, saveCoachLimits, type AdminState } from "@/app/actions/admin";
import { FEATURE_GROUPS } from "@/lib/features";
import { SaveButton } from "@/components/SaveButton";

function Result({ s }: { s: AdminState }) {
  if (!s) return null;
  return s.error ? <p className="alert error small" style={{ margin: 0 }}>{s.error}</p> : <span className="chip pink">{s.ok}</span>;
}

export function LimitsForm({
  coachId,
  cap,
  ai,
  off,
  note,
  isOwner,
}: {
  coachId: string;
  cap: number;
  ai: boolean;
  off: Record<string, boolean>;
  note: string | null;
  isOwner: boolean;
}) {
  const [state, action] = useActionState(saveCoachLimits, null);
  return (
    <form action={action} className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="coach_id" value={coachId} />
      <section className="card stack" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Limits</h2>
        {isOwner ? (
          <input type="hidden" name="client_cap" value={cap} />
        ) : (
          <label className="stack" style={{ gap: 4 }}>
            <span className="small">Most clients they can have</span>
            <input name="client_cap" type="number" inputMode="numeric" min={0} max={1000} defaultValue={cap} style={{ maxWidth: 140 }} />
          </label>
        )}
        <label className="row" style={{ gap: 8 }}>
          <input type="hidden" name="ai_enabled" value="off" />
          <input type="checkbox" name="ai_enabled" value="on" defaultChecked={ai} />
          <span className="small">AI drafting (check-in replies, menu picks)</span>
        </label>
      </section>
      <section className="card stack" style={{ gap: 6 }}>
        <h2 style={{ margin: 0 }}>Features they can use</h2>
        <span className="muted small">Unticked is hidden for them and their clients, whatever their own Settings say.</span>
        {FEATURE_GROUPS.map((g) => (
          <fieldset key={g.name} className="stack" style={{ gap: 4, border: 0, padding: 0, margin: "6px 0 0" }}>
            <legend className="seg-lbl">{g.name}</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 4 }}>
              {g.items.map((i) => (
                <label key={i.key} className="row small" style={{ gap: 8 }}>
                  <input type="checkbox" name={`f_${i.key}`} defaultChecked={off[i.key] !== false} />
                  {i.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </section>
      <section className="card stack" style={{ gap: 6 }}>
        <h2 style={{ margin: 0 }}>Note</h2>
        <span className="muted small">Only you see this.</span>
        <textarea name="admin_note" rows={3} maxLength={2000} defaultValue={note ?? ""} />
      </section>
      <div className="row" style={{ gap: 12 }}>
        <SaveButton label="Save" />
        <Result s={state} />
      </div>
    </form>
  );
}

export function ExtendTrialForm({ coachId }: { coachId: string }) {
  const [state, action] = useActionState(extendTrial, null);
  return (
    <form action={action} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <input type="hidden" name="coach_id" value={coachId} />
      <select name="days" defaultValue="14" aria-label="Days to add">
        <option value="7">7 days</option>
        <option value="14">14 days</option>
        <option value="30">30 days</option>
      </select>
      <button className="btn">Extend free month</button>
      <Result s={state} />
    </form>
  );
}
