"use client";

// Auto progression side panel (0090), beside "+ Intensifier" on each exercise in the session builder.
// Like the intensifier panel it goes straight into the page body, so "fixed" sticks to the screen.
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import {
  BLOCKS,
  e1rm,
  kgText,
  newPct,
  newTopup,
  pctKg,
  progress,
  roundTo,
  type PctProgression,
  type ProgPlan,
  type ProgSession,
  type Progression,
  type TopProgression,
} from "@/lib/progression";

const RESULT: Record<string, { label: string; cls: string }> = {
  up: { label: "Up", cls: "pink" },
  next: { label: "Next week", cls: "pink" },
  same: { label: "Same", cls: "" },
  repeat: { label: "Repeat", cls: "warn" },
  down: { label: "Down 5%", cls: "warn" },
  deload: { label: "Deload", cls: "warn" },
  retest: { label: "Re-test", cls: "pink" },
};

/** A kg box that only commits a sensible number, on blur or Enter. */
function KgBox({ value, onValue, label }: { value: number | null; onValue: (n: number | null) => void; label: string }) {
  const [text, setText] = useState(value === null ? "" : kgText(value));
  useEffect(() => setText(value === null ? "" : kgText(value)), [value]);
  const commit = () => {
    const n = Number(text.replace(",", "."));
    if (text.trim() === "") onValue(null);
    else if (n > 0 && n <= 1000) onValue(Math.round(n * 100) / 100);
    else setText(value === null ? "" : kgText(value));
  };
  return <input className="ctl num" inputMode="decimal" aria-label={label} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />;
}

