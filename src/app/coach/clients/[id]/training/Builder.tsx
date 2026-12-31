"use client";

import { useMemo, useState, useTransition } from "react";
import type { BuilderBoxes } from "@/lib/features";
import { createPortal } from "react-dom";
import { quickAddExercise } from "@/app/actions/demos";
import { saveWorkout } from "@/app/actions/training";
import { NumField } from "@/components/NumField";
import { ProgressionPanel } from "./ProgressionPanel";
import { HELD_FLAG, canProgress, coachLine, progress, readProgression, rirOf, type ProgSession } from "@/lib/progression";
import { IntensifierPanel } from "@/components/IntensifierPanel";
import { BLOCKS, BLOCK_INFO, blockOf, readBlock } from "@/lib/athlete";
import { InfoButton } from "@/components/ExerciseGuide";
import { exerciseMatches } from "@/lib/exercise-search";
import { swapOptions } from "@/lib/exercise-swap";
import { EQUIPMENT, MUSCLES, missingKit, type EquipmentKey } from "@/lib/options";
import {
  INTENSIFIERS,
  blankPlanExercise,
  effortText,
  groupName,
  intensifierText,
  repsText,
  setLabels,
  type Exercise,
  type Intensifier,
  type IntensifierType,
  type PlanExercise,
} from "@/lib/training";

const pick = (e: PlanExercise): PlanExercise => ({
  exercise_id: e.exercise_id,
  linked_to_previous: e.linked_to_previous,
  warmup_sets: e.warmup_sets,
  work_sets: e.work_sets,
  reps_type: e.reps_type,
  reps_min: e.reps_min,
  reps_max: e.reps_max,
  tempo: e.tempo,
  effort_type: e.effort_type,
  effort_value: e.effort_value,
  rest_seconds: e.rest_seconds,
  intensifier: e.intensifier,
  intensifier_on: e.intensifier_on,
  film_set: e.film_set,
  notes: e.notes,
  ...(readBlock(e.block) ? { block: readBlock(e.block) } : {}),
  progression: readProgression(e.progression),
});

const planOf = (e: PlanExercise) => ({ work_sets: e.work_sets, reps_type: e.reps_type, reps_min: e.reps_min, reps_max: e.reps_max, rir: rirOf(e.effort_type, e.effort_value) });

const num = (v: string) => (v.trim() === "" ? null : Number(v));

/**
 * Only exercise, sets, reps and rest are required. The other boxes follow the
 * coach's feature switches (Settings, 0075). A box that's off still shows on any
 * exercise that already has something in it, so nothing the client sees is hidden.
 */
const ALL_BOXES: BuilderBoxes = { warmup: true, tempo: true, effort: true, intensifier: true, film: true, notes: true };

