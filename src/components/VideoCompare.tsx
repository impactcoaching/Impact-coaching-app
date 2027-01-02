"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CompareClip } from "@/lib/set-videos-server";
import { useBrand } from "@/components/BrandProvider";

type Props = {
  now: CompareClip;
  earlier: CompareClip[];
  /** Coach only: tap Keep on a clip so the 8-week tidy-up leaves it. Clients just see when it clears. */
  keepAction?: (form: FormData) => Promise<void>;
};

const FRAME = 1 / 30;
const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const load = (c: CompareClip) => c.measure ?? `${c.kg ?? "BW"} kg × ${c.reps ?? "–"}`.replace("BW kg", "Bodyweight");

/**
 * Two set videos of the same exercise side by side: play both together, slow-mo, a frame at a time,
 * and a shared scrubber. "Line up" lets you nudge each clip so the first rep starts together.
 */
export function VideoCompare({ now, earlier, keepAction }: Props) {
  const { COACH_NAME } = useBrand();
  const heaviest = useMemo(() => [...earlier].sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0))[0], [earlier]);
  const firstClip = earlier[earlier.length - 1];
  const [thenPath, setThenPath] = useState(earlier[0]?.path ?? "");
  const then = earlier.find((c) => c.path === thenPath) ?? earlier[0];

  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState<[number, number]>([0, 0]);
  const [off, setOff] = useState<[number, number]>([0, 0]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(true);
  const [lining, setLining] = useState(false);
  const [wide, setWide] = useState<[boolean, boolean]>([false, false]);
  const offRef = useRef(off);
  offRef.current = off;

  const span = Math.max(0.1, Math.min(dur[0] - off[0], dur[1] - off[1]) || Math.max(dur[0], dur[1]));

  const seek = useCallback((to: number) => {
    const [o0, o1] = offRef.current;
    const v = [a.current, b.current];
    v.forEach((el, i) => {
      if (el) el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.05, to + (i ? o1 : o0)));
    });
    setT(Math.max(0, to));
  }, []);

  const pause = useCallback(() => {
    a.current?.pause();
    b.current?.pause();
    setPlaying(false);
  }, []);

  const play = () => {
    if (t >= span - 0.05) seek(0);
    [a.current, b.current].forEach((el) => {
      if (el) {
        el.playbackRate = slow ? 0.5 : 1;
        void el.play().catch(() => setPlaying(false));
      }
    });
    setPlaying(true);
  };

  // Keep the shared clock on the "then" clip, and stop both at the end of the shorter one.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = a.current;
      if (el) {
        const now2 = el.currentTime - offRef.current[0];
        setT(now2);
        if (now2 >= span - 0.03 || el.ended || b.current?.ended) {
          pause();
          return;
        }
        // Nudge the other clip back in step if it drifts.
        const other = b.current;
        if (other && Math.abs(other.currentTime - offRef.current[1] - now2) > 0.12) other.currentTime = now2 + offRef.current[1];
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, span, pause]);

  useEffect(() => {
    [a.current, b.current].forEach((el) => el && (el.playbackRate = slow ? 0.5 : 1));
  }, [slow]);


  const readMeta = useCallback((i: 0 | 1, el: HTMLVideoElement | null) => {
    if (!el || el.readyState < 1) return;
    const d = Number.isFinite(el.duration) ? el.duration : 0;
    setDur((x) => (i ? [x[0], d] : [d, x[1]]));
    setWide((w) => (i ? [w[0], el.videoWidth > el.videoHeight] : [el.videoWidth > el.videoHeight, w[1]]));
  }, []);
  const meta = (i: 0 | 1) => (e: React.SyntheticEvent<HTMLVideoElement>) => readMeta(i, e.currentTarget);
  // The video can load before the page is interactive, so its load event is missed. Read it directly too.
  useEffect(() => {
    readMeta(0, a.current);
    readMeta(1, b.current);
  }, [thenPath, readMeta]);

  const nudge = (i: 0 | 1, by: number) => {
    pause();
    const next: [number, number] = [...offRef.current];
    next[i] = Math.max(0, Math.min((dur[i] || 0) - 0.1, next[i] + by));
    offRef.current = next;
    setOff(next);
    const el = i ? b.current : a.current;
    if (el) el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.05, t + next[i]));
  };

  // A new "then" clip starts from the top, unlined.
  const pick = (c?: CompareClip) => {
    if (!c || c.path === thenPath) return;
    pause();
    offRef.current = [0, 0];
    setOff([0, 0]);
    setLining(false);
    setDur(([, d1]) => [0, d1]);
    seek(0);
    setThenPath(c.path);
  };
  const diff = then && now.kg !== null && then.kg !== null ? Math.round((now.kg - then.kg) * 10) / 10 : null;
  const stacked = wide[0] && wide[1];
  const lined = off[0] > 0 || off[1] > 0;

  if (!then) return <p className="muted">There&apos;s no earlier video of this exercise yet.</p>;

  const pane = (c: CompareClip, i: 0 | 1) => (
    <div className="cv-pane">
      <div className={`cv-vid${i ? " now" : ""}`}>
        <span className="cv-badge">{i ? "Now" : "Then"}</span>
        <video
          key={c.path}
          ref={i ? b : a}
          src={c.url}
          playsInline
          muted
          preload="auto"
          onLoadedMetadata={meta(i)}
          onClick={() => (playing ? pause() : play())}
        />
        <span className="cv-tc">
          {fmtT(Math.max(0, t + off[i]))} / {fmtT(dur[i])}
        </span>
      </div>
      <div className="cv-cap">
        <b>{load(c)}</b>
        <span>
          {c.date} · set {c.set}
          {i && diff ? <span className="cv-up"> · {diff > 0 ? "+" : ""}{diff} kg</span> : null}
        </span>
      </div>
      {lining ? (
        <div className="cv-nudge">
          <button type="button" className="mini" onClick={() => nudge(i, -0.5)}>−½ s</button>
          <button type="button" className="mini" onClick={() => nudge(i, -FRAME)} aria-label="Back a frame">‹</button>
          <button type="button" className="mini" onClick={() => nudge(i, FRAME)} aria-label="Forward a frame">›</button>
          <button type="button" className="mini" onClick={() => nudge(i, 0.5)}>+½ s</button>
        </div>
      ) : null}
    </div>
  );

  const warn = keepAction && !then.kept && then.daysLeft !== null && then.daysLeft <= 14;

  return (
    <div className="cv">
      <div className={`cv-grid${stacked ? " stacked" : ""}`}>
        {pane(then, 0)}
        {pane(now, 1)}
      </div>

      <div className="cv-ctrl">
        <input
          type="range"
          className="cv-scrub"
          min={0}
          max={span}
          step={0.01}
          value={Math.min(t, span)}
          onChange={(e) => {
            pause();
            seek(Number(e.target.value));
          }}
          aria-label="Scrub both videos"
          style={{ ["--p" as string]: `${(Math.min(t, span) / span) * 100}%` }}
        />
        <div className="cv-bar">
          <button type="button" className="cv-r" onClick={() => (pause(), seek(Math.max(0, t - FRAME)))} aria-label="Back a frame">
            ‹
          </button>
          <button type="button" className="cv-play" onClick={() => (playing ? pause() : play())}>
            {playing ? "❚❚ Pause" : "▶ Play both"}
          </button>
          <button type="button" className="cv-r" onClick={() => (pause(), seek(Math.min(span, t + FRAME)))} aria-label="Forward a frame">
            ›
          </button>
          <div className="cv-speed" role="group" aria-label="Speed">
            <button type="button" aria-pressed={slow} onClick={() => setSlow(true)}>
              0.5×
            </button>
            <button type="button" aria-pressed={!slow} onClick={() => setSlow(false)}>
              1×
            </button>
          </div>
        </div>
        <div className="cv-sync small">
          {lining ? (
            <span className="muted">Nudge each video to the start of rep 1, then tap Done.</span>
          ) : (
            <span className="muted">{lined ? <>Lined up <span className="cv-up">✓</span></> : "Both play from the start"}</span>
          )}
          <button type="button" className="link small" onClick={() => (lining ? setLining(false) : (pause(), seek(0), setLining(true)))}>
            {lining ? "Done" : lined ? "Line up again" : "Line up rep 1"}
          </button>
        </div>
      </div>

      {warn && keepAction ? (
        <form action={keepAction} className="cv-keepnote">
          <input type="hidden" name="path" value={then.path} />
          <input type="hidden" name="keep" value="1" />
          <span>
            The {then.date} clip clears {then.daysLeft! <= 0 ? "soon" : `in ${then.daysLeft} day${then.daysLeft === 1 ? "" : "s"}`}. Keep it to compare again later?
          </span>
          <button className="mini pink">Keep</button>
        </form>
      ) : null}

      <section className="card stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Compare {now.date} with…</h3>
        <div className="cv-chips">
          <button type="button" className={`cv-chip${then.path === earlier[0]?.path ? " on" : ""}`} onClick={() => pick(earlier[0])}>
            Last time on video
          </button>
          {heaviest && heaviest.path !== earlier[0]?.path ? (
            <button type="button" className={`cv-chip${then.path === heaviest.path ? " on" : ""}`} onClick={() => pick(heaviest)}>
              Heaviest before
            </button>
          ) : null}
          {firstClip && earlier.length > 1 && firstClip.path !== heaviest?.path ? (
            <button type="button" className={`cv-chip${then.path === firstClip.path ? " on" : ""}`} onClick={() => pick(firstClip)}>
              First video
            </button>
          ) : null}
        </div>
        <ul className="cv-list">
          {earlier.map((c) => {
            const on = c.path === then.path;
            return (
              <li key={c.path} className={on ? "on" : ""}>
                <button type="button" onClick={() => pick(c)} disabled={on}>
                  <span>
                    <b>{load(c)}</b>
                    <span className="d">
                      {c.date} · set {c.set}
                      {c === heaviest && earlier.length > 1 ? " · heaviest" : ""}
                      {c.kept ? " · kept" : c.daysLeft !== null && c.daysLeft <= 14 ? <span className="cv-warn"> · clears {c.clears}</span> : null}
                    </span>
                  </span>
                  <span className={on ? "cv-showing" : "link small"}>{on ? "Showing" : "Use"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {keepAction ? null : <p className="muted small" style={{ margin: 0 }}>Videos clear 8 weeks after the workout, unless {COACH_NAME} keeps them.</p>}
      </section>
    </div>
  );
}
