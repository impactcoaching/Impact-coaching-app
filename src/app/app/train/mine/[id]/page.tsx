import Link from "next/link";
import { exercisesFor } from "@/lib/exercise-scope";
import { notFound, redirect } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { deleteOwnWorkout } from "@/app/actions/own-plans";
import { OwnWorkoutBuilder, type BuilderRow } from "./OwnWorkoutBuilder";
import type { LibExercise } from "@/components/ExerciseSearch";
import type { Intensifier } from "@/lib/training";

/** A client building or editing one of their own workouts. */
export default async function OwnWorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, profile } = await requireClientView();
  if (!["active", "trial", "self_guided", "paused"].includes(profile.status)) redirect("/app/train");
  const isNew = id === "new";
  const [{ data: lib }, { data: w }] = await Promise.all([
    exercisesFor<LibExercise>(supabase, "id, name, muscle, equipment", user.id).then((data) => ({ data })),
    isNew
      ? Promise.resolve({ data: null })
      : supabase
          .from("workouts")
          .select("id, name, programmes!inner(client_made), workout_exercises(exercise_id, position, work_sets, reps_min, reps_max, rest_seconds, intensifier, intensifier_on, exercise:exercises!workout_exercises_exercise_id_fkey(name, muscle))")
          .eq("id", id)
          .eq("client_id", user.id)
          .eq("programmes.client_made", true)
          .maybeSingle(),
  ]);
  if (!isNew && !w) notFound();
  type Ex = { exercise_id: string; position: number; work_sets: number; reps_min: number | null; reps_max: number | null; rest_seconds: number; intensifier: Intensifier | null; intensifier_on: "last" | "all" | null; exercise: { name: string; muscle: string } | null };
  const rows: BuilderRow[] = ((w?.workout_exercises as unknown as Ex[] | undefined) ?? [])
    .sort((a, b) => a.position - b.position)
    .map((e) => ({
      exercise_id: e.exercise_id,
      name: e.exercise?.name ?? "Exercise",
      muscle: e.exercise?.muscle ?? "",
      work_sets: e.work_sets,
      reps_min: e.reps_min ?? e.reps_max ?? 8,
      reps_max: e.reps_max ?? e.reps_min ?? 12,
      rest_seconds: e.rest_seconds,
      intensifier: e.intensifier ?? null,
      intensifier_on: e.intensifier_on === "all" ? "all" : "last",
    }));
  const library = ((lib ?? []) as LibExercise[]).map((e) => ({ ...e, equipment: e.equipment ?? [] }));

  return (
    <>
      <Link href="/app/train" className="small" style={{ textDecoration: "none" }}>
        ‹ Train
      </Link>
      <span className="eyebrow">My workouts</span>
      <h1>
        {isNew ? "Build a workout" : "Edit workout"}
        <span>your way</span>
      </h1>
      <OwnWorkoutBuilder id={isNew ? null : id} startName={(w?.name as string | undefined) ?? ""} startRows={rows} library={library} />
      {!isNew ? (
        <form action={deleteOwnWorkout}>
          <input type="hidden" name="workout_id" value={id} />
          <button className="btn small" style={{ width: "100%" }}>
            Delete this workout
          </button>
        </form>
      ) : null}
    </>
  );
}