export function Builder({
  workoutId,
  workoutName,
  initial,
  library,
  gymName,
  gymKit,
  clientFirst,
  onSave,
  boxes = ALL_BOXES,
  progHist,
  athlete = false,
}: {
  /** An athlete's sessions are split into speed, power, strength and so on (0099). Always on where a block is already set. */
  athlete?: boolean;
  /** The client's logged sets by exercise name, for auto progression (client sessions only, not templates). */
  progHist?: { sessions: Record<string, ProgSession[]>; best: Record<string, { w: number; r: number }> };
  /** Which optional boxes to show (from Settings > Features). */
  boxes?: BuilderBoxes;
  /** Saves the session. Defaults to the client's workout; templates pass their own. */
  onSave?: (name: string, exercises: PlanExercise[]) => Promise<{ error?: string }>;
  workoutId?: string;
  workoutName: string;
  initial: PlanExercise[];
  library: Exercise[];
  gymName: string | null;
  gymKit: string[] | null;
  clientFirst: string;
}) {
  const [name, setName] = useState(workoutName);
  const [list, setList] = useState<PlanExercise[]>(() => initial.map(pick));
  const fields = boxes;
  const [panel, setPanel] = useState<number | null>(null);
  const [progPanel, setProgPanel] = useState<number | null>(null);
  const [picker, setPicker] = useState(false);
  // Swap: the picker replaces this exercise instead of adding one. Sets, reps and the rest stay.
  const [swapAt, setSwapAt] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [onlyKit, setOnlyKit] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, start] = useTransition();
  // Exercises added from the picker during this visit, so they can be used straight away.
  const [added, setAdded] = useState<Exercise[]>([]);
  const [newEx, setNewEx] = useState<{ name: string; muscle: string; equipment: string[]; demo_url: string } | null>(null);
  const [newErr, setNewErr] = useState<string | null>(null);
  const [creating, startCreate] = useTransition();
  const allExercises = useMemo(() => [...library, ...added.filter((a) => !library.some((x) => x.id === a.id))], [library, added]);

  const byId = useMemo(() => new Map(allExercises.map((x) => [x.id, x])), [allExercises]);
  const labels = setLabels(list);
  const showBlocks = athlete || list.some((e) => e.block);
  const missing = (ex: Exercise | undefined) => (ex && gymKit ? missingKit(ex.equipment, gymKit) : []);

  function update(i: number, patch: Partial<PlanExercise>) {
    setList((cur) => cur.map((e, j) => (j === i ? { ...e, ...patch } : e)));
    setDirty(true);
    setMsg(null);
  }
  function move(i: number, d: -1 | 1) {
    setList((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  }
  function remove(i: number) {
    setList((cur) => cur.filter((_, j) => j !== i));
    setDirty(true);
  }
  function closePicker() {
    setPicker(false);
    setSwapAt(null);
    setQ("");
    setNewEx(null);
  }
  function openSwap(i: number) {
    setSwapAt(i);
    setQ("");
    setNewEx(null);
    setPicker(true);
  }
  function add(id: string) {
    if (swapAt !== null) {
      // A swapped-in exercise may belong to another part of the session, so that's worked out again.
      update(swapAt, { exercise_id: id, block: null });
      closePicker();
      return;
    }
    const b = blankPlanExercise(id);
    if (!fields.tempo) b.tempo = null;
    if (!fields.effort) b.effort_value = null;
    if (!fields.warmup) b.warmup_sets = 0;
    setList((cur) => [...cur, b]);
    setPicker(false);
    setQ("");
    setNewEx(null);
    setDirty(true);
  }
  function openNew() {
    setNewErr(null);
    const name = q.trim();
    setNewEx({ name: name ? name.charAt(0).toUpperCase() + name.slice(1) : "", muscle: "", equipment: [], demo_url: "" });
  }
  function createNew() {
    if (!newEx) return;
    startCreate(async () => {
      const res = await quickAddExercise(newEx);
      if (res.error || !res.exercise) {
        setNewErr(res.error ?? "That didn't save. Try again.");
        return;
      }
      const ex = res.exercise;
      setAdded((cur) => [...cur, ex]);
      add(ex.id);
    });
  }
  function save() {
    start(async () => {
      const res = onSave ? await onSave(name, list) : await saveWorkout({ workoutId: workoutId ?? "", name, exercises: list });
      if (res.error) setMsg({ error: res.error });
      else {
        setMsg({ ok: "Saved." });
        setDirty(false);
      }
    });
  }

  const kitLabels = (x: Exercise) => x.equipment.map((k) => EQUIPMENT[k as EquipmentKey] ?? k).join(" ");
  const matching = allExercises.filter((x) => exerciseMatches(q, x, kitLabels(x)));
  const results = matching.filter((x) => !onlyKit || missing(x).length === 0);
  const hiddenByKit = matching.length - results.length;
  const groupSize = (i: number) => {
    let s = i;
    while (s > 0 && list[s].linked_to_previous) s--;
    let n = 1;
    while (s + n < list.length && list[s + n].linked_to_previous) n++;
    return n;
  };
  const p = panel !== null ? list[panel] : null;
  const swapping = swapAt !== null && list[swapAt] ? byId.get(list[swapAt].exercise_id) : undefined;
  const topSwaps = swapping
    ? swapOptions(swapping, allExercises.filter((x) => !onlyKit || missing(x).length === 0), new Set(list.map((e) => e.exercise_id)), 3)
    : [];

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <label className="field" style={{ flex: 1, minWidth: 200 }}>
          Session name
          <input className="ctl" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
        </label>
        <div className="row">
          {msg?.ok ? <span className="chip pink">{msg.ok}</span> : null}
          <button className="btn primary" onClick={save} disabled={saving || !dirty}>
            {saving ? "Saving…" : dirty ? "Save session" : "Saved"}
          </button>
        </div>
      </div>
      {gymName ? (
        <p className="muted small" style={{ margin: 0 }}>
          {clientFirst} trains at <b style={{ color: "var(--fg)" }}>{gymName}</b>. Exercises that need kit they don&apos;t have are flagged.
        </p>
      ) : null}
      {msg?.error ? <p className="alert error">{msg.error}</p> : null}

      {list.length === 0 ? <p className="muted" style={{ margin: 0 }}>No exercises yet. Add the first one below.</p> : null}

      {list.map((e, i) => {
        const ex = byId.get(e.exercise_id);
        const miss = missing(ex);
        const linkedNext = i + 1 < list.length && list[i + 1].linked_to_previous;
        const show = {
          warmup: fields.warmup || e.warmup_sets > 0,
          tempo: fields.tempo || !!e.tempo,
          effort: fields.effort || !!e.effort_value,
          intensifier: fields.intensifier || !!e.intensifier,
          film: fields.film || e.film_set != null,
          notes: fields.notes || !!e.notes,
        };
        return (
          <div key={i} className={`bx${e.linked_to_previous && i > 0 ? " linked" : ""}`}>
            <div className="bx-head">
              <div className="row" style={{ gap: 10 }}>
                <span className="lbl">{labels[i]}</span>
                <div>
                  <span className="nm">
                    <b>{ex?.name ?? "Exercise"}</b>
                    {ex ? <InfoButton exerciseId={ex.id} name={ex.name} small /> : null}
                  </span>
                  <div className="muted small">
                    {ex?.muscle}
                    {e.linked_to_previous || linkedNext ? ` · ${groupName(groupSize(i))}` : ""}
                  </div>
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="iconbtn" onClick={() => move(i, -1)} aria-label="Move up" disabled={i === 0}>↑</button>
                <button className="iconbtn" onClick={() => move(i, 1)} aria-label="Move down" disabled={i === list.length - 1}>↓</button>
                <button className="iconbtn" onClick={() => openSwap(i)} aria-label="Swap exercise" title="Swap exercise">⇄</button>
                <button className="iconbtn" onClick={() => remove(i)} aria-label="Remove">✕</button>
              </div>
            </div>
            {miss.length ? (
              <span className="warnline">⚠ Needs {miss.map((k) => EQUIPMENT[k as EquipmentKey] ?? k).join(" and ")}, which {clientFirst}&apos;s gym doesn&apos;t have.</span>
            ) : null}

            <div className="bx-grid">
              {show.warmup ? (
                <label>
                  Warm-up sets
                  <NumField className="ctl num" min={0} max={10} fallback={0} value={e.warmup_sets} onValue={(n) => update(i, { warmup_sets: n ?? 0 })} />
                </label>
              ) : null}
              {showBlocks && !(i > 0 && e.linked_to_previous) ? (
                <label>
                  Part of session
                  <select className="ctl" value={e.block ?? ""} onChange={(v) => update(i, { block: readBlock(v.target.value) })}>
                    <option value="">Auto: {BLOCK_INFO[blockOf({ name: ex?.name ?? "", muscle: ex?.muscle, reps_type: e.reps_type })].label}</option>
                    {BLOCKS.map((b) => (
                      <option key={b} value={b}>
                        {BLOCK_INFO[b].label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                Working sets
                <NumField className="ctl num" min={1} max={20} fallback={1} value={e.work_sets} onValue={(n) => update(i, { work_sets: Math.min(20, Math.max(1, n ?? 1)) })} />
              </label>
              <label>
                Reps
                <select className="ctl" value={e.reps_type} onChange={(v) => update(i, { reps_type: v.target.value as PlanExercise["reps_type"] })}>
                  <option value="range">Range</option>
                  <option value="fixed">Fixed</option>
                  <option value="amrap">As many as possible</option>
                  <option value="time">Time (seconds)</option>
                </select>
              </label>
              {e.reps_type !== "amrap" ? (
                <label>
                  {e.reps_type === "range" ? "From" : e.reps_type === "time" ? "Seconds" : "Reps"}
                  <NumField className="ctl num" min={1} value={e.reps_min} onValue={(n) => update(i, { reps_min: n })} />
                </label>
              ) : null}
              {e.reps_type === "range" ? (
                <label>
                  To
                  <NumField className="ctl num" min={1} value={e.reps_max} onValue={(n) => update(i, { reps_max: n })} />
                </label>
              ) : null}
              {show.tempo ? (
                <label>
                  Tempo
                  <input className="ctl num" placeholder="3-1-1-0" value={e.tempo ?? ""} onChange={(v) => update(i, { tempo: v.target.value || null })} />
                </label>
              ) : null}
              {show.effort ? (
                <>
                <label>
                  Effort
                  <select className="ctl" value={e.effort_type} onChange={(v) => update(i, { effort_type: v.target.value as PlanExercise["effort_type"] })}>
                    <option>RIR</option>
                    <option>RPE</option>
                    <option value="%1RM">% of 1RM</option>
                    <option>Weight</option>
                  </select>
                </label>
                <label>
                  {e.effort_type === "Weight" ? "kg" : "Value"}
                  <input className="ctl num" placeholder={e.effort_type === "RIR" ? "1–2" : ""} value={e.effort_value ?? ""} onChange={(v) => update(i, { effort_value: v.target.value || null })} />
                </label>
                </>
              ) : null}
              <label>
                Rest (seconds)
                <NumField className="ctl num" min={0} max={900} fallback={0} value={e.rest_seconds} onValue={(n) => update(i, { rest_seconds: n ?? 0 })} />
              </label>
              {show.film ? (
                <label>
                  Film set
                  <select className="ctl" value={e.film_set ?? ""} onChange={(v) => update(i, { film_set: num(v.target.value) })}>
                    <option value="">No video</option>
                    {Array.from({ length: e.work_sets }, (_, n) => (
                      <option key={n} value={n + 1}>
                        Set {n + 1}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            {/* The intensifier sits beside the set, opening a side panel. */}
            <div className="setrow">
              <div className="sum">
                <b>
                  {e.work_sets} × {repsText(e)}
                </b>
                {effortText(e) ? ` @ ${effortText(e)}` : ""}
                {e.tempo ? ` · tempo ${e.tempo}` : ""}
                {e.rest_seconds ? ` · ${e.rest_seconds} s rest` : ""}
              </div>
              <div className="row" style={{ gap: 6 }}>
                {show.intensifier ? (
                  <button className={`inttab${e.intensifier ? " on" : ""}`} onClick={() => setPanel(i)}>
                    {e.intensifier ? `⚡ ${INTENSIFIERS[e.intensifier.type].label}` : "+ Intensifier"}
                  </button>
                ) : null}
                {progHist && canProgress(e.reps_type) ? (
                  <button className={`inttab${e.progression ? " on" : ""}`} onClick={() => setProgPanel(i)}>
                    {e.progression ? `↗ ${e.progression.type === "pct" ? "% block" : "Top-up"}` : "+ Progression"}
                  </button>
                ) : null}
              </div>
            </div>
            {e.progression && progHist && ex ? (
              <span className="small muted">
                <b style={{ color: "var(--fg)" }}>Progression:</b>{" "}
                {(() => {
                  const t = progress(e.progression, planOf(e), progHist.sessions[ex.name] ?? []);
                  return (
                    <>
                      {coachLine(e.progression, t)}
                      {e.progression.type === "pct" ? ". Sets and reps follow the block." : ""}
                      {t.held >= HELD_FLAG ? <span className="chip warn" style={{ marginLeft: 6 }}>Stuck {t.held} sessions</span> : null}
                    </>
                  );
                })()}
              </span>
            ) : null}

            {show.notes ? (
              <label className="field">
                <span>
                  Notes for {clientFirst} <span className="hint">(optional)</span>
                </span>
                <input className="ctl" value={e.notes ?? ""} placeholder="e.g. Feet mid-platform, full depth you can control" onChange={(v) => update(i, { notes: v.target.value || null })} />
              </label>
            ) : null}
            {i > 0 ? (
              <label className="check small">
                <input type="checkbox" checked={e.linked_to_previous} onChange={(v) => update(i, { linked_to_previous: v.target.checked })} />
                Superset with the exercise above (no rest between them)
              </label>
            ) : null}
          </div>
        );
      })}

      <button className="btn" onClick={() => { setSwapAt(null); setPicker(true); }}>
        + Add exercise
      </button>

      {/* Intensifier side panel */}
      {/* Panels go straight into the page body: inside a frosted card, "fixed" would stick to the card, not the screen. */}
      {p && panel !== null ? (
        <IntensifierPanel
          exerciseName={byId.get(p.exercise_id)?.name ?? "Exercise"}
          intensifier={p.intensifier}
          on={p.intensifier_on}
          onChange={(patch) => update(panel, patch)}
          onClose={() => setPanel(null)}
          seesLabel={`${clientFirst} sees`}
        />
      ) : null}

      {/* Auto progression side panel (0090) */}
      {progPanel !== null && list[progPanel] && progHist ? (() => {
        const e = list[progPanel];
        const nm = byId.get(e.exercise_id)?.name ?? "Exercise";
        return (
          <ProgressionPanel
            exerciseName={nm}
            clientFirst={clientFirst}
            plan={planOf(e)}
            value={e.progression ?? null}
            sessions={progHist.sessions[nm] ?? []}
            best={progHist.best[nm] ?? null}
            onChange={(progression) => update(progPanel, { progression })}
            onClose={() => setProgPanel(null)}
          />
        );
      })() : null}

      {/* Exercise picker */}
      {picker ? createPortal(
        <>
          <div className="scrim" onClick={closePicker} />
          <aside className="panel wide" role="dialog" aria-label={swapAt !== null ? "Swap exercise" : "Add exercise"}>
            <div className="panel-head">
              <h2>{swapAt !== null ? `Swap ${swapping?.name ?? "exercise"}` : "Add exercise"}</h2>
              <button className="iconbtn" onClick={closePicker} aria-label="Close">✕</button>
            </div>
            {newEx ? (
              <div className="stack" style={{ gap: 12, overflowY: "auto" }}>
                <p className="muted small" style={{ margin: 0 }}>It goes into your Library too, so you can use it for anyone.</p>
                <label className="field">
                  <span>Name</span>
                  <input className="ctl" value={newEx.name} maxLength={80} placeholder="e.g. Straight-arm rope pulldown" onChange={(e) => setNewEx({ ...newEx, name: e.target.value })} autoFocus />
                </label>
                <label className="field">
                  <span>Muscle group</span>
                  <select className="ctl" value={newEx.muscle} onChange={(e) => setNewEx({ ...newEx, muscle: e.target.value })}>
                    <option value="" disabled>
                      Pick one
                    </option>
                    {MUSCLES.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
                  <span className="small" style={{ fontWeight: 600 }}>
                    Kit needed <span className="muted" style={{ fontWeight: 400 }}>(leave blank for none)</span>
                  </span>
                  <div className="grid2" style={{ gap: 8 }}>
                    {(Object.keys(EQUIPMENT) as EquipmentKey[]).map((k) => (
                      <label key={k} className="check small">
                        <input
                          type="checkbox"
                          checked={newEx.equipment.includes(k)}
                          onChange={(e) => setNewEx({ ...newEx, equipment: e.target.checked ? [...newEx.equipment, k] : newEx.equipment.filter((x) => x !== k) })}
                        />
                        {EQUIPMENT[k]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="field">
                  <span>
                    Demo link <span className="muted" style={{ fontWeight: 400 }}>(optional, e.g. YouTube)</span>
                  </span>
                  <input className="ctl" type="url" inputMode="url" value={newEx.demo_url} placeholder="https://" onChange={(e) => setNewEx({ ...newEx, demo_url: e.target.value })} />
                </label>
                <p className="muted small" style={{ margin: 0 }}>You can upload your own video for it later in the Library.</p>
                {newErr ? (
                  <p className="alert error" role="alert" style={{ margin: 0 }}>
                    {newErr}
                  </p>
                ) : null}
                <div className="row">
                  <button className="btn primary" onClick={createNew} disabled={creating || newEx.name.trim().length < 2 || !newEx.muscle}>
                    {creating ? "Adding…" : swapAt !== null ? "Swap it in" : "Add to session"}
                  </button>
                  <button className="btn" onClick={() => setNewEx(null)} disabled={creating}>
                    Back to search
                  </button>
                </div>
              </div>
            ) : (
              <>
            {swapAt !== null ? <p className="muted small" style={{ margin: 0 }}>Same sets and reps.</p> : null}
            {topSwaps.length ? (
              <div className="picker-list" style={{ flex: "none" }}>
                {topSwaps.map((x) => (
                  <div key={x.id} className="pick">
                    <span>
                      <span className="nm">
                        <b>{x.name}</b>
                        <InfoButton exerciseId={x.id} name={x.name} small />
                      </span>
                      <small>
                        Closest match{x.equipment.length ? ` · ${x.equipment.map((k) => EQUIPMENT[k as EquipmentKey] ?? k).join(", ")}` : " · No kit"}
                      </small>
                    </span>
                    <button type="button" className="chip pink" onClick={() => add(x.id)} style={{ border: 0, cursor: "pointer" }}>Swap</button>
                  </div>
                ))}
              </div>
            ) : null}
            <input className="ctl" placeholder="Search, e.g. squat or glutes" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={swapAt === null} />
            {gymKit ? (
              <label className="check small">
                <input type="checkbox" checked={onlyKit} onChange={(e) => setOnlyKit(e.target.checked)} />
                Only show what {clientFirst}&apos;s gym has kit for
              </label>
            ) : null}
            <div className="picker-list">
              {results.map((x) => (
                <div key={x.id} className="pick">
                  <span>
                    <span className="nm">
                      <b>{x.name}</b>
                      <InfoButton exerciseId={x.id} name={x.name} small />
                    </span>
                    <small>
                      {x.muscle}
                      {x.equipment.length ? ` · ${x.equipment.map((k) => EQUIPMENT[k as EquipmentKey] ?? k).join(", ")}` : " · No kit"}
                    </small>
                  </span>
                  <button type="button" className="chip pink" onClick={() => add(x.id)} style={{ border: 0, cursor: "pointer" }}>{swapAt !== null ? "Swap" : "Add"}</button>
                </div>
              ))}
              {!results.length ? (
                <p className="muted small">
                  {hiddenByKit ? `Nothing ${clientFirst}'s gym has kit for. Untick the gym filter to see ${hiddenByKit} more.` : "Nothing matches that."}
                </p>
              ) : null}
              <button className="pick" onClick={openNew}>
                <span>
                  <b>{q.trim() ? `Add "${q.trim()}" as a new exercise` : "Add your own exercise"}</b>
                  <small>Can&apos;t find it? Add it here and it&apos;s saved to your Library.</small>
                </span>
                <span className="chip pink">New</span>
              </button>
            </div>
              </>
            )}
          </aside>
        </>,
        document.body,
      ) : null}
    </div>
  );
}
