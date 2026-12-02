"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addExerciseToWorkout } from "@/app/actions/own-plans";
import { ExerciseSearch, type LibExercise } from "@/components/ExerciseSearch";

/** For a self-guided client's own or empty workout: add an exercise mid-session. */
export function AddExercise({ workoutId, library, startOpen }: { workoutId: string; library: LibExercise[]; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!open)
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        + Add an exercise
      </button>
    );
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <span className="eyebrow">Add an exercise</span>
        <button type="button" className="link small" onClick={() => setOpen(false)} style={{ background: "none", border: 0 }}>
          Close
        </button>
      </div>
      <ExerciseSearch
        library={library}
        busy={busy}
        canCreate
        onPick={(e) =>
          start(async () => {
            setError(null);
            const res = await addExerciseToWorkout({ workoutId, exerciseId: e.id });
            if (res.error) setError(res.error);
            else {
              setOpen(false);
              router.refresh();
            }
          })
        }
      />
      <span className="muted small">It goes in with 3 sets of 8 to 12.</span>
      {error ? (
        <p className="alert error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
