"use client";

import { useActionState } from "react";
import { saveDietaryRequirements } from "@/app/actions/coach";
import { ALLERGIES, EATS } from "@/lib/options";

/** Coach form to set or correct a client's dietary requirements. */
export function DietaryEdit({ clientId, eats, allergies, other }: { clientId: string; eats: string | null; allergies: string[]; other: string | null }) {
  const [state, action, pending] = useActionState(saveDietaryRequirements, {});
  return (
    <details className="card">
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>Dietary requirements</summary>
      <form action={action} className="stack" style={{ marginTop: 12 }}>
        <input type="hidden" name="id" value={clientId} />
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
            How they eat
          </legend>
          <div className="choices">
            {EATS.map((e) => (
              <label key={e.value} className="choice">
                <input type="radio" name="eats" value={e.value} defaultChecked={(eats ?? "everything") === e.value} />
                {e.label}
                <small>{e.sub}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>
            Allergies or intolerances
          </legend>
          <div className="choices tight">
            {ALLERGIES.map((a) => (
              <label key={a.value} className="choice">
                <input type="checkbox" name="allergies" value={a.value} defaultChecked={allergies.includes(a.value)} />
                {a.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>Anything else</span>
          <textarea className="ctl" name="dietary_needs" rows={2} defaultValue={other ?? ""} />
        </label>
        <span className="muted small">Swap only suggests foods that fit these. Auto plans for trials use how they eat.</span>
        {state.error ? <p className="alert error small">{state.error}</p> : null}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </details>
  );
}
