"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { draftNutrition, draftProgramme, reviseProgramme, type AiFormResult } from "@/app/actions/ai";
import { STYLES, type Style } from "@/lib/nutrition";

function Go({ label, busy = "Drafting… this takes up to a minute" }: { label: string; busy?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary" disabled={pending} aria-busy={pending} style={{ alignSelf: "flex-start" }}>
      {pending ? busy : label}
    </button>
  );
}

/** "Draft with AI" for the coach. Saves a new draft that the client can't see until Adam makes it live. */
export function AiDraft({ kind, clientId, first, style, aiOn }: { kind: "training" | "nutrition"; clientId: string; first: string; style?: Style; aiOn: boolean }) {
  const [state, action] = useActionState<AiFormResult, FormData>(kind === "training" ? draftProgramme : draftNutrition, null);
  // Starts on the style they have now, but any style can be drafted (e.g. a meal plan for a client on macros).
  const [pick, setPick] = useState<Style>(style ?? "macros");
  const goLabel = kind === "training" ? "Draft a programme" : pick === "plan" ? "Draft a meal plan" : "Draft targets";
  return (
    <details className="card aidraft">
      <summary className="row" style={{ justifyContent: "space-between", cursor: "pointer" }}>
        <span>
          <span className="eyebrow">✨ Draft with AI</span>
          <br />
          <span className="small muted">{kind === "training" ? "A first go at a programme, from their sign-up answers and gym kit." : "A first go at a meal plan or targets, from their sign-up answers."}</span>
        </span>
      </summary>
      {!aiOn ? (
        <p className="muted small" style={{ margin: 0 }}>
          Not switched on yet. Add ANTHROPIC_API_KEY in Vercel to turn it on.
        </p>
      ) : (
        <form action={action} className="stack" style={{ gap: 10 }}>
          <input type="hidden" name="client_id" value={clientId} />
          {kind === "nutrition" ? (
            <>
              <input type="hidden" name="style" value={pick} />
              <div className="stack" style={{ gap: 6 }}>
                <span className="small">What to draft</span>
                <div className="seg" role="group" aria-label="What to draft" style={{ alignSelf: "flex-start" }}>
                  {(Object.keys(STYLES) as Style[]).map((s) => (
                    <button key={s} type="button" className={pick === s ? "on" : ""} aria-pressed={pick === s} onClick={() => setPick(s)}>
                      {STYLES[s].label}
                    </button>
                  ))}
                </div>
                {pick === "plan" ? <span className="muted small">Full meals with amounts, built to the targets they have now if there are any. Once it&apos;s live they see the meals and can still log against the targets.</span> : null}
              </div>
            </>
          ) : null}
          <label className="field">
            <span>
              Your brief <span className="hint">(optional)</span>
            </span>
            <textarea
              className="ctl"
              name="brief"
              rows={2}
              placeholder={kind === "training" ? "e.g. 4-day upper/lower, glute focus, keep it under an hour" : pick === "plan" ? "e.g. 4 meals a day, quick lunches, no fish" : "e.g. 300 kcal deficit, higher carbs on leg days"}
            />
          </label>
          <p className="muted small" style={{ margin: 0 }}>
            It saves as a new draft. {first} keeps seeing their current {kind === "training" ? "programme" : "plan"} until you check this one and make it live.
            {kind === "nutrition" ? " Sodium and water are left blank for you to set." : ""} The AI sees {first}&apos;s goal, stats, injuries, health notes and food needs, but not their name or contact details.
          </p>
          <Go label={goLabel} />
          {state?.error ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {state.error}
            </p>
          ) : null}
        </form>
      )}
    </details>
  );
}

/** "Revise with AI": one change to the programme on screen, made in place. No need to draft a new one. */
export function AiRevise({ programmeId, workoutId, live, first }: { programmeId: string; workoutId?: string; live: boolean; first: string }) {
  const [state, action] = useActionState<AiFormResult, FormData>(reviseProgramme, null);
  return (
    <details className="aidraft">
      <summary className="row" style={{ cursor: "pointer" }}>
        <span className="eyebrow">✨ Revise with AI</span>
      </summary>
      <form action={action} className="stack" style={{ gap: 10, marginTop: 10 }}>
        <input type="hidden" name="programme_id" value={programmeId} />
        {workoutId ? <input type="hidden" name="w" value={workoutId} /> : null}
        <textarea className="ctl" name="change" rows={2} required minLength={3} maxLength={1500} placeholder="e.g. Fewer sets on legs. Swap RDLs for something knee-friendly on Day 2." />
        {live ? <p className="muted small" style={{ margin: 0 }}>This one&apos;s live: {first} sees the changes straight away.</p> : null}
        <Go label="Revise" busy="Revising… up to a minute" />
        {state?.error ? (
          <p className="alert error small" role="alert" style={{ margin: 0 }}>
            {state.error}
          </p>
        ) : null}
      </form>
    </details>
  );
}
