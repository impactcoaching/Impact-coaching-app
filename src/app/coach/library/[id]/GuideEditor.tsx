"use client";

import { useActionState, useState } from "react";
import { saveGuide } from "@/app/actions/guides";
import { BodyMap } from "@/components/BodyMap";
import { InfoButton } from "@/components/ExerciseGuide";
import { SaveButton } from "@/components/SaveButton";
import { MUSCLE_KEYS, MUSCLE_LABEL, type Guide, type MuscleKey } from "@/lib/muscles";

type Mark = "main" | "also";

/** Adam's editor for an exercise's muscles and written how-to guide. */
export function GuideEditor({ id, name, guide, main, also }: { id: string; name: string; guide: Guide; main: MuscleKey[]; also: MuscleKey[] }) {
  const [state, action] = useActionState(saveGuide, null);
  const [marks, setMarks] = useState<Partial<Record<MuscleKey, Mark>>>(() => ({
    ...Object.fromEntries(also.map((m) => [m, "also"])),
    ...Object.fromEntries(main.map((m) => [m, "main"])),
  }));
  const pick = (m: MuscleKey) => setMarks((s) => ({ ...s, [m]: s[m] === "main" ? "also" : s[m] === "also" ? undefined : "main" }));
  const mainNow = MUSCLE_KEYS.filter((m) => marks[m] === "main");
  const alsoNow = MUSCLE_KEYS.filter((m) => marks[m] === "also");

  return (
    <form action={action} className="stack gedit" style={{ gap: 14 }}>
      <input type="hidden" name="id" value={id} />
      {mainNow.map((m) => (
        <input key={m} type="hidden" name="main" value={m} />
      ))}
      {alsoNow.map((m) => (
        <input key={m} type="hidden" name="also" value={m} />
      ))}

      <section className="card stack" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>Muscles worked</h2>
          <span className="row small muted" style={{ gap: 6, alignItems: "center" }}>
            Client view <InfoButton exerciseId={id} name={name} />
          </span>
        </div>
        <p className="fine">Tap once for main, twice for also works, three times to clear.</p>
        <div className="mpick">
          {MUSCLE_KEYS.map((m) => (
            <button key={m} type="button" className={`mc${marks[m] === "main" ? " p" : marks[m] === "also" ? " s" : ""}`} aria-pressed={!!marks[m]} onClick={() => pick(m)}>
              {MUSCLE_LABEL[m]}
            </button>
          ))}
        </div>
        <BodyMap main={mainNow} also={alsoNow} />
      </section>

      <section className="card stack" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>How to do it</h2>
        <div>
          <label htmlFor="g-setup">Set up</label>
          <textarea id="g-setup" name="setup" className="ctl" rows={2} maxLength={400} defaultValue={guide.setup} />
        </div>
        <div>
          <label htmlFor="g-steps">Steps (one per line)</label>
          <textarea id="g-steps" name="steps" className="ctl" rows={5} defaultValue={guide.steps.join("\n")} />
        </div>
        <div>
          <label htmlFor="g-cues">Key cues (one per line)</label>
          <textarea id="g-cues" name="cues" className="ctl" rows={3} defaultValue={guide.cues.join("\n")} />
        </div>
        <div>
          <label htmlFor="g-mistake">Common mistake</label>
          <textarea id="g-mistake" name="mistake" className="ctl" rows={2} maxLength={300} defaultValue={guide.mistake} />
        </div>
        {state?.error ? (
          <p className="alert error" role="alert" style={{ margin: 0 }}>
            {state.error}
          </p>
        ) : null}
        <SaveButton label="Save guide" />
      </section>
    </form>
  );
}
