import { redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { keepWorkout } from "@/app/actions/own-plans";

/** After an empty workout: save it to My workouts for next time, or not. */
export default async function KeepWorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireClientView();
  const { data: w } = await supabase.from("workouts").select("id, name, draft, workout_exercises(count)").eq("id", id).eq("client_id", user.id).maybeSingle();
  if (!w || !w.draft) redirect("/app/train");
  const n = (w.workout_exercises as unknown as { count: number }[])[0]?.count ?? 0;
  return (
    <>
      <span className="eyebrow">Workout done</span>
      <h1>
        Nice work<span>it&apos;s saved</span>
      </h1>
      <form action={keepWorkout} className="card stack">
        <input type="hidden" name="workout_id" value={w.id} />
        <h2>Save as a workout?</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Keep these {n} exercise{n === 1 ? "" : "s"} so you can start it again in one tap. Your weights show as &quot;last time&quot; next go.
        </p>
        <label className="field">
          Name
          <input className="ctl" name="name" maxLength={60} placeholder="e.g. Glutes and hamstrings" />
        </label>
        <button className="btn primary" name="keep" value="1">
          Save to My workouts
        </button>
        <button className="btn" name="keep" value="0">
          Not now
        </button>
      </form>
      <p className="muted small" style={{ margin: 0 }}>
        Every workout you log counts towards your strength trend in the 2-weekly review, saved or not.
      </p>
    </>
  );
}
