"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { givePlansNow, type GivePlansResult } from "@/app/actions/coach";

function Btn({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary" disabled={pending} aria-busy={pending}>
      {pending ? "Giving…" : label}
    </button>
  );
}

/** One tap gives a trial client the programme and nutrition plan they're missing. Never replaces a live one. */
export function GivePlans({ id, label }: { id: string; label: string }) {
  const [state, action] = useActionState<GivePlansResult, FormData>(givePlansNow, {});
  return (
    <form action={action} className="stack" style={{ gap: 6, alignItems: "flex-end" }}>
      <input type="hidden" name="id" value={id} />
      <Btn label={label} />
      {state.error || state.done ? (
        <span className="small" role={state.error ? "alert" : "status"} style={{ color: state.error ? "var(--pink)" : undefined }}>
          {state.error ?? state.done}
        </span>
      ) : null}
    </form>
  );
}
