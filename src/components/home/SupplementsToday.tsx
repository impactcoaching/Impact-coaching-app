"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { logHabit } from "@/app/actions/home";
import { dosesPerDay, supLogId, type Supplement } from "@/lib/supplements";

/** Today's supplements from Adam. Tap to tick; "twice a day" takes two taps. */
export function SupplementsToday({ date, items, values: initial, readOnly }: { date: string; items: Supplement[]; values: Record<string, number>; readOnly: boolean }) {
  const [values, setValues] = useState(initial);
  const [err, setErr] = useState("");
  const [, start] = useTransition();
  if (!items.length) return null;

  const tap = (s: Supplement) => {
    const key = supLogId(s);
    const need = dosesPerDay(s);
    const before = values[key] ?? 0;
    const v = before >= need ? 0 : before + 1;
    setValues((x) => ({ ...x, [key]: v }));
    setErr("");
    start(async () => {
      const r = await logHabit({ date, habit_id: key, value: v });
      if (r.error) {
        setValues((x) => ({ ...x, [key]: before }));
        setErr(r.error);
      }
    });
  };
  const done = items.filter((s) => (values[supLogId(s)] ?? 0) >= dosesPerDay(s)).length;

  return (
    <section className="card" style={{ gap: 12 }}>
      <div className="home-head">
        <span className="eyebrow">Supplements</span>
        <span className="small muted">
          {done} of {items.length} taken
        </span>
      </div>
      {items.map((s) => {
        const v = values[supLogId(s)] ?? 0;
        const need = dosesPerDay(s);
        const full = v >= need;
        return (
          <button key={s.id} type="button" className="home-habit" onClick={() => tap(s)} disabled={readOnly} aria-pressed={full}>
            <span className={`home-box${full ? " on" : ""}`} aria-hidden="true">
              {full ? "✓" : v > 0 ? v : ""}
            </span>
            <span style={{ minWidth: 0 }}>
              {s.name}
              <small className="muted" style={{ display: "block", fontSize: 12.5 }}>
                {[s.amount, s.timing, need > 1 ? `${v} of ${need} today` : null].filter(Boolean).join(" · ")}
              </small>
            </span>
          </button>
        );
      })}
      <Link href="/app/food#supplements" className="small" style={{ fontWeight: 600 }}>
        Full list and notes ›
      </Link>
      {err ? (
        <p className="alert error small" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      ) : null}
    </section>
  );
}
