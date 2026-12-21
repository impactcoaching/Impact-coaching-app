"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { saveDailyCheckin } from "@/app/actions/daily-checkin";
import { DAILY_SCORES, type DailyKey, type DailyRow } from "@/lib/daily-checkin";
import { useBrand } from "@/components/BrandProvider";
import { Sheet } from "./Sheet";

/** The daily mini check-in on Home: a few taps, gathered into the main check-in on check-in day. */
export function DailyCheckinCard({
  date,
  entry,
  days,
  checkinToday,
  readOnly,
}: {
  date: string;
  entry: DailyRow | null;
  /** Days done since their last check-in (today included). */
  days: number;
  /** Their check-in is due today. */
  checkinToday: boolean;
  readOnly: boolean;
}) {
  const { COACH_NAME } = useBrand();
  const [saved, setSaved] = useState<DailyRow | null>(entry);
  const [open, setOpen] = useState(false);
  const [scores, setScores] = useState<Partial<Record<DailyKey, number>>>({});
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const done = !!saved;
  const count = days + (done && !entry ? 1 : 0);

  const openSheet = () => {
    setScores(saved?.scores ?? {});
    setNote(saved?.note ?? "");
    setErr("");
    setOpen(true);
  };
  const save = () => {
    // Close the iPhone keyboard first, or the home-screen app can leave the bottom tabs off screen.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    start(async () => {
      const r = await saveDailyCheckin({ date, scores, note });
      if (r.error) return setErr(r.error);
      setSaved({ log_date: date, scores, note: note.trim() || null });
      setOpen(false);
    });
  };

  const summary = saved
    ? DAILY_SCORES.filter((s) => saved.scores[s.key] != null)
        .map((s) => `${s.short} ${saved.scores[s.key]}`)
        .join(" · ")
    : "";

  return (
    <>
      <section className="card" data-tour="home-daily">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <span className="eyebrow">Daily check-in</span>
          {count ? <span className="small muted">{count} day{count === 1 ? "" : "s"} this week</span> : null}
        </div>
        {done ? (
          <>
            <b>Done for today ✓</b>
            {summary ? <span className="small muted">{summary}</span> : null}
            {saved?.note ? <span className="small muted">“{saved.note}”</span> : null}
          </>
        ) : (
          <>
            <b>How&apos;s today?</b>
            <span className="small muted">A few quick scores, about 30 seconds. They&apos;re gathered into your main check-in for {COACH_NAME}, so you won&apos;t repeat yourself.</span>
          </>
        )}
        {checkinToday && count ? (
          <Link href="/app/checkin" className="small" style={{ fontWeight: 600 }}>
            It&apos;s check-in day: your daily scores are ready to go in ›
          </Link>
        ) : null}
        {readOnly ? null : (
          <button type="button" className={done ? "mini" : "btn primary"} onClick={openSheet} style={done ? { alignSelf: "flex-start" } : undefined}>
            {done ? "Change" : "Score today"}
          </button>
        )}
      </section>
      {open ? (
        <Sheet title="How's today?" onClose={() => setOpen(false)}>
          <p className="muted small" style={{ margin: 0 }}>
            Tap what fits. Skip any you like.
          </p>
          {DAILY_SCORES.map((s) => (
            <div key={s.key} className="qblock daily-q">
              <span className="qlabel">{s.label}</span>
              <div className="scale" role="radiogroup" aria-label={s.label}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={scores[s.key] === n}
                    className={scores[s.key] === n ? "on" : ""}
                    onClick={() =>
                      setScores((c) => {
                        const next = { ...c };
                        if (next[s.key] === n) delete next[s.key];
                        else next[s.key] = n;
                        return next;
                      })
                    }
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="scale-ends">
                <span>{s.low}</span>
                <span>{s.high}</span>
              </div>
            </div>
          ))}
          <label className="field">
            <span>
              Anything about today? <span className="hint">(optional)</span>
            </span>
            <textarea className="ctl" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {err ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {err}
            </p>
          ) : null}
          <button type="button" className="btn primary" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </Sheet>
      ) : null}
    </>
  );
}
