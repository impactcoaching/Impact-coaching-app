"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { coachSetTrainDays } from "@/app/actions/training-days";
import { DayPicker, WeekList, WeekNotes } from "@/components/TrainDays";
import { arrangeWeek, clashes, currentWeek, dayList, weekScore, type DaySession } from "@/lib/training-days";
import { WEEKDAYS } from "@/lib/cardio";

/** Coach Training page: the client's usual days, how the live programme sits on them, and the Full body/Upper/Lower swap. */
export function CoachTrainDays({
  clientId,
  first,
  saved,
  sessions,
  suggested,
  canSwap,
}: {
  clientId: string;
  first: string;
  saved: number[] | null;
  sessions: DaySession[];
  suggested: number[];
  canSwap: boolean;
}) {
  const [days, setDays] = useState<number[]>(saved?.length ? saved : suggested);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const router = useRouter();
  const same = !!saved?.length && saved.join() === days.join();
  const week = same ? currentWeek(sessions) : arrangeWeek(sessions, days).week;
  const left = same ? clashes(week) : [];
  // Adam may have changed sessions since: moving them again might do better.
  const better = same && left.length > 0 && arrangeWeek(sessions, days).clash + 0.01 < weekScore(week);

  const save = (swap: boolean) =>
    start(async () => {
      setMsg({});
      const r = await coachSetTrainDays(clientId, days, swap);
      setMsg(r.error ? { error: r.error } : { ok: r.ok });
      if (!r.error) router.refresh();
    });

  return (
    <section className="card stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
        <h2 style={{ margin: 0 }}>Training days</h2>
        {suggested.length ? <span className="chip">From their logs: {dayList(suggested)}</span> : null}
      </div>
      {!saved?.length ? <p className="fine">{first} hasn&apos;t picked their days yet.{suggested.length ? " Ticked from the workouts they've logged." : ""}</p> : null}
      <DayPicker value={days} onChange={setDays} disabled={pending} />
      {week.length ? <WeekList week={week} /> : null}
      {same ? (
        left.length ? (
          <>
            <p className="alert small" style={{ margin: 0 }}>
              <b>
                {WEEKDAYS[left[0].from - 1]} and {WEEKDAYS[left[0].to - 1]} both train {left[0].shared.map((s) => s.toLowerCase()).join(", ")}.
              </b>{" "}
              {better ? "Moving sessions round would help." : canSwap ? "Moving sessions round can't fix this with three full body days." : "Moving sessions round can't fix this: change a session, or their days."}
            </p>
            {better ? (
              <button type="button" className="btn" disabled={pending} onClick={() => save(false)} style={{ alignSelf: "flex-start" }}>
                Arrange sessions again
              </button>
            ) : null}
            {canSwap && !better ? (
              <>
                <button type="button" className="btn primary" disabled={pending} onClick={() => save(true)} style={{ alignSelf: "flex-start" }}>
                  Swap to Full body, Upper, Lower
                </button>
                <p className="fine">Keeps Full body A and swaps the other two for Upper A and Lower A from the 4-day plan. Or leave it as it is. Past logs stay as they are.</p>
              </>
            ) : null}
          </>
        ) : null
      ) : (
        <>
          <WeekNotes days={days} sessions={sessions} canSwap={false} who={first} />
          <button type="button" className="btn primary" disabled={pending || !days.length} onClick={() => save(false)} style={{ alignSelf: "flex-start" }}>
            {pending ? "Saving…" : "Save days and arrange sessions"}
          </button>
        </>
      )}
      {msg.ok ? <span className="chip pink" style={{ alignSelf: "flex-start" }}>{msg.ok}</span> : null}
      {msg.error ? <p className="alert error small" style={{ margin: 0 }}>{msg.error}</p> : null}
    </section>
  );
}
