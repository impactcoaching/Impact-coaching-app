"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deletePosingLog, logPosing, sendPosingRound } from "@/app/actions/stage";
import { uploadFile } from "@/lib/upload";
import { NumField } from "@/components/NumField";
import { HOLD_CHOICES, MARK_LABEL, type PoseMark } from "@/lib/stage";
import { cap } from "@/lib/brand";
import { useBrand } from "@/components/BrandProvider";

export type RoundView = {
  id: string;
  sentAt: string;
  video: string | null;
  note: string | null;
  repliedAt: string | null;
  reply: string | null;
  coachNote: string | null;
  feedback: Record<string, PoseMark>;
};

type Log = { id: string; date: string; minutes: number };
const DAY = ["M", "T", "W", "T", "F", "S", "S"];
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export function PosingPractice(props: {
  userId: string;
  today: string;
  weekDates: string[];
  poses: string[];
  hold: number;
  target: { sessions: number | null; minutes: number | null };
  logs: Log[];
  rounds: RoundView[];
  canSend: boolean;
}) {
  const { COACH_NAME, HE, HIS } = useBrand();
  const { poses, target, logs, weekDates, today } = props;
  const [hold, setHold] = useState(props.hold);
  const [live, setLive] = useState(-1);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [manual, setManual] = useState<number | null>(target.minutes ?? 15);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
  };
  useEffect(() => stop, []);

  // Count down the hold; move on to the next pose not yet done.
  useEffect(() => {
    if (live < 0) return stop();
    stop();
    tick.current = setInterval(() => setLeft((s) => s - 1), 1000);
    return stop;
  }, [live]);
  useEffect(() => {
    if (live < 0 || left > 0) return;
    const next = new Set(done).add(live);
    setDone(next);
    const n = poses.findIndex((_, j) => !next.has(j));
    if (n === -1) setLive(-1);
    else {
      setLive(n);
      setLeft(hold);
    }
  }, [left, live, done, poses, hold]);

  function startAt(i: number) {
    if (startedAt == null) setStartedAt(Date.now());
    setLive(i);
    setLeft(hold);
  }
  function restart() {
    setDone(new Set());
    setStartedAt(Date.now());
    setLive(0);
    setLeft(hold);
  }
  const allDone = done.size === poses.length;
  const roundMinutes = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 60000)) : Math.max(1, Math.round((poses.length * hold) / 60));

  function save(minutes: number | null) {
    if (!minutes) return;
    setMsg(null);
    start(async () => {
      const r = await logPosing({ date: today, minutes });
      setMsg(r.error ?? `${minutes} min logged. Nice work.`);
      if (!r.error) {
        setDone(new Set());
        setStartedAt(null);
      }
    });
  }

  const byDay = weekDates.map((d) => logs.filter((l) => l.date === d).reduce((a, l) => a + l.minutes, 0));
  const total = byDay.reduce((a, b) => a + b, 0);
  const sessions = logs.length;
  const goalMins = target.sessions && target.minutes ? target.sessions * target.minutes : null;
  const barMax = Math.max(30, ...byDay, target.minutes ?? 0);

  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>This week</h2>
          {target.sessions ? <span className="chip pink">{COACH_NAME}&apos;s target</span> : null}
        </div>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <span>
            <span className="home-big" style={{ fontSize: 38 }}>
              {sessions}
            </span>
            <span className="muted">{target.sessions ? ` of ${target.sessions} sessions` : sessions === 1 ? " session" : " sessions"}</span>
          </span>
          <span className="muted small num">{goalMins ? `${total} of ${goalMins} min` : `${total} min`}</span>
        </div>
        {target.sessions ? (
          <div className="mbar-track">
            <i style={{ width: `${Math.min(100, (sessions / target.sessions) * 100)}%` }} />
          </div>
        ) : null}
        <div className="st-bars" aria-label="Minutes each day">
          {byDay.map((m, i) => (
            <span key={i} className={weekDates[i] === today ? "today" : ""}>
              <i>
                <em style={{ height: `${Math.min(100, (m / barMax) * 100)}%` }} />
              </i>
              {DAY[i]}
            </span>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 style={{ margin: 0 }}>Practice round</h2>
        <div className="st-timer" aria-live="polite">
          <span className="muted small">{live >= 0 ? poses[live] : allDone ? "Round done" : "Hold each pose, then it moves on"}</span>
          <span className="home-big st-clock num">0:{String(live >= 0 ? Math.max(0, left) : 0).padStart(2, "0")}</span>
          {live >= 0 ? <span className="small muted">Breathe, keep the smile, stay tight.</span> : null}
        </div>
        <div className="seg" role="group" aria-label="Hold time">
          {HOLD_CHOICES.map((s) => (
            <button key={s} type="button" className={hold === s ? "on" : ""} onClick={() => setHold(s)}>
              {s}s
            </button>
          ))}
        </div>
        <div className="stack" style={{ gap: 6 }}>
          {poses.map((p, i) => (
            <button key={p} type="button" className={`st-pose${live === i ? " live" : ""}${done.has(i) ? " done" : ""}`} onClick={() => startAt(i)}>
              <span>
                <b>{p}</b>
                <small>{done.has(i) ? "Done" : live === i ? "Holding now" : "Tap to start here"}</small>
              </span>
              <span className="st-n num">{done.has(i) ? "✓" : live === i ? Math.max(0, left) : ""}</span>
            </button>
          ))}
        </div>
        {allDone ? (
          <button type="button" className="btn primary block" disabled={busy} onClick={() => save(roundMinutes)}>
            Log this session ({roundMinutes} min)
          </button>
        ) : (
          <button type="button" className="btn primary block" onClick={restart}>
            {live >= 0 ? "Restart round" : "Start round"}
          </button>
        )}
        <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
          <label className="field" style={{ flex: 1 }}>
            <span className="small">Practised without the timer? Minutes</span>
            <NumField className="ctl" value={manual} onValue={setManual} min={1} max={240} inputMode="numeric" />
          </label>
          <button type="button" className="btn" disabled={busy || !manual} onClick={() => save(manual)}>
            Log it
          </button>
        </div>
        {msg ? <p className="alert ok small" role="status" style={{ margin: 0 }}>{msg}</p> : null}
        {logs.length ? (
          <details className="small">
            <summary className="muted">This week&apos;s sessions</summary>
            <ul className="st-list">
              {logs.map((l) => (
                <li key={l.id}>
                  <span>
                    {when(l.date + "T12:00:00Z")} · {l.minutes} min
                  </span>
                  <button type="button" className="link small" onClick={() => start(async () => void (await deletePosingLog(l.id)))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {props.canSend ? <SendRound userId={props.userId} /> : null}

      {props.rounds.map((r) => (
        <section key={r.id} className={`card${r.repliedAt ? " home-hot" : ""}`}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>{r.repliedAt ? `${COACH_NAME}'s feedback` : "Your posing round"}</h2>
            <span className="muted small">{when(r.repliedAt ?? r.sentAt)}</span>
          </div>
          {r.repliedAt ? (
            <>
              {r.reply ? <video className="replyvid" src={r.reply} controls playsInline preload="metadata" /> : null}
              {r.coachNote ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.coachNote}</p> : null}
              {Object.keys(r.feedback).length ? (
                <div className="stack" style={{ gap: 4 }}>
                  {Object.entries(r.feedback).map(([pose, mark]) => (
                    <div key={pose} className="row small" style={{ justifyContent: "space-between" }}>
                      <span>{pose}</span>
                      <span className={`chip${mark === "work" ? " warn" : " pink"}`}>{MARK_LABEL[mark]}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {r.video ? (
                <details className="small">
                  <summary className="muted">Your round</summary>
                  <video className="replyvid" src={r.video} controls playsInline preload="metadata" />
                </details>
              ) : null}
            </>
          ) : (
            <>
              {r.video ? <video className="replyvid" src={r.video} controls playsInline preload="metadata" /> : null}
              <span className="small muted">Sent to {COACH_NAME}. {cap(HE)} goes through posing rounds with check-ins, so {HIS} feedback comes with that.</span>
            </>
          )}
        </section>
      ))}
    </>
  );
}

function SendRound({ userId }: { userId: string }) {
  const { COACH_NAME, HIS } = useBrand();
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "uploading" | "sending">("idle");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    setState("uploading");
    const up = await uploadFile("set-videos", userId, file, 200);
    if (up.error || !up.path) {
      setState("idle");
      return setMsg({ error: up.error ?? "The upload didn't work." });
    }
    setState("sending");
    const r = await sendPosingRound({ video_path: up.path, note });
    setState("idle");
    setMsg(r.error ? { error: r.error } : { ok: `Sent to ${COACH_NAME}. ${cap(HIS)} feedback comes with your check-in.` });
    if (!r.error) setNote("");
  }

  return (
    <section className="card">
      <h2 style={{ margin: 0 }}>Send a posing round</h2>
      <span className="small muted">Once a week is plenty. One take, phone propped up, full body in shot. Up to 200 MB.</span>
      <label className="field">
        <span className="small">Anything you want {COACH_NAME} to look at? (optional)</span>
        <input className="ctl" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="e.g. my back pose feels off" />
      </label>
      <input ref={ref} type="file" accept="video/*" hidden onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
      <button type="button" className="btn primary block" disabled={state !== "idle"} onClick={() => ref.current?.click()}>
        {state === "uploading" ? "Uploading…" : state === "sending" ? "Sending…" : "Film or choose a video"}
      </button>
      {msg ? <p className={`alert small ${msg.error ? "error" : "ok"}`} role="status" style={{ margin: 0 }}>{msg.error ?? msg.ok}</p> : null}
    </section>
  );
}
