"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { getExerciseGuide } from "@/app/actions/guides";
import { BodyMap } from "@/components/BodyMap";
import { DemoPlayer } from "@/components/DemoPlayer";
import { animFor, phase, tint } from "@/lib/exercise-anim";
import { MUSCLE_LABEL, hasGuide, type GuideData, type MuscleKey } from "@/lib/muscles";
import { useBrand } from "@/components/BrandProvider";

/** Main muscles in pink, the others in grey. */
export function MuscleChips({ main, also, max = 4 }: { main: MuscleKey[]; also: MuscleKey[]; max?: number }) {
  const all = [...main.map((m) => [m, true] as const), ...also.map((m) => [m, false] as const)].slice(0, max);
  if (!all.length) return null;
  return (
    <div className="mus">
      {all.map(([m, p]) => (
        <span key={m} className={`mc${p ? " p" : ""}`}>
          {MUSCLE_LABEL[m]}
        </span>
      ))}
    </div>
  );
}

/** The little "i" by an exercise name. Opens the how-to guide. */
export function InfoButton({ exerciseId, name, small }: { exerciseId: string; name: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`info${small ? " sm" : ""}`}
        aria-label={`How to do ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        i
      </button>
      {open ? <GuideSheet exerciseId={exerciseId} name={name} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** A looping placeholder animation, until Adam films his own demo. */
function Animation({ name }: { name: string }) {
  const { ACCENT, ACCENT_RGB } = useBrand();
  const a = animFor(name);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!a) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setT(1.5);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setT((now - start) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [a]);
  if (!a) return null;
  const [k, ph] = phase(t);
  return (
    <div className="exanim">
      {/* The SVG is drawn by our own code from numbers only, never from user text. */}
      <svg viewBox={a.vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true" dangerouslySetInnerHTML={{ __html: tint(a.fn(k), ACCENT, ACCENT_RGB) }} />
      <div className="exanim-foot">
        <span className="exanim-ph">{a.labels[ph]}</span>
        <span>{a.cue}</span>
      </div>
    </div>
  );
}

/** Bottom sheet (side panel on bigger screens) with the written guide and muscles worked. */
export function GuideSheet({ exerciseId, name, onClose }: { exerciseId: string; name: string; onClose: () => void }) {
  const { COACH_NAME, HIM } = useBrand();
  const [g, setG] = useState<GuideData | null | "error">(null);
  const [video, setVideo] = useState(false);

  useEffect(() => {
    let live = true;
    getExerciseGuide(exerciseId)
      .then((d) => live && setG(d ?? "error"))
      .catch(() => live && setG("error"));
    return () => {
      live = false;
    };
  }, [exerciseId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (video && g && g !== "error") return <DemoPlayer exerciseId={exerciseId} name={g.name} cues={g.cues} onClose={() => setVideo(false)} />;

  const d = g && g !== "error" ? g : null;
  const muscles = d && (d.main.length || d.also.length);
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel sheet guide" role="dialog" aria-label={`How to do ${name}`}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="panel-head">
          <div>
            <span className="eyebrow">How to do it</span>
            <h2>{d?.name ?? name}</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {g === null ? <p className="muted small">Loading…</p> : null}
        {g === "error" ? <p className="muted small">This isn&apos;t loading just now. Check your signal and try again.</p> : null}

        {d ? (
          <>
            {d.hasVideo ? (
              <button type="button" className="btn primary block" onClick={() => setVideo(true)}>
                ▶ Watch {COACH_NAME}&apos;s demo
              </button>
            ) : (
              <Animation name={d.name} />
            )}

            {muscles ? (
              <div className="bodyrow">
                <BodyMap main={d.main} also={d.also} />
                <div className="key">
                  {d.main.length ? (
                    <div>
                      <div className="k">Main</div>
                      <MuscleChips main={d.main} also={[]} max={9} />
                    </div>
                  ) : null}
                  {d.also.length ? (
                    <div>
                      <div className="k">Also works</div>
                      <MuscleChips main={[]} also={d.also} max={9} />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {d.guide.setup ? (
              <div className="gsec">
                <h3>Set up</h3>
                <p>{d.guide.setup}</p>
              </div>
            ) : null}
            {d.guide.steps.length ? (
              <div className="gsec">
                <h3>Steps</h3>
                <ol>
                  {d.guide.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            ) : null}
            {d.guide.cues.length ? (
              <div className="gsec">
                <h3>Key cues</h3>
                <ul>
                  {d.guide.cues.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {d.guide.mistake ? (
              <div className="gsec">
                <h3>Common mistake</h3>
                <div className="mist">{d.guide.mistake}</div>
              </div>
            ) : null}
            {d.cues ? (
              <div className="gsec">
                <h3>{COACH_NAME}&apos;s cues</h3>
                <p style={{ whiteSpace: "pre-line" }}>{d.cues}</p>
              </div>
            ) : null}
            {!hasGuide(d.guide) && !d.cues ? <p className="muted small">{COACH_NAME} hasn&apos;t written a guide for this one yet. Ask {HIM} in Messages if you&apos;re unsure.</p> : null}
          </>
        ) : null}
      </aside>
    </>,
    document.body,
  );
}
