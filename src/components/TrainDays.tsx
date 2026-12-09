"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { WEEKDAYS } from "@/lib/cardio";
import { setMyTrainDays } from "@/app/actions/training-days";
import { Sheet } from "@/components/home/Sheet";
import { arrangeWeek, backToBack, cleanDays, clashes, dayList, muscleLine, pairText, shortName, type DaySession, type WeekRow } from "@/lib/training-days";
import { useBrand } from "@/components/BrandProvider";

/** Seven day buttons, Monday first. */
export function DayPicker({ value, onChange, disabled, name }: { value: number[]; onChange: (d: number[]) => void; disabled?: boolean; name?: string }) {
  const toggle = (d: number) => onChange(value.includes(d) ? value.filter((x) => x !== d) : cleanDays([...value, d]));
  return (
    <div className="wdp" role="group" aria-label="Training days">
      {WEEKDAYS.map((w, i) => (
        <button key={w} type="button" aria-pressed={value.includes(i + 1)} aria-label={w} disabled={disabled} onClick={() => toggle(i + 1)}>
          {w.slice(0, 2)}
        </button>
      ))}
      {name ? value.map((d) => <input key={d} type="hidden" name={name} value={d} />) : null}
    </div>
  );
}

/** The week, one row a session (or every day with rests when `rests` is set). Clashing days are outlined. */
export function WeekList({ week, rests }: { week: WeekRow[]; rests?: boolean }) {
  const bad = new Set(clashes(week).flatMap((c) => [c.from, c.to]));
  const rows = rests ? [1, 2, 3, 4, 5, 6, 7].flatMap((d) => (week.some((w) => w.day === d) ? week.filter((w) => w.day === d) : [{ day: d, id: `rest${d}`, name: "", muscles: {} }])) : week;
  return (
    <ul className="wk">
      {rows.map((r, i) => (
        <li key={`${r.id}${r.day}${i}`} className={!r.name ? "rest" : bad.has(r.day) ? "bad" : undefined}>
          <span className="d">{WEEKDAYS[r.day - 1]}</span>
          <span className="n">{r.name ? shortName(r.name) : "Rest"}</span>
          {r.name ? <span className="m">{muscleLine(r.muscles)}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** What the preview means, in a line or two: clashes left, the swap, sessions or days spare. */
export function WeekNotes({ days, sessions, canSwap, who = "you" }: { days: number[]; sessions: DaySession[]; canSwap: boolean; who?: "you" | string }) {
  const { COACH_NAME } = useBrand();
  const { week, spare } = arrangeWeek(sessions, days);
  const left = clashes(week);
  const you = who === "you";
  const extraDays = days.length - week.length;
  return (
    <>
      {left.length && canSwap ? (
        <p className="fine">
          {pairText(left[0].from, left[0].to)} are back to back, so {you ? "your" : "their"} two full body sessions there become an upper body and a lower body session.
        </p>
      ) : left.length ? (
        <p className="alert small" style={{ margin: 0 }}>
          {pairText(left[0].from, left[0].to)} both train {left[0].shared.map((s) => s.toLowerCase()).join(", ")}.{" "}
          {you ? `Spreading your days out would give those muscles a rest, or ${COACH_NAME} can change your sessions.` : "Spread the days out, or change a session."}
        </p>
      ) : week.length && backToBack(days).length ? (
        <p className="fine">Back-to-back days never train the same muscles.</p>
      ) : null}
      {spare.length ? (
        <p className="fine">
          Not on a day: {spare.map(shortName).join(", ")}. {you ? "Fit it in when you can." : "They can do it any day."}
        </p>
      ) : null}
      {extraDays > 0 && week.length ? <p className="fine">{you ? "Spare days are free for cardio or a class." : `${extraDays} spare day${extraDays > 1 ? "s" : ""} with no session.`}</p> : null}
    </>
  );
}

/** Client Train page: their training days under the week, and a sheet to change them. */
export function ClientTrainDays({ initial, sessions, canSwap, suggested }: { initial: number[] | null; sessions: DaySession[]; canSwap: boolean; suggested: number[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
      <span className="muted small">
        {initial?.length ? `Your training days: ${dayList(initial)}` : "Tell us the days you usually train and we'll set your sessions around them."}
      </span>
      <button type="button" className="link small" onClick={() => setOpen(true)}>
        {initial?.length ? "Change days" : "Pick your days"}
      </button>
      {open ? <DaysSheet initial={initial?.length ? initial : suggested} sessions={sessions} canSwap={canSwap} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function DaysSheet({ initial, sessions, canSwap, onClose }: { initial: number[]; sessions: DaySession[]; canSwap: boolean; onClose: () => void }) {
  const [days, setDays] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  const { week } = arrangeWeek(sessions, days);
  const save = () =>
    start(async () => {
      const r = await setMyTrainDays(days);
      if (r.error) return setError(r.error);
      router.refresh();
      onClose();
    });
  return (
    <Sheet title="Your training days" onClose={onClose}>
      <p className="muted small" style={{ margin: 0 }}>
        Pick the days you usually train. Your sessions move to fit, and your food plan&apos;s training and rest days follow.
      </p>
      <DayPicker value={days} onChange={setDays} disabled={pending} />
      {week.length ? (
        <>
          <span className="seg-lbl">How your week will look</span>
          <WeekList week={week} />
        </>
      ) : null}
      <WeekNotes days={days} sessions={sessions} canSwap={canSwap} />
      {error ? <p className="alert error small" role="alert" style={{ margin: 0 }}>{error}</p> : null}
      <button type="button" className="btn primary block" disabled={pending || !days.length} onClick={save}>
        {pending ? "Saving…" : "Save my days"}
      </button>
    </Sheet>
  );
}

const LATER = "impact.trainDaysLater";

/** Home: asked once of current clients who haven't said their days yet. Pre-ticked from their recent workouts. */
export function TrainDaysAsk({ suggested, sessions, canSwap }: { suggested: number[]; sessions: DaySession[]; canSwap: boolean }) {
  const [hidden, setHidden] = useState(true);
  const [days, setDays] = useState(suggested);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    let later = 0;
    try {
      later = Number(localStorage.getItem(LATER) ?? 0);
    } catch {}
    setHidden(later > Date.now());
  }, []);
  if (hidden) return null;
  const save = () =>
    start(async () => {
      const r = await setMyTrainDays(days);
      if (r.error) return setError(r.error);
      setHidden(true);
      router.refresh();
    });
  const later = () => {
    try {
      localStorage.setItem(LATER, String(Date.now() + 7 * 864e5));
    } catch {}
    setHidden(true);
  };
  return (
    <section className="card stack ask-card" style={{ gap: 10 }}>
      <span className="eyebrow">Quick one</span>
      <h2 style={{ margin: 0 }}>Which days do you usually train?</h2>
      <p className="muted small" style={{ margin: 0 }}>
        {suggested.length ? "We've ticked the days you've trained lately. Change them if they're not right, and we" : "Tick your usual days and we"}&apos;ll set your sessions so you&apos;re never training the same muscles two days running.
      </p>
      <DayPicker value={days} onChange={setDays} disabled={pending} />
      <WeekNotes days={days} sessions={sessions} canSwap={canSwap} />
      {error ? <p className="alert error small" role="alert" style={{ margin: 0 }}>{error}</p> : null}
      <button type="button" className="btn primary block" disabled={pending || !days.length} onClick={save}>
        {pending ? "Saving…" : "These are my days"}
      </button>
      <button type="button" className="link small" style={{ alignSelf: "center" }} onClick={later}>
        Ask me later
      </button>
    </section>
  );
}
