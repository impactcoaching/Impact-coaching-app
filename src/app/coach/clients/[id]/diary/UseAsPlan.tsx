"use client";

import { useState, useTransition } from "react";
import { planFromLog } from "@/app/actions/log-plan";

export type PanelMeal = { name: string; what: string; kcal: number; leftOut: string[] };
/** A plan the meals can go into: the draft that's there, or a new draft with this plan's days and targets. */
export type PanelPlan = { into: "draft" | "new"; planId: string | null; days: { id: string; name: string; sub: string; canMatch: boolean }[]; suggested: string | null };

/** "Use as a meal plan" on a logged day: pick the meals, the day they're for and the amounts, then it's a draft on Nutrition. */
export function UseAsPlan({ clientId, first, date, dateText, meals, plans }: { clientId: string; first: string; date: string; dateText: string; meals: PanelMeal[]; plans: PanelPlan[] }) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  const [which, setWhich] = useState(0);
  const plan = plans[which] ?? plans[0];
  const [dayId, setDayId] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<"match" | "log">("match");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const day = plan.days.find((d) => d.id === dayId) ?? plan.days.find((d) => d.id === plan.suggested) ?? plan.days[0] ?? null;
  const picked = meals.filter((m) => !off.includes(m.name));
  const leftOut = picked.flatMap((m) => m.leftOut);
  const how = day?.canMatch ? amounts : "log";

  function go() {
    setError(null);
    start(async () => {
      // Goes to Nutrition when it works, so only an error comes back.
      const r = await planFromLog({ clientId, date, meals: picked.map((m) => m.name), planId: plan.planId, dayId: day?.id ?? null, into: plan.into, amounts: how });
      if (r?.error) setError(r.error);
    });
  }

  return (
    <>
      <button className="btn primary" onClick={() => setOpen(true)}>
        Use as a meal plan
      </button>
      {open ? (
        <>
          <div className="scrim" onClick={() => setOpen(false)} />
          <aside className="panel sheet lp" role="dialog" aria-label="Use as a meal plan">
            <div className="sheet-grab" aria-hidden="true" />
            <div className="panel-head">
              <div>
                <h2>Use as a meal plan</h2>
                <span className="muted small">
                  What {first} ate: {dateText}
                </span>
              </div>
              <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Close">
                ✕
              </button>
            </div>

            <fieldset className="lp-set">
              <legend>Meals to bring over</legend>
              {meals.map((m) => (
                <label key={m.name} className="lp-meal">
                  <input type="checkbox" checked={!off.includes(m.name)} onChange={() => setOff((cur) => (cur.includes(m.name) ? cur.filter((x) => x !== m.name) : [...cur, m.name]))} />
                  <span>
                    <b>{m.name}</b>
                    <span className="muted small">{m.what}</span>
                  </span>
                  <span className="muted small num">{m.kcal.toLocaleString("en-GB")} kcal</span>
                </label>
              ))}
            </fieldset>
            {leftOut.length ? <span className="warnline">Won&apos;t come over, as there are only estimates or no food details: {leftOut.join(", ")}. You can add something in its place.</span> : null}

            {plans.length > 1 ? (
              <fieldset className="lp-set">
                <legend>Where it goes</legend>
                <div className="choices">
                  {plans.map((p, i) => (
                    <label key={p.into} className="choice">
                      <input type="radio" name="lp-into" checked={which === i} onChange={() => (setWhich(i), setDayId(null))} />
                      {p.into === "draft" ? "Your current draft" : "A new draft"}
                      <small>{p.into === "draft" ? "Replaces meals with the same name, keeps the rest" : "With the days and targets they have now"}</small>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {plan.days.length ? (
              <fieldset className="lp-set">
                <legend>Use it for</legend>
                <div className="choices">
                  {plan.days.map((d) => (
                    <label key={d.id} className="choice">
                      <input type="radio" name="lp-day" checked={day?.id === d.id} onChange={() => setDayId(d.id)} />
                      {d.name}
                      <small>{d.sub}</small>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {day?.canMatch ? (
              <fieldset className="lp-set">
                <legend>Amounts</legend>
                <div className="choices">
                  <label className="choice">
                    <input type="radio" name="lp-amounts" checked={how === "match"} onChange={() => setAmounts("match")} />
                    Match to their targets
                    <small>Same foods, grams adjusted to fit</small>
                  </label>
                  <label className="choice">
                    <input type="radio" name="lp-amounts" checked={how === "log"} onChange={() => setAmounts("log")} />
                    Keep as logged
                    <small>You adjust the grams yourself</small>
                  </label>
                </div>
              </fieldset>
            ) : (
              <span className="muted small">Amounts come over as logged. Set protein, carbs and fat targets to match them.</span>
            )}

            {error ? (
              <p className="alert error small" role="alert" style={{ margin: 0 }}>
                {error}
              </p>
            ) : null}
            <button className="btn primary block" onClick={go} disabled={busy || !picked.length} aria-busy={busy}>
              {busy ? "Making the draft…" : plan.into === "draft" ? "Add to the draft" : "Create draft plan"}
            </button>
            <span className="muted small">{first} won&apos;t see it until you make it live. Their diary isn&apos;t changed.</span>
          </aside>
        </>
      ) : null}
    </>
  );
}