function Chips<T extends string | number>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" className={`chip${v === value ? " pink" : ""}`} aria-pressed={v === value} onClick={() => onPick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function ProgressionPanel({
  exerciseName,
  clientFirst,
  plan,
  value,
  sessions,
  best,
  onChange,
  onClose,
}: {
  exerciseName: string;
  clientFirst: string;
  plan: ProgPlan;
  value: Progression | null;
  sessions: ProgSession[];
  best: { w: number; r: number } | null;
  onChange: (p: Progression | null) => void;
  onClose: () => void;
}) {
  const estimate = best ? roundTo(e1rm(best.w, best.r, plan.rir ?? 0), 2.5) : null;
  const lastWeight = [...sessions].reverse().find((s) => s.sets.some((x) => x.w))?.sets.find((x) => x.w)?.w ?? null;
  const t = value ? progress(value, plan, sessions) : null;

  function pick(type: "pct" | "topup" | "off") {
    if (type === "off") return onChange(null);
    if (value?.type === type) return;
    onChange(type === "pct" ? newPct(estimate ?? 100) : newTopup(lastWeight ?? 20));
  }
  const setPct = (patch: Partial<PctProgression>) => value?.type === "pct" && onChange({ ...value, ...patch });
  const setTop = (patch: Partial<TopProgression>) => value?.type === "topup" && onChange({ ...value, ...patch });

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-label="Progression">
        <div className="panel-head">
          <div>
            <span className="eyebrow">Progression</span>
            <h2>{exerciseName}</h2>
          </div>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="seg2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }} role="group" aria-label="Method">
          <button type="button" aria-pressed={value?.type === "pct"} onClick={() => pick("pct")}>
            % of max
          </button>
          <button type="button" aria-pressed={value?.type === "topup"} onClick={() => pick("topup")}>
            Top-up
          </button>
          <button type="button" aria-pressed={!value} onClick={() => pick("off")}>
            Off
          </button>
        </div>

        {!value ? <p className="muted small" style={{ margin: 0 }}>{clientFirst} logs {exerciseName.toLowerCase()} weights as usual.</p> : null}

        {value?.type === "pct" && t ? (
          <div className="stack" style={{ gap: 12, overflowY: "auto" }}>
            <div className="grid2" style={{ gap: 8 }}>
              <label className="field">
                <span>Max (kg)</span>
                <KgBox label="Max in kg" value={value.max} onValue={(n) => n && setPct({ max: n })} />
              </label>
              <label className="field">
                <span>Round to</span>
                <select className="ctl" value={value.round} onChange={(e) => setPct({ round: Number(e.target.value) })}>
                  <option value={1}>1 kg</option>
                  <option value={2.5}>2.5 kg</option>
                  <option value={5}>5 kg</option>
                </select>
              </label>
            </div>
            {best && estimate ? (
              <div className="row small" style={{ justifyContent: "space-between", gap: 8 }}>
                <span className="muted">
                  Best recent set {kgText(best.w)} × {best.r}
                  {plan.rir !== null ? ` @ ${plan.rir} RIR` : ""} ≈ <b className="num">{kgText(estimate)} kg</b>
                </span>
                <button type="button" className="linkbtn" onClick={() => setPct({ max: estimate })}>
                  Use
                </button>
              </div>
            ) : null}
            {t.block && t.block > 1 ? <span className="small muted">Block {t.block} · max now {kgText(t.max ?? value.max)} kg</span> : null}
            <div className="table-wrap" style={{ overflowX: "auto" }}>
              <table className="prog-weeks num">
                <thead>
                  <tr>
                    <th>Week</th>
                    <th>%</th>
                    <th>Sets × reps</th>
                    <th>kg</th>
                  </tr>
                </thead>
                <tbody>
                  {value.weeks.map((w, i) => {
                    const block = t.block ?? 1;
                    const max = t.max ?? value.max;
                    const own = value.over?.[`${block}:${i + 1}`];
                    return (
                      <tr key={i} className={t.week === i + 1 && t.kind !== "retest" ? "on" : ""}>
                        <td>
                          {i + 1}
                          {w.deload ? <span className="chip warn" style={{ marginLeft: 6 }}>Deload</span> : null}
                        </td>
                        <td>{w.p}</td>
                        <td>
                          {w.s} × {w.r}
                        </td>
                        <td>
                          <KgBox
                            label={`Week ${i + 1} kg`}
                            value={pctKg(value, max, block, i)}
                            onValue={(n) => {
                              const over = { ...(value.over ?? {}) };
                              if (n === null || n === roundTo((max * w.p) / 100, value.round)) delete over[`${block}:${i + 1}`];
                              else over[`${block}:${i + 1}`] = n;
                              setPct({ over });
                            }}
                          />
                          {own ? <span className="small" style={{ color: "var(--pink-hi)" }}> yours</span> : null}
                        </td>
                      </tr>
                    );
                  })}
                  {value.end === "retest" ? (
                    <tr className={t.kind === "retest" ? "on" : ""}>
                      <td>{value.weeks.length + 1}</td>
                      <td colSpan={3}>
                        <span className="chip pink">Re-test</span> heavy 3 @ 1 RIR
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <span className="small muted">
              {t.kind === "done" ? "Block finished." : t.kind === "retest" ? "Re-test is next." : `Next time: week ${t.week}${t.held ? `, again (${t.held}× so far)` : ""}.`}
            </span>
            <label className="field">
              <span>Block</span>
              <Chips value={value.tpl} options={Object.entries(BLOCKS).map(([k, b]) => [k, b.label] as [string, string])} onPick={(tpl) => setPct({ tpl, weeks: BLOCKS[tpl].weeks, over: {} })} />
            </label>
            <label className="field">
              <span>Reps missed</span>
              <Chips value={value.miss} options={[["repeat", "Repeat the week"], ["go", "Carry on"]]} onPick={(miss) => setPct({ miss })} />
            </label>
            <label className="field">
              <span>End of block</span>
              <Chips value={value.end} options={[["retest", "Re-test, then go again"], ["add", "+2.5 kg max, go again"], ["stop", "Stop, I'll set it"]]} onPick={(end) => setPct({ end })} />
            </label>
            <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setPct({ since: new Date().toISOString(), over: {} })}>
              Start again from week 1
            </button>
          </div>
        ) : null}

        {value?.type === "topup" && t ? (
          <div className="stack" style={{ gap: 12, overflowY: "auto" }}>
            <div className="grid2" style={{ gap: 8 }}>
              <label className="field">
                <span>Start weight (kg)</span>
                <KgBox label="Start weight in kg" value={value.start} onValue={(n) => n && setTop({ start: n })} />
              </label>
              <label className="field">
                <span>Add each time</span>
                <select className="ctl" value={value.step} onChange={(e) => setTop({ step: Number(e.target.value) })}>
                  <option value={1}>1 kg</option>
                  <option value={2.5}>2.5 kg</option>
                  <option value={5}>5 kg</option>
                </select>
              </label>
            </div>
            <ul className="prog-rules small">
              <li>
                <span className="chip pink">Up</span> {t.reps} reps on every set
              </li>
              <li>
                <span className="chip">Same</span> In the range: chase a rep
              </li>
              <li>
                <span className="chip warn">Down 5%</span> Under {t.repsMin} reps two sessions running
              </li>
            </ul>
            <label className="field">
              <span>Deload</span>
              <Chips value={value.deload} options={[[0, "Off"], [6, "Every 6 sessions"], [8, "Every 8 sessions"]]} onPick={(deload) => setTop({ deload })} />
            </label>
            {t.history.length ? (
              <div style={{ overflowX: "auto" }}>
                <table className="prog-weeks num">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>kg</th>
                      <th>Reps</th>
                      <th>Then</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.history.slice(-6).map((h) => (
                      <tr key={h.session}>
                        <td>{h.session}</td>
                        <td>{h.kg === null ? "–" : kgText(h.kg)}</td>
                        <td>{h.reps.map((r) => r ?? "–").join(", ")}</td>
                        <td>
                          <span className={`chip ${RESULT[h.result].cls}`}>{RESULT[h.result].label}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <span className="small muted">
              Next time: <b>{t.kg === null ? "–" : `${kgText(t.kg)} kg`}</b>
              {t.kind === "deload" ? " (deload)" : ""}
            </span>
            <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setTop({ since: new Date().toISOString() })}>
              Start again from {kgText(value.start)} kg
            </button>
          </div>
        ) : null}

        <button type="button" className="btn primary" onClick={onClose}>
          Done
        </button>
        <p className="muted small" style={{ margin: 0 }}>Save the session to send it to {clientFirst}.</p>
      </aside>
    </>,
    document.body,
  );
}
