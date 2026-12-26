"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { draftTemplate } from "@/app/actions/ai-template";
import { EQUIPMENT } from "@/lib/options";
import {
  AREAS,
  BRIEF_GOALS,
  CARE,
  CLASSES,
  KIT_GROUPS,
  LIFT_KIT,
  PLACES,
  PRESETS,
  SPLITS,
  briefText,
  clashes,
  estMinutes,
  fitAnswers,
  focusChoices,
  presetAnswers,
  weekOf,
  type Answers,
  type SplitKey,
} from "@/lib/template-brief";

type Opt<T> = [T, string];
const same = (list: readonly string[]): Opt<string>[] => list.map((x) => [x, x]);
const FIRST = Object.keys(PRESETS)[0];

function Ask({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="tb-ask">
      <legend>{label}</legend>
      {hint ? <p className="muted small">{hint}</p> : null}
      <div className="tb-chips">{children}</div>
    </fieldset>
  );
}

/** The set questions. The brief on the right is exactly what the AI is given. */
export function TemplateBrief({ start, intensifiers }: { start: Answers | null; intensifiers: boolean }) {
  const [state, action, pending] = useActionState(draftTemplate, null);
  const [a, setA] = useState<Answers>(() => start ?? presetAnswers(FIRST));
  const [preset, setPreset] = useState(start ? "" : FIRST);
  const [copied, setCopied] = useState("");
  const briefRef = useRef<HTMLPreElement>(null);

  const now: Answers = intensifiers ? a : { ...a, hard: "no" };
  const set = (next: Partial<Answers>) => {
    setPreset("");
    setA((old) => fitAnswers({ ...old, ...next }));
  };
  const one = <K extends keyof Answers>(k: K, opts: Opt<Answers[K]>[], extra?: (v: Answers[K]) => Partial<Answers>) =>
    opts.map(([v, t]) => (
      <button key={String(v)} type="button" aria-pressed={a[k] === v} onClick={() => set({ [k]: v, ...extra?.(v) } as Partial<Answers>)}>
        {t}
      </button>
    ));
  /** Tick several. At the limit, the oldest tick makes way. */
  const many = (k: "focus" | "less" | "care" | "kit", opts: Opt<string>[], max: number) =>
    opts.map(([v, t]) => {
      const on = a[k].includes(v);
      return (
        <button key={v} type="button" aria-pressed={on} onClick={() => set({ [k]: on ? a[k].filter((x) => x !== v) : [...a[k], v].slice(-max) })}>
          {t}
        </button>
      );
    });
  const text = (k: "must" | "ban" | "more", label: string, hint: string, max: number) => (
    <label className="field">
      <span>
        {label} <span className="hint">({hint})</span>
      </span>
      <textarea className="ctl" rows={2} maxLength={max} value={a[k]} onChange={(e) => set({ [k]: e.target.value })} />
    </label>
  );

  const week = weekOf(now.split, now.days);
  const warn = clashes(now);
  const needClass = now.comp !== "no" && !now.cls;

  async function copy() {
    try {
      await navigator.clipboard.writeText(briefText(now, true));
      setCopied("Copied");
    } catch {
      if (briefRef.current) getSelection()?.selectAllChildren(briefRef.current);
      setCopied("Selected, now copy");
    }
    setTimeout(() => setCopied(""), 2500);
  }

  return (
    <div className="tb">
      <div className="tb-main">
        <section className="card">
          <h2>Start from</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Fills in the answers below. Change anything after.
          </p>
          <div className="tb-chips">
            {Object.keys(PRESETS).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={preset === p}
                onClick={() => {
                  setPreset(p);
                  setA(presetAnswers(p));
                }}
              >
                {p}
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Who it&apos;s for</h2>
          <Ask label="Women or men">
            {one("who", [
              ["female", "Women"],
              ["male", "Men"],
              ["any", "Anyone"],
            ])}
          </Ask>
          {a.who !== "any" ? (
            <Ask label="Competing?">
              {one("comp", [
                ["no", "No"],
                ["offseason", "Off-season"],
                ["prep", "In prep"],
              ])}
            </Ask>
          ) : null}
          {a.comp !== "no" && a.who !== "any" ? (
            <Ask label="Class" hint="Brings up that class's focus areas.">
              {one("cls", same(CLASSES[a.who]))}
            </Ask>
          ) : (
            <Ask label="Main goal" hint="One only. Two goals pull the plan in different directions.">
              {one("goal", same(BRIEF_GOALS))}
            </Ask>
          )}
          <Ask label="Level" hint="Sets how technical the exercises are.">
            {one("level", [
              ["Beginner", "Beginner"],
              ["Intermediate", "Intermediate"],
              ["Advanced", "Advanced"],
            ])}
          </Ask>
        </section>

        <section className="card">
          <h2>The week</h2>
          <Ask label="Days a week">{one("days", [2, 3, 4, 5, 6].map((d): Opt<number> => [d, String(d)]))}</Ask>
          <Ask label="Split" hint="Only splits that suit those days. Pick one to get the same week every time.">
            {one("split", (Object.keys(SPLITS) as SplitKey[]).filter((s) => SPLITS[s].days.includes(a.days)).map((s): Opt<SplitKey> => [s, SPLITS[s].label]))}
          </Ask>
          <Ask label="Session length, in minutes" hint="Including warm-up sets and rests.">
            {one("mins", [30, 45, 60, 75, 90].map((m): Opt<number> => [m, String(m)]))}
          </Ask>
        </section>

        <section className="card">
          <h2>Area of focus</h2>
          <Ask label="Bring up" hint="Up to two. Trained first, with the most weekly sets.">
            {many("focus", same(focusChoices(a)), 2)}
          </Ask>
          <Ask label="Keep ticking over" hint="Optional, up to two. Just enough to hold what's there.">
            {many("less", same(AREAS.filter((x) => !a.focus.includes(x))), 2)}
          </Ask>
        </section>

        <section className="card">
          <h2>Equipment</h2>
          <Ask label="Where they train">
            {one(
              "place",
              (Object.keys(PLACES) as Answers["place"][]).map((p): Opt<Answers["place"]> => [p, PLACES[p].label]),
              (p) => ({ kit: PLACES[p].kit }),
            )}
          </Ask>
          {a.place !== "none" ? (
            <details className="fold tb-kit">
              <summary>
                Change the kit list ({a.kit.length} of {LIFT_KIT.length} ticked)
              </summary>
              <div className="fold-body">
              {KIT_GROUPS.map((g) => (
                <Ask key={g.label} label={g.label}>
                  {many("kit", g.keys.map((k): Opt<string> => [k, EQUIPMENT[k]]), LIFT_KIT.length)}
                </Ask>
              ))}
              </div>
            </details>
          ) : null}
          {a.place === "big" || a.place === "small" ? (
            <Ask label="Preference">
              {one("style", [
                ["free", "Mostly free weights"],
                ["bal", "A balance"],
                ["mach", "Mostly machines and cables"],
              ])}
            </Ask>
          ) : null}
        </section>

        <section className="card">
          <h2>How hard</h2>
          <Ask label="Working sets a session" hint="Abs and warm-up sets don't count. 15 is the most.">
            {one("sets", [9, 12, 15].map((s): Opt<number> => [s, String(s)]))}
          </Ask>
          <Ask label="Rep ranges">
            {one("reps", [
              ["low", "Heavier, 5 to 8"],
              ["mix", "Mixed, 6 to 12"],
              ["high", "Higher, 10 to 20"],
            ])}
          </Ask>
          <Ask label="Effort, in reps left in the tank">{one("rir", [3, 2, 1].map((r): Opt<number> => [r, `${r} left`]))}</Ask>
          {intensifiers ? (
            <Ask label="Intensifiers" hint="Drop sets, rest-pause and so on, on the last set.">
              {one("hard", [
                ["no", "None"],
                ["few", "A few a week"],
                ["each", "One each session"],
              ])}
            </Ask>
          ) : null}
          <Ask label="Supersets">
            {one("ss", [
              ["no", "None"],
              ["yes", "Yes, to save time"],
            ])}
          </Ask>
          <Ask label="Abs" hint="Crunch and leg raise types only.">
            {one("abs", [
              ["no", "None"],
              ["two", "Twice a week"],
              ["all", "Every session"],
            ])}
          </Ask>
        </section>

        <section className="card">
          <h2>Limits and must-haves</h2>
          <Ask label="Go easy on" hint="Steers away from exercises that load the area heavily.">
            {many("care", same(CARE), CARE.length)}
          </Ask>
          {text("must", "Must include", "e.g. hip thrust, seated leg curl", 150)}
          {text("ban", "Leave out", "e.g. barbell back squat, burpees", 150)}
          {text("more", "Anything else", "only what the questions don't cover", 250)}
        </section>
      </div>

      <aside className="tb-side">
        <section className="card">
          <h2>Your week</h2>
          <ol className="tb-week">
            {Array.from({ length: now.days }, (_, i) => (
              <li key={i}>
                <span className="muted">Day {i + 1}</span> {week?.[i] ?? "AI picks"}
              </li>
            ))}
          </ol>
          <div className="stack" style={{ gap: 6 }} aria-live="polite">
            {warn.length ? (
              warn.map((w) => (
                <p key={w} className="tb-warn small">
                  {w}
                </p>
              ))
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                About {estMinutes(now)} minutes a session. Nothing clashes.
              </p>
            )}
          </div>
        </section>
        <section className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>What the AI is told</h2>
            <button type="button" className="btn small" onClick={copy}>
              {copied || "Copy"}
            </button>
          </div>
          <pre ref={briefRef} className="tb-brief" tabIndex={0}>
            {briefText(now)}
          </pre>
        </section>
        <form action={action} className="stack" style={{ gap: 8 }}>
          <input type="hidden" name="answers" value={JSON.stringify(now)} />
          <button className="btn primary" disabled={pending || needClass} aria-busy={pending}>
            {pending ? "Drafting… this can take a minute or two" : "Draft the template"}
          </button>
          {state?.error ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {state.error}
            </p>
          ) : null}
          <p className="muted small" style={{ margin: 0 }}>
            It saves as a template for you to check. No client sees it until you copy it onto them and make it live.
          </p>
        </form>
      </aside>
    </div>
  );
}
