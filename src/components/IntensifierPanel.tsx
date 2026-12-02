"use client";

// The intensifier side panel, shared by Adam's builder and a client's own workout builder.
// It sits beside the set (never as rows underneath), and goes straight into the page body:
// inside a frosted card, "fixed" would stick to the card, not the screen.
import { createPortal } from "react-dom";
import { NumField } from "@/components/NumField";
import { INTENSIFIERS, intensifierText, type Intensifier, type IntensifierType } from "@/lib/training";

const LABELS: Record<string, string> = { drops: "Drops", pct: "% lighter each drop", mini: "Mini-sets", rest: "Rest (s)", clusters: "Clusters", reps: "Reps" };

export function IntensifierPanel({
  exerciseName,
  intensifier,
  on,
  onChange,
  onClose,
  seesLabel,
}: {
  exerciseName: string;
  intensifier: Intensifier | null;
  on: "last" | "all";
  onChange: (patch: { intensifier?: Intensifier | null; intensifier_on?: "last" | "all" }) => void;
  onClose: () => void;
  /** e.g. "Sarah sees" or "You'll see". */
  seesLabel: string;
}) {
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-label="Intensifier">
        <div className="panel-head">
          <div>
            <span className="eyebrow">Intensifier</span>
            <h2>{exerciseName}</h2>
          </div>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="choices">
          <label className="choice">
            <input type="radio" checked={!intensifier} onChange={() => onChange({ intensifier: null })} />
            None
          </label>
          {(Object.keys(INTENSIFIERS) as IntensifierType[]).map((t) => (
            <label key={t} className="choice">
              <input type="radio" checked={intensifier?.type === t} onChange={() => onChange({ intensifier: { ...INTENSIFIERS[t].blank } })} />
              {INTENSIFIERS[t].label}
            </label>
          ))}
        </div>
        {intensifier ? (
          <>
            <div className="bx-grid">
              {Object.entries(intensifier)
                .filter(([k]) => k !== "type")
                .map(([k, v]) => (
                  <label key={k}>
                    {LABELS[k] ?? k}
                    <NumField
                      className="ctl num"
                      min={1}
                      fallback={1}
                      value={v as number}
                      onValue={(n) => onChange({ intensifier: { ...intensifier, [k]: n ?? 1 } as Intensifier })}
                    />
                  </label>
                ))}
            </div>
            {intensifier.type !== "cluster" && intensifier.type !== "myo" ? (
              <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                {(["last", "all"] as const).map((o) => (
                  <label key={o} className="choice">
                    <input type="radio" checked={on === o} onChange={() => onChange({ intensifier_on: o })} />
                    {o === "last" ? "Last set only" : "Every set"}
                  </label>
                ))}
              </div>
            ) : null}
            <p className="alert ok small" style={{ margin: 0 }}>
              {seesLabel}: {intensifierText(intensifier, on)}
            </p>
          </>
        ) : null}
        <button type="button" className="btn primary" onClick={onClose}>
          Done
        </button>
      </aside>
    </>,
    document.body,
  );
}
