"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { copyClientPlan } from "@/app/actions/templates";

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" disabled={pending} aria-busy={pending} style={{ alignSelf: "flex-start" }}>
      {pending ? "Copying…" : label}
    </button>
  );
}

/** Duplicate a client's programme or nutrition plan: a new draft for them, or onto another client. */
export function CopyPlan({ kind, clientId, planId, first, targets }: { kind: "training" | "nutrition"; clientId: string; planId: string; first: string; targets: { id: string; label: string }[] }) {
  const [state, action] = useActionState(copyClientPlan, null);
  const what = kind === "training" ? "programme" : "nutrition plan";
  const others = targets.filter((t) => t.id !== clientId);
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="plan_id" value={planId} />
      <label className="field">
        <span>Duplicate this {what} for</span>
        <select className="ctl" name="to_id" defaultValue={clientId}>
          <option value={clientId}>{first} (new draft)</option>
          {others.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {kind === "training" ? (
        <label className="check small">
          <input type="checkbox" name="with_cardio" />
          <span>Copy cardio too (another client only, replaces theirs)</span>
        </label>
      ) : null}
      <Go label="Duplicate" />
      <span className="muted small">Arrives as a draft. Live plans don&apos;t change until you make it live.</span>
      {state?.error ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
