"use client";

import { startTransition, useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveLead } from "@/app/actions/leads";
import { useZoneCookie } from "@/components/tasks/TaskForm";
import { DEFAULT_REMIND, LEAD_SOURCES, REMIND_IN, type Lead } from "@/lib/leads";

/** Add a lead, or edit one's details. What's typed stays put if something needs fixing. */
export function LeadForm({ lead }: { lead?: Lead }) {
  useZoneCookie();
  const [state, action, pending] = useActionState(saveLead, null);
  const router = useRouter();
  const added = !lead && !!state && "ok" in state;
  useEffect(() => {
    if (added) router.push("/coach/leads");
  }, [added, router]);
  return (
    <form
      className="lead-form"
      onSubmit={(e) => {
        // Not action={}: React empties a form after its action, which would lose what was typed when something needs fixing.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {lead ? <input type="hidden" name="id" value={lead.id} /> : null}
      <label>
        <span>Name</span>
        <input className="ctl" name="name" required maxLength={80} defaultValue={lead?.name} autoComplete="off" />
        <small>First name and initial is enough.</small>
      </label>
      <label>
        <span>How to reach them</span>
        <input className="ctl" name="contact" maxLength={160} defaultValue={lead?.contact ?? ""} placeholder="@handle or email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <small>Their Instagram handle, or the email they gave you.</small>
      </label>
      <fieldset>
        <legend>Where they found you</legend>
        <div className="lead-picks">
          {LEAD_SOURCES.map((s) => (
            <label key={s.value}>
              <input type="radio" name="source" value={s.value} required defaultChecked={(lead?.source ?? "instagram") === s.value} />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        <span>What they want</span>
        <input className="ctl" name="wants" maxLength={200} defaultValue={lead?.wants ?? ""} autoComplete="off" />
        <small>Goals only. Keep health details out.</small>
      </label>
      {lead ? null : (
        <fieldset>
          <legend>Remind me in</legend>
          <div className="lead-picks">
            {REMIND_IN.map((r) => (
              <label key={r.days}>
                <input type="radio" name="days" value={r.days} defaultChecked={r.days === DEFAULT_REMIND} />
                <span>{r.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {state && "error" in state ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
      <button className="btn primary block" disabled={pending || added} aria-busy={pending || added}>
        {pending || added ? "Saving…" : lead ? "Save changes" : "Save lead"}
      </button>
    </form>
  );
}
