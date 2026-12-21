"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { logHabit } from "@/app/actions/home";
import { habitOnTrack, habitStep, unitWord, type Habit } from "@/lib/home";

/** The habits Adam pinned to Home: tick-off ones and counted ones (at least / no more than). */
export function HabitsToday({
  date,
  habits,
  values: initial,
  total,
  readOnly,
  title = "Today's habits",
}: {
  date: string;
  habits: Habit[];
  values: Record<string, number>;
  total: number;
  readOnly: boolean;
  /** History uses it for other days. */
  title?: string;
}) {
  const [values, setValues] = useState(initial);
  const [err, setErr] = useState("");
  const [, start] = useTransition();
  if (!habits.length) return null;

  const set = (h: Habit, v: number) => {
    const before = values[h.id] ?? 0;
    setValues((x) => ({ ...x, [h.id]: v }));
    setErr("");
    start(async () => {
      const r = await logHabit({ date, habit_id: h.id, value: v });
      if (r.error) {
        setValues((x) => ({ ...x, [h.id]: before }));
        setErr(r.error);
      }
    });
  };
  const onTrack = habits.filter((h) => habitOnTrack(h, values[h.id] ?? 0)).length;

  return (
    <section className="card" data-tour="home-habits" style={{ gap: 12 }}>
      <div className="home-head">
        <span className="eyebrow">{title}</span>
        <span className="small muted">
          {onTrack} of {habits.length} {habits.some((h) => h.kind !== "tick") ? "on track" : "done"}
        </span>
      </div>
      {habits.map((h) => {
        const v = values[h.id] ?? 0;
        if (h.kind === "tick" || !h.target) {
          return (
            <button key={h.id} type="button" className="home-habit" onClick={() => set(h, v > 0 ? 0 : 1)} disabled={readOnly} aria-pressed={v > 0}>
              <span className={`home-box${v > 0 ? " on" : ""}`} aria-hidden="true">
                {v > 0 ? "✓" : ""}
              </span>
              {h.text}
            </button>
          );
        }
        const t = h.target;
        const note =
          h.kind === "max" ? (
            v > t ? (
              <small className="over">
                Over your max of {t} {unitWord(h.unit, t)}
              </small>
            ) : (
              <small>
                {t - v} {unitWord(h.unit, t - v)} left · max {t}
              </small>
            )
          ) : v >= t ? (
            <small className="good">
              Target hit, {t} {unitWord(h.unit, t)}
            </small>
          ) : (
            <small>
              {v} of {t} {unitWord(h.unit, t)}
            </small>
          );
        const step = habitStep(h);
        return (
          <div key={h.id} className="home-count">
            <span className="lbl">
              {h.text}
              {note}
            </span>
            <span className="home-stepper">
              <button type="button" onClick={() => set(h, Math.max(0, v - step))} disabled={readOnly || v <= 0} aria-label={`One less: ${h.text}`}>
                −
              </button>
              <b className="num" aria-live="polite">
                {v}
              </b>
              <button type="button" onClick={() => set(h, v + step)} disabled={readOnly} aria-label={`One more: ${h.text}`}>
                +
              </button>
            </span>
          </div>
        );
      })}
      {total > habits.length ? (
        <Link href="/app/habits" className="small" style={{ fontWeight: 600 }}>
          All {total} habits ›
        </Link>
      ) : null}
      {err ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      ) : null}
    </section>
  );
}
