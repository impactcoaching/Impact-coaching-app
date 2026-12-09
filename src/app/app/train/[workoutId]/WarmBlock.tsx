"use client";

import { useState } from "react";
import type { Block, Move } from "@/lib/warmups";
import { useBrand } from "@/components/BrandProvider";
import { withCoach } from "@/lib/brand";

export type BlockKind = "warmup" | "cooldown" | "mobility";
const EYEBROW: Record<BlockKind, string> = { warmup: "Before you start", cooldown: "To finish", mobility: "From {coach} · optional" };

/** A warm-up, cool-down or mobility block: tick through each move, or skip the lot. Not part of the set count. */
export function WarmBlock({
  kind,
  block,
  ticked,
  skipped,
  onTick,
  onSkip,
  onDemo,
  hasDemo,
  note,
  adam = true,
}: {
  kind: BlockKind;
  block: Block;
  ticked: Record<string, boolean>;
  skipped: boolean;
  onTick: (k: string) => void;
  onSkip: (skip: boolean) => void;
  onDemo: (m: Move) => void;
  hasDemo: (m: Move) => boolean;
  note?: string | null;
  adam?: boolean;
}) {
  const { COACH_NAME } = useBrand();
  const moves = block.steps.flatMap((s) => s.moves);
  const k = (i: number) => `${kind}:${i}`;
  const doneCount = moves.filter((_, i) => ticked[k(i)]).length;
  const allDone = doneCount === moves.length;
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const fold = kind !== "mobility" && (allDone || skipped) && !open;

  if (fold)
    return (
      <section className="card wu-fold">
        <div>
          <span className="eyebrow">{block.title}</span>
          <div className="small muted">
            {moves.length} moves · {block.minutes} min
          </div>
        </div>
        <button type="button" className={`mini${allDone ? " done" : ""}`} onClick={() => setOpen(true)}>
          {allDone ? "Done ✓" : "Skipped · show"}
        </button>
      </section>
    );

  const limit = kind === "mobility" && !more && moves.length > 3 ? 2 : moves.length;
  let n = -1;
  return (
    <section className="card stack wu-card">
      <div className="wu-head">
        <div>
          <span className="eyebrow">{kind === "mobility" && !adam ? "Optional" : withCoach(EYEBROW[kind], COACH_NAME)}</span>
          <h2>{block.title}</h2>
        </div>
        <span className="wu-time">{kind === "mobility" ? `${block.minutes} min` : `about ${block.minutes} min`}</span>
      </div>
      {block.steps.map((s, si) => (
        <div key={si} className="stack" style={{ gap: 6 }}>
          {s.label ? (
            <div className="wu-step">
              {si + 1} · {s.label}
            </div>
          ) : null}
          <ul className="wu">
            {s.moves.map((m) => {
              n++;
              const i = n;
              if (i >= limit) return null;
              const on = !!ticked[k(i)];
              return (
                <li key={i} className={on ? "done" : undefined}>
                  <span>
                    <b>{m.name}</b>
                    <span className="d">{m.dose}</span>
                  </span>
                  {hasDemo(m) ? (
                    <button type="button" className="mini pink" onClick={() => onDemo(m)} aria-label={`${m.name} demo`}>
                      ▶
                    </button>
                  ) : (
                    <span />
                  )}
                  <button type="button" className="tick" aria-pressed={on} onClick={() => onTick(k(i))} aria-label={`${m.name} done`}>
                    ✓
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {limit < moves.length ? (
        <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setMore(true)}>
          Show {moves.length - limit} more
        </button>
      ) : null}
      {note ? <p className="wu-note">{note}</p> : null}
      {kind !== "mobility" ? (
        <div className="wu-foot">
          <span className="muted small">
            {doneCount} of {moves.length} done
          </span>
          {open ? (
            <button type="button" className="linkbtn small muted" onClick={() => setOpen(false)}>
              Fold away
            </button>
          ) : (
            <button type="button" className="linkbtn small muted" onClick={() => onSkip(true)}>
              Skip {block.title.toLowerCase()}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
