"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { endHoliday, saveHoliday } from "@/app/actions/stage";
import { addDays } from "@/lib/nutrition";
import { HOLIDAY_FOOD, HOLIDAY_TRAIN, fmtShort, type Holiday } from "@/lib/stage";

export function HolidayForm({ holiday, away, today, defaultStart, nearShow, readOnly }: { holiday: Holiday | null; away: boolean; today: string; defaultStart: string; nearShow: boolean; readOnly: boolean }) {
  const router = useRouter();
  const [from, setFrom] = useState(holiday?.starts_on ?? defaultStart);
  const [to, setTo] = useState(holiday?.ends_on ?? addDays(defaultStart, 7));
  const [train, setTrain] = useState<Holiday["train"]>(holiday?.train ?? "hotel");
  const [food, setFood] = useState<Holiday["food"]>(nearShow ? "track" : (holiday?.food ?? "simple"));
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, start] = useTransition();

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveHoliday({ id: holiday?.id ?? null, starts_on: from, ends_on: to, train, food: nearShow ? "track" : food });
      if (r.error) setMsg({ error: r.error });
      else router.push("/app");
    });
  }
  function end() {
    if (!holiday) return;
    setMsg(null);
    start(async () => {
      const r = await endHoliday(holiday.id);
      if (r.error) setMsg({ error: r.error });
      else router.push("/app");
    });
  }

  return (
    <section className="card">
      {holiday ? (
        <p className="alert ok small" style={{ margin: 0 }}>
          {away ? `On holiday until ${fmtShort(holiday.ends_on)}.` : `Holiday mode starts ${fmtShort(holiday.starts_on)}.`} Change anything below.
        </p>
      ) : null}
      <div className="grid2">
        <label className="field">
          <span>From</span>
          <input type="date" className="ctl" value={from} min={holiday && away ? holiday.starts_on : today} onChange={(e) => setFrom(e.target.value)} disabled={!!holiday && away} />
        </label>
        <label className="field">
          <span>Back</span>
          <input type="date" className="ctl" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="small" style={{ fontWeight: 600 }}>Where will you train?</span>
        <div className="choices tight">
          {(Object.keys(HOLIDAY_TRAIN) as Holiday["train"][]).map((k) => (
            <label key={k} className="choice">
              <input type="radio" name="train" checked={train === k} onChange={() => setTrain(k)} />
              {HOLIDAY_TRAIN[k].label}
              <small>{HOLIDAY_TRAIN[k].hint}</small>
            </label>
          ))}
        </div>
      </div>
      {nearShow ? null : (
        <div className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Food while you&apos;re away</span>
          <div className="choices tight">
            {(Object.keys(HOLIDAY_FOOD) as Holiday["food"][]).map((k) => (
              <label key={k} className="choice">
                <input type="radio" name="food" checked={food === k} onChange={() => setFood(k)} />
                {HOLIDAY_FOOD[k].label}
                <small>{HOLIDAY_FOOD[k].hint}</small>
              </label>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="btn primary block" disabled={busy || readOnly} onClick={save}>
        {busy ? "Saving…" : holiday ? "Save changes" : "Turn on holiday mode"}
      </button>
      {holiday ? (
        <button type="button" className="btn block" disabled={busy || readOnly} onClick={end}>
          {away ? "I'm back early" : "Cancel this holiday"}
        </button>
      ) : null}
      {msg?.error ? <p className="alert error small" style={{ margin: 0 }}>{msg.error}</p> : null}
    </section>
  );
}
