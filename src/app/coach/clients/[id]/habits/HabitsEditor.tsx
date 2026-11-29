"use client";

import { useState } from "react";
import { MAX_HABITS, habitRule, type Habit } from "@/lib/home";

const UNITS = ["cups", "shots", "glasses", "portions", "minutes", "pages", "times"];

const newId = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Adam's habit list for one client: tick-off or counted (at least / no more than), each pinned to Home or not. */
export function HabitsEditor({ initial, first }: { initial: Habit[]; first: string }) {
  const [list, setList] = useState<Habit[]>(initial);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Habit["kind"]>("tick");
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState("");
  const [err, setErr] = useState("");

  const add = () => {
    const t = text.trim();
    if (!t) return setErr("Write the habit first.");
    if (list.length >= MAX_HABITS) return setErr(`Up to ${MAX_HABITS} habits.`);
    const n = Number(target);
    if (kind !== "tick" && !(n >= 1)) return setErr("Add the number for a counted habit, e.g. 2.");
    setList((l) => [...l, { id: newId(), text: t.slice(0, 140), kind, pinned: true, ...(kind !== "tick" ? { target: Math.round(n * 10) / 10, unit: unit.trim().slice(0, 30) || "times" } : {}) }]);
    setText("");
    setTarget("");
    setUnit("");
    setErr("");
  };
  const update = (i: number, patch: Partial<Habit>) => setList((l) => l.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  const move = (i: number, d: number) =>
    setList((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="habit_list" value={JSON.stringify(list)} />
      {list.length ? (
        <div>
          {list.map((h, i) => (
            <div key={h.id} className="habit-row">
              <div style={{ minWidth: 0 }}>
                <b>{h.text}</b>
                <span className="small muted" style={{ display: "block" }}>
                  {h.kind === "tick" ? "Tick when done" : habitRule(h)}
                </span>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                <button type="button" className={`mini${h.pinned ? " pink" : ""}`} aria-pressed={h.pinned} onClick={() => update(i, { pinned: !h.pinned })}>
                  {h.pinned ? "On Home" : "Pin to Home"}
                </button>
                <button type="button" className="mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${h.text} up`}>
                  ↑
                </button>
                <button type="button" className="mini" onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${h.text}`}>
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          No habits yet for {first}. Add the first one below.
        </p>
      )}

      <div className="card" style={{ background: "rgba(0,0,0,0.25)", gap: 10 }}>
        <b className="small">Add a habit</b>
        <input className="ctl" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Coffee, or Lights out by 10:30" aria-label="Habit" maxLength={140} />
        <div className="habit-kind">
          <select className="ctl" value={kind} onChange={(e) => setKind(e.target.value as Habit["kind"])} aria-label="How it's tracked">
            <option value="tick">Tick when done</option>
            <option value="min">Count: at least</option>
            <option value="max">Count: no more than</option>
          </select>
          {kind !== "tick" ? (
            <>
              <input className="ctl num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Number, e.g. 2" aria-label="Number" />
              <input className="ctl" list="habit-units" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit, e.g. cups" aria-label="Unit" maxLength={30} />
              <datalist id="habit-units">
                {UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </>
          ) : null}
        </div>
        {err ? (
          <p className="alert error small" role="alert" style={{ margin: 0 }}>
            {err}
          </p>
        ) : null}
        <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={add}>
          Add habit
        </button>
      </div>
    </div>
  );
}
