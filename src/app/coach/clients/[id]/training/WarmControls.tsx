"use client";

import { useState, useTransition } from "react";
import { saveWarmSettings, setWorkoutBlock } from "@/app/actions/training";
import { ALL_MOVES, MOBILITY, MOBILITY_AREAS, type BlockSetting, type Move, type WarmSettings } from "@/lib/warmups";

function Saved({ pending, ok, error }: { pending: boolean; ok: boolean; error: string | null }) {
  if (pending) return <span className="muted small">Saving…</span>;
  if (error) return <span className="alert error small" style={{ margin: 0 }}>{error}</span>;
  return ok ? <span className="chip pink">Saved</span> : null;
}

function Switch({ on, label, hint, onChange }: { on: boolean; label: string; hint?: string; onChange: (v: boolean) => void }) {
  return (
    <div className="wu-opt">
      <span>
        <b className="small">{label}</b>
        {hint ? <span className="muted small" style={{ display: "block" }}>{hint}</span> : null}
      </span>
      <button type="button" className={`sw${on ? "" : " off"}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

/** Adam's switches for one client. Saves on each tap. */
export function ClientWarmSettings({ clientId, initial, first }: { clientId: string; initial: WarmSettings; first: string }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = (next: WarmSettings) => {
    const before = s;
    setS(next);
    setOk(false);
    setError(null);
    start(async () => {
      const res = await saveWarmSettings(clientId, next);
      if (res.error) {
        setS(before);
        setError(res.error);
      } else setOk(true);
    });
  };
  return (
    <div className="card stack" style={{ gap: 6 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>Warm-ups &amp; cool-downs</h2>
        <Saved pending={pending} ok={ok} error={error} />
      </div>
      <Switch on={s.warmups} label="Warm-up before each session" hint="Built from the session's muscles, about 5 min" onChange={(v) => save({ ...s, warmups: v })} />
      <Switch on={s.cooldowns} label="Cool-down after" hint="About 3 min" onChange={(v) => save({ ...s, cooldowns: v })} />
      <Switch on={s.ramp_sets} label="Build-up sets on the first lift" hint="Adds 2 if you haven't set any" onChange={(v) => save({ ...s, ramp_sets: v })} />
      <div className="stack" style={{ gap: 6, paddingTop: 9, borderTop: "1px solid var(--line)" }}>
        <b className="small">Extra mobility for {first} (optional)</b>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {MOBILITY_AREAS.map((a) => {
            const on = s.mobility.includes(a);
            return (
              <button key={a} type="button" className={`mini${on ? " done" : ""}`} aria-pressed={on} onClick={() => save({ ...s, mobility: on ? s.mobility.filter((x) => x !== a) : [...s.mobility, a] })}>
                {MOBILITY[a].label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type Mode = "auto" | "custom" | "off";
const modeOf = (b: BlockSetting): Mode => (!b ? "auto" : "off" in b ? "off" : "custom");

/** One session's warm-up or cool-down: Auto, Custom or Off. */
export function BlockEdit({ onSave, which, initial, auto, extraNames }: { onSave: (setting: BlockSetting) => Promise<{ error?: string }>; which: "warmup" | "cooldown"; initial: BlockSetting; auto: Move[]; extraNames: string[] }) {
  const [mode, setMode] = useState<Mode>(modeOf(initial));
  const [moves, setMoves] = useState<Move[]>(initial && "moves" in initial ? initial.moves : auto);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const options = [...ALL_MOVES, ...extraNames.filter((n) => !ALL_MOVES.some((m) => m.name.toLowerCase() === n.toLowerCase())).map((n) => ({ name: n, dose: "" }))];

  const save = (setting: BlockSetting) => {
    setOk(false);
    setError(null);
    start(async () => {
      const res = await onSave(setting);
      if (res.error) setError(res.error);
      else {
        setOk(true);
        setDirty(false);
      }
    });
  };
  const choose = (m: Mode) => {
    setMode(m);
    if (m === "auto") save(null);
    if (m === "off") save({ off: true });
    if (m === "custom") {
      if (!(initial && "moves" in initial)) setMoves(auto);
      setDirty(true);
      setOk(false);
    }
  };
  const edit = (next: Move[]) => {
    setMoves(next);
    setDirty(true);
    setOk(false);
  };

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="eyebrow">{which === "warmup" ? "Warm-up for this session" : "Cool-down"}</span>
        <Saved pending={pending} ok={ok} error={error} />
      </div>
      <div className="seg3">
        {(["auto", "custom", "off"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => choose(m)}>
            {m === "auto" ? "Auto" : m === "custom" ? "Custom" : "Off"}
          </button>
        ))}
      </div>
      {mode === "auto" ? <p className="muted small" style={{ margin: 0 }}>{auto.map((m) => m.name).join(" · ")}</p> : null}
      {mode === "custom" ? (
        <>
          <ul className="wu wu-edit">
            {moves.map((m, i) => (
              <li key={i}>
                <span className="stack" style={{ gap: 4 }}>
                  <b>{m.name}</b>
                  <input className="ctl" value={m.dose} placeholder="e.g. 10 each side" maxLength={80} onChange={(e) => edit(moves.map((x, j) => (j === i ? { ...x, dose: e.target.value } : x)))} aria-label={`${m.name} amount`} />
                </span>
                <button type="button" className="mini" onClick={() => edit(moves.filter((_, j) => j !== i))} aria-label={`Remove ${m.name}`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <select className="ctl" value={pick} onChange={(e) => setPick(e.target.value)} style={{ flex: "1 1 200px" }} aria-label="Add a move">
              <option value="">Add a move…</option>
              {options.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mini"
              disabled={!pick || moves.length >= 12}
              onClick={() => {
                const m = options.find((o) => o.name === pick);
                if (m) edit([...moves, { ...m }]);
                setPick("");
              }}
            >
              + Add
            </button>
            {dirty ? (
              <button type="button" className="btn primary small" disabled={pending || !moves.length} onClick={() => save({ moves: moves.map((m) => ({ name: m.name, dose: m.dose.trim() })) })}>
                Save
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function SessionBlocks({
  workoutId,
  warmup,
  cooldown,
  autoWarm,
  autoCool,
  extraNames,
  settings,
}: {
  workoutId: string;
  warmup: BlockSetting;
  cooldown: BlockSetting;
  autoWarm: Move[];
  autoCool: Move[];
  extraNames: string[];
  settings: WarmSettings;
}) {
  return (
    <div className="stack" style={{ gap: 10, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
      {settings.warmups ? <BlockEdit onSave={(b) => setWorkoutBlock(workoutId, "warmup", b)} which="warmup" initial={warmup} auto={autoWarm} extraNames={extraNames} /> : <span className="muted small">Warm-ups are off for this client.</span>}
      {settings.cooldowns ? <BlockEdit onSave={(b) => setWorkoutBlock(workoutId, "cooldown", b)} which="cooldown" initial={cooldown} auto={autoCool} extraNames={extraNames} /> : <span className="muted small">Cool-downs are off for this client.</span>}
    </div>
  );
}
