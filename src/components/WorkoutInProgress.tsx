"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLatestDraft } from "@/lib/workout-draft";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Sits above the tab bar on every other page while a workout is under way, so it's one tap back to it. */
export function WorkoutInProgress({ userId }: { userId: string }) {
  const draft = useLatestDraft(userId);
  const path = usePathname();
  const [now, setNow] = useState(() => Date.now());
  const resting = !!draft?.rest && draft.rest.end > now;
  useEffect(() => {
    if (!resting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [resting]);
  useEffect(() => setNow(Date.now()), [draft]);

  if (!draft) return null;
  const href = `/app/train/${draft.workoutId}`;
  if (path === href) return null;
  const done = Object.values(draft.rows).filter((r) => r.done).length;
  return (
    <Link href={href} className="wipbar" aria-label={`Workout in progress: ${draft.name}. Go back to it.`}>
      <span className="wipbar-dot" aria-hidden="true" />
      <span className="wipbar-text">
        <span className="eyebrow">Workout in progress</span>
        <b>{draft.name}</b>
        <span className="muted small num">
          {done} of {draft.total} sets done
          {resting ? ` · rest ${mmss(Math.ceil((draft.rest!.end - now) / 1000))}` : ""}
        </span>
      </span>
      <span className="wipbar-go">Back to it ›</span>
    </Link>
  );
}
