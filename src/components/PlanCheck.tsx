"use client";

import { useState, useTransition } from "react";
import { EATS, INJURY_AREAS } from "@/lib/options";
import {
  addSoreArea,
  changeDiet,
  changeProgramme,
  exerciseSwaps,
  mealCount,
  sendPlanNote,
  shorterSessions,
  swapExercise,
  swapFood,
  tooHungry,
  undoChange,
  type ChangeResult,
} from "@/app/actions/plan-feedback";
import { useBrand } from "@/components/BrandProvider";

export type PlanCheckData = {
  changes: { id: string; area: "training" | "nutrition"; kind: string; summary: string; undone_at: string | null; created_at: string }[];
  exercises: { id: string; name: string; workout: string }[];
  foods: { id: string; name: string; grams: number; swaps: { id: string; name: string; factor: number; grams: number }[] }[];
  hasMeals: boolean;
  competes: boolean;
  days: number;
  place: "gym" | "home";
  sore: string[];
  eats: string;
};

const when = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * Self-guided check-ins: "Anything you'd like to change?", in separate Workouts and Nutrition sections (Adam, 1 Dec 2026).
 * Every choice changes the plan straight away by a set rule, and the latest change in each section can be undone.
 */
export function PlanCheck({ data, readOnly }: { data: PlanCheckData; readOnly?: boolean }) {
  const { COACH_NAME, HE } = useBrand();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ area: string; r: ChangeResult } | null>(null);
  const act = (area: string, fn: () => Promise<ChangeResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg({ area, r });
      if (r.done) after?.();
    });
  const busy = pending || !!readOnly;

  // Exercise swap
  const [exId, setExId] = useState("");
  const [exOpts, setExOpts] = useState<{ id: string; name: string }[] | null>(null);
  const pickExercise = (v: string) => {
    setExId(v);
    setExOpts(null);
    if (v)
      start(async () => {
        const r = await exerciseSwaps(v);
        if (r.options) setExOpts(r.options);
        else setMsg({ area: "training", r: { error: r.error } });
      });
  };
  const [days, setDays] = useState(data.days);
  const [place, setPlace] = useState(data.place);
  const [foodId, setFoodId] = useState("");
  const food = data.foods.find((f) => f.id === foodId);
  const [eats, setEats] = useState(data.eats);
  const [notes, setNotes] = useState({ training: "", nutrition: "" });

  const latest = (area: string) => data.changes.find((c) => c.area === area && c.kind !== "note" && !c.undone_at);
  const shown = data.changes.filter((c) => c.kind !== "note").slice(0, 6);
  const note = (area: "training" | "nutrition") =>
    msg && msg.area === area ? <p className={`alert small${msg.r.done ? " ok" : ""}`} style={{ margin: 0 }}>{msg.r.done ?? msg.r.error}</p> : null;

  const noteBox = (area: "training" | "nutrition") => (
    <details className="pc-opt">
      <summary>Anything else?</summary>
      <textarea
        className="ctl"
        rows={3}
        maxLength={1000}
        placeholder={area === "training" ? "For example: I'd love more glute work" : "For example: I struggle to eat breakfast"}
        value={notes[area]}
        onChange={(e) => setNotes((n) => ({ ...n, [area]: e.target.value }))}
      />
      <button className="btn small" disabled={busy || !notes[area].trim()} onClick={() => act(area, () => sendPlanNote(area, notes[area]), () => setNotes((n) => ({ ...n, [area]: "" })))}>
        Save for {COACH_NAME}
      </button>
      <span className="muted small">{COACH_NAME} reads these when {HE} reviews the plans. No reply is needed.</span>
    </details>
  );

  return (
    <div className="card stack" style={{ gap: 14 }}>
      <div>
        <span className="eyebrow">Your plan</span>
        <h2 style={{ margin: "2px 0 0" }}>Anything you&apos;d like to change?</h2>
        <p className="muted small" style={{ margin: "4px 0 0" }}>Tap what fits. Your plan changes straight away, and you can undo it.</p>
      </div>

      <section className="stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Workouts</h3>
        {data.exercises.length ? (
          <>
            <details className="pc-opt">
              <summary>An exercise doesn&apos;t feel right</summary>
              <select className="ctl" value={exId} onChange={(e) => pickExercise(e.target.value)} disabled={busy} aria-label="Exercise">
                <option value="">Pick the exercise</option>
                {data.exercises.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.workout})
                  </option>
                ))}
              </select>
              {exOpts ? (
                <div className="stack" style={{ gap: 6 }}>
                  <span className="muted small">Swap it for (everywhere in your programme, same sets and reps):</span>
                  {exOpts.map((o) => (
                    <button key={o.id} className="btn small" disabled={busy} onClick={() => act("training", () => swapExercise(exId, o.id), () => (setExId(""), setExOpts(null)))}>
                      {o.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </details>
            <details className="pc-opt">
              <summary>Something&apos;s sore</summary>
              <div className="choices">
                {INJURY_AREAS.filter((a) => !data.sore.includes(a.value)).map((a) => (
                  <button key={a.value} className="btn small" disabled={busy} onClick={() => act("training", () => addSoreArea(a.value))}>
                    {a.label}
                  </button>
                ))}
              </div>
              <span className="muted small">Exercises that load it are swapped for kinder ones. If it&apos;s sharp pain or it lasts, see your GP or a physio.</span>
            </details>
            <details className="pc-opt">
              <summary>Sessions take too long</summary>
              <button className="btn small" disabled={busy} onClick={() => act("training", () => shorterSessions())}>
                Make them shorter (12 working sets)
              </button>
            </details>
          </>
        ) : null}
        <details className="pc-opt">
          <summary>{data.competes ? "Change how many days I train" : "Change my days or where I train"}</summary>
          <label className="field">
            Days a week
            <select className="ctl" value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={busy}>
              {[3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
          {data.competes ? null : (
            <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
              {(["gym", "home"] as const).map((p) => (
                <label key={p} className="choice">
                  <input type="radio" name="pc-place" checked={place === p} onChange={() => setPlace(p)} disabled={busy} />
                  {p === "gym" ? "A full gym" : "Home (dumbbells and bands)"}
                </label>
              ))}
            </div>
          )}
          <button
            className="btn small"
            disabled={busy || (days === data.days && place === data.place)}
            onClick={() => act("training", () => changeProgramme(days, data.competes || place === data.place ? null : place))}
          >
            Change my programme
          </button>
          <span className="muted small">Your logged workouts are all kept.</span>
        </details>
        {noteBox("training")}
        {note("training")}
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>Nutrition</h3>
        {data.foods.length ? (
          <details className="pc-opt">
            <summary>I don&apos;t like a food</summary>
            <select className="ctl" value={foodId} onChange={(e) => setFoodId(e.target.value)} disabled={busy} aria-label="Food">
              <option value="">Pick the food</option>
              {data.foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            {food ? (
              <div className="stack" style={{ gap: 6 }}>
                <span className="muted small">Swap it everywhere in your plan for:</span>
                {food.swaps.map((s) => (
                  <button key={s.id} className="btn small" disabled={busy} onClick={() => act("nutrition", () => swapFood(food.id, s.id, s.factor), () => setFoodId(""))}>
                    {s.name} ({s.grams} g for {food.grams} g)
                  </button>
                ))}
              </div>
            ) : null}
          </details>
        ) : null}
        {data.hasMeals ? (
          <>
            <details className="pc-opt">
              <summary>I&apos;m too hungry</summary>
              <button className="btn small" disabled={busy} onClick={() => act("nutrition", () => tooHungry())}>
                Add vegetables to my biggest meals
              </button>
              <span className="muted small">Lots more food for about 40 kcal a meal. Your hunger score in the check-in also feeds your next review.</span>
            </details>
            <details className="pc-opt">
              <summary>Too many or too few meals</summary>
              <div className="choices" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                <button className="btn small" disabled={busy} onClick={() => act("nutrition", () => mealCount(false))}>
                  One less meal
                </button>
                <button className="btn small" disabled={busy} onClick={() => act("nutrition", () => mealCount(true))}>
                  One more meal
                </button>
              </div>
              <span className="muted small">Same food and totals each day, just spread differently.</span>
            </details>
          </>
        ) : null}
        <details className="pc-opt">
          <summary>I eat differently now</summary>
          <select className="ctl" value={eats} onChange={(e) => setEats(e.target.value)} disabled={busy} aria-label="How you eat">
            {EATS.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}: {e.sub}
              </option>
            ))}
          </select>
          <button className="btn small" disabled={busy || eats === data.eats} onClick={() => act("nutrition", () => changeDiet(eats))}>
            Change my plan
          </button>
          <span className="muted small">Your calories stay where your check-ins have got them to.</span>
        </details>
        {noteBox("nutrition")}
        {note("nutrition")}
      </section>

      {shown.length ? (
        <section className="stack" style={{ gap: 6 }}>
          <h3 style={{ margin: 0 }}>What&apos;s changed</h3>
          {shown.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
              <span className={`small${c.undone_at ? " muted" : ""}`} style={c.undone_at ? { textDecoration: "line-through" } : undefined}>
                <span className="muted">{when(c.created_at)} · </span>
                {c.summary}
              </span>
              {latest(c.area)?.id === c.id ? (
                <button className="mini" disabled={busy} onClick={() => act(c.area, () => undoChange(c.id))}>
                  Undo
                </button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
