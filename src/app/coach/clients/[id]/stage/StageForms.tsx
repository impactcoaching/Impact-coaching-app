"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { replyPosingRound, savePosingSettings, saveRecovery, saveShowDate } from "@/app/actions/stage";
import { uploadFile } from "@/lib/upload";
import { VideoRecorder } from "@/components/VideoRecorder";
import { NumField } from "@/components/NumField";
import { HOLD_CHOICES, MARK_LABEL, draftSteps, type PoseMark, type RecoveryPlan, type RecoveryStep } from "@/lib/stage";
import { addDays } from "@/lib/nutrition";
import { COMP_PHASES, DIVISIONS, FEDERATIONS } from "@/lib/options";

type R = { error?: string; ok?: string } | null;

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary" disabled={pending} style={{ alignSelf: "flex-start" }}>
      {pending ? "Saving…" : label}
    </button>
  );
}
function Note({ state }: { state: R }) {
  if (state?.error) return <p className="alert error small" role="alert" style={{ margin: 0 }}>{state.error}</p>;
  if (state?.ok) return <p className="alert ok small" role="status" style={{ margin: 0 }}>{state.ok}</p>;
  return null;
}

export function ShowDateForm({ clientId, value, fromSignUp, federation, division, phase }: { clientId: string; value: string | null; fromSignUp: string | null; federation?: string | null; division?: string | null; phase?: string | null }) {
  const [state, action] = useActionState<R, FormData>(saveShowDate, null);
  const withClass = federation !== undefined;
  return (
    <form action={action} className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
      <input type="hidden" name="client_id" value={clientId} />
      {withClass ? (
        <>
          <label className="field" style={{ flex: "1 1 150px" }}>
            <span>Federation</span>
            <select className="ctl" name="federation" defaultValue={federation ?? ""}>
              <option value="">Not set</option>
              {FEDERATIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ flex: "1 1 150px" }}>
            <span>Class</span>
            <select className="ctl" name="division" defaultValue={division ?? ""}>
              <option value="">Not set</option>
              {DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ flex: "1 1 150px" }}>
            <span>Phase</span>
            <select className="ctl" name="comp_phase" defaultValue={phase ?? ""}>
              <option value="">Not set</option>
              {COMP_PHASES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
      <label className="field" style={{ flex: "0 1 220px" }}>
        <span>Show date</span>
        <input className="ctl" type="date" name="show_date" defaultValue={value ?? fromSignUp ?? ""} />
      </label>
      <Submit label="Save" />
      {!value && fromSignUp ? <span className="muted small">From their sign-up</span> : null}
      <Note state={state} />
    </form>
  );
}

export function PosingSettingsForm({ clientId, sessions, minutes, hold }: { clientId: string; sessions: number | null; minutes: number | null; hold: number }) {
  const [state, action] = useActionState<R, FormData>(savePosingSettings, null);
  return (
    <form action={action} className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="client_id" value={clientId} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <label className="field" style={{ flex: "1 1 110px" }}>
          <span>Sessions a week</span>
          <input className="ctl" name="posing_sessions" inputMode="numeric" defaultValue={sessions ?? ""} placeholder="None set" />
        </label>
        <label className="field" style={{ flex: "1 1 110px" }}>
          <span>Minutes each</span>
          <input className="ctl" name="posing_minutes" inputMode="numeric" defaultValue={minutes ?? ""} placeholder="e.g. 15" />
        </label>
        <label className="field" style={{ flex: "1 1 110px" }}>
          <span>Hold (seconds)</span>
          <select className="ctl" name="posing_hold_s" defaultValue={String(hold)}>
            {HOLD_CHOICES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Submit label="Save posing target" />
      <Note state={state} />
    </form>
  );
}

/** Pose-by-pose marks, a note and an optional video reply to one posing round. */
export function PoseReview({ id, clientId, first, poses, initial, note: initialNote }: { id: string; clientId: string; first: string; poses: string[]; initial: Record<string, PoseMark>; note: string | null }) {
  const [marks, setMarks] = useState<Record<string, PoseMark>>(initial);
  const [note, setNote] = useState(initialNote ?? "");
  const [video, setVideo] = useState<{ path?: string; uploading: boolean } | null>(null);
  const [msg, setMsg] = useState<R>(null);
  const [busy, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    setVideo({ uploading: true });
    const r = await uploadFile("checkin-replies", clientId, file, 200);
    if (r.error || !r.path) {
      setVideo(null);
      setMsg({ error: r.error ?? "Upload failed." });
    } else setVideo({ path: r.path, uploading: false });
  }
  function send() {
    setMsg(null);
    start(async () => setMsg(await replyPosingRound({ id, feedback: marks, coach_note: note, reply_video_path: video?.path ?? null })));
  }
  const toggle = (p: string, m: PoseMark) =>
    setMarks((cur) => {
      const next = { ...cur };
      if (next[p] === m) delete next[p];
      else next[p] = m;
      return next;
    });

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="stack" style={{ gap: 4 }}>
        {poses.map((p) => (
          <div key={p} className="row small" style={{ justifyContent: "space-between", gap: 8, borderBottom: "1px solid var(--line)", padding: "6px 0" }}>
            <span>{p}</span>
            <span className="row" style={{ gap: 6 }}>
              {(["good", "work"] as PoseMark[]).map((m) => (
                <button key={m} type="button" className={`chip${marks[p] === m ? (m === "good" ? " pink" : " warn") : ""}`} aria-pressed={marks[p] === m} onClick={() => toggle(p, m)}>
                  {MARK_LABEL[m]}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      <label className="field">
        <span>Note to {first}</span>
        <textarea className="ctl" rows={3} value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} placeholder="What to practise this week" />
      </label>
      <input ref={ref} type="file" accept="video/*" hidden onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {video?.uploading ? <span className="btn">Uploading video…</span> : video?.path ? <span className="chip pink">Video added ✓</span> : null}
        <VideoRecorder id={`posing-${id}`} back="Back to posing" onDone={(f) => void onFile(f)} disabled={video?.uploading} />
        <button type="button" className="btn" onClick={() => ref.current?.click()} disabled={video?.uploading}>
          {video?.path ? "Change video" : "Upload a video"}
        </button>
        <button type="button" className="btn primary" disabled={busy || video?.uploading} onClick={send}>
          {busy ? "Sending…" : `Send to ${first}`}
        </button>
      </div>
      <Note state={msg} />
    </div>
  );
}

/** Weekly calorie steps after a show. Starts from a draft (start figure + a step each week) that Adam edits. */
export function RecoveryEditor({ clientId, plan, defaultStart, defaultKcal }: { clientId: string; plan: RecoveryPlan | null; defaultStart: string; defaultKcal: number | null }) {
  const [start, setStart] = useState(plan?.start_date ?? defaultStart);
  const [steps, setSteps] = useState<RecoveryStep[]>(plan?.steps?.length ? plan.steps : draftSteps(8, defaultKcal ?? 1800, 100));
  const [low, setLow] = useState<number | null>(plan?.expected_low ?? null);
  const [high, setHigh] = useState<number | null>(plan?.expected_high ?? null);
  const [live, setLive] = useState(plan?.is_live ?? false);
  const [first, setFirst] = useState<number | null>(steps[0]?.kcal ?? 1800);
  const [step, setStep] = useState<number | null>(100);
  const [msg, setMsg] = useState<R>(null);
  const [busy, go] = useTransition();

  const set = (i: number, patch: Partial<RecoveryStep>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  function save() {
    setMsg(null);
    go(async () => setMsg(await saveRecovery({ client_id: clientId, start_date: start, steps, expected_low: low, expected_high: high, is_live: live })));
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="field" style={{ flex: "1 1 150px" }}>
          <span>Starts</span>
          <input className="ctl" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field" style={{ flex: "1 1 90px" }}>
          <span>Weeks</span>
          <select
            className="ctl"
            value={steps.length}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSteps((s) => (n <= s.length ? s.slice(0, n) : [...s, ...Array.from({ length: n - s.length }, () => ({ kcal: s[s.length - 1]?.kcal ?? null, note: null }))]));
            }}
          >
            {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="ci">
        <summary>
          <span className="small">Fill the weeks for me</span>
        </summary>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end", paddingTop: 8 }}>
          <label className="field" style={{ flex: "1 1 110px" }}>
            <span>Week 1 kcal</span>
            <NumField className="ctl" value={first} onValue={setFirst} min={800} max={6000} inputMode="numeric" />
          </label>
          <label className="field" style={{ flex: "1 1 110px" }}>
            <span>Up each week</span>
            <NumField className="ctl" value={step} onValue={setStep} min={0} max={500} inputMode="numeric" />
          </label>
          <button type="button" className="btn" onClick={() => setSteps(draftSteps(steps.length, first ?? 1800, step ?? 0))}>
            Fill
          </button>
        </div>
      </details>
      <div className="stack" style={{ gap: 6 }}>
        {steps.map((s, i) => (
          <div key={i} className="st-rsteps">
            <span className="small muted">Week {i + 1}</span>
            <NumField className="ctl" aria-label={`Week ${i + 1} kcal`} value={s.kcal} onValue={(n) => set(i, { kcal: n })} min={800} max={6000} inputMode="numeric" />
            <input className="ctl" aria-label={`Week ${i + 1} note`} value={s.note ?? ""} maxLength={200} placeholder="Note (optional)" onChange={(e) => set(i, { note: e.target.value || null })} />
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="field" style={{ flex: "1 1 120px" }}>
          <span>Expected range by week {steps.length}, low (kg)</span>
          <NumField className="ctl" value={low} onValue={setLow} min={25} max={350} decimal inputMode="decimal" />
        </label>
        <label className="field" style={{ flex: "1 1 120px" }}>
          <span>High (kg)</span>
          <NumField className="ctl" value={high} onValue={setHigh} min={25} max={350} decimal inputMode="decimal" />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
        <span>Show it on their Home from {start ? new Date(start + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "the start date"} to {start ? new Date(addDays(start, steps.length * 7 - 1) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : ""}</span>
      </label>
      <button type="button" className="btn primary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save recovery plan"}
      </button>
      <Note state={msg} />
    </div>
  );
}
