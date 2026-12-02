import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { workoutxReady } from "@/lib/workoutx";
import { ExerciseEditor } from "./ExerciseEditor";
import { MUSCLES } from "@/lib/options";
import { GuideEditor } from "./GuideEditor";
import { cleanMuscles, readGuide } from "@/lib/muscles";
import { shareExercise } from "@/app/actions/demos";

export default async function ExercisePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const { supabase } = await requireCoach();
  const { data: e } = await supabase
    .from("exercises")
    .select("id, name, muscle, equipment, cues, demo_url, demo_path, wx_female, wx_male, wx_auto")
    .eq("id", id)
    .maybeSingle();
  if (!e) notFound();
  const [{ data: muscles }, { count: used }] = await Promise.all([
    supabase.from("exercises").select("muscle"),
    supabase.from("workout_exercises").select("id", { count: "exact", head: true }).eq("exercise_id", id),
  ]);
  // The guide and muscles arrive with 0061_exercise_guides.sql; select("*") works before and after.
  const { data: full } = await supabase.from("exercises").select("*").eq("id", id).maybeSingle();
  const g = (full ?? {}) as Record<string, unknown>;
  // A client's own exercise (0063): only they and Adam see it until it's shared.
  const ownerId = typeof g.owner_id === "string" ? g.owner_id : null;
  const { data: owner } = ownerId ? await supabase.from("profiles").select("full_name").eq("id", ownerId).maybeSingle() : { data: null };
  const muscleList = [...new Set([...MUSCLES, ...(muscles ?? []).map((m) => m.muscle)])];
  return (
    <>
      <Link href="/coach/library" className="small muted">
        ← Library
      </Link>
      <span className="eyebrow">{e.muscle}</span>
      <h1>{e.name}</h1>
      {error === "in-use" ? (
        <p className="alert error" role="alert">
          This exercise is in a client&apos;s programme, so it can&apos;t be deleted. Swap it out of their programme first.
        </p>
      ) : null}
      {ownerId ? (
        <form action={shareExercise} className="alert row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>
            Added by {owner?.full_name || "a client"}. Only they and you can see it.
          </span>
          <input type="hidden" name="id" value={e.id} />
          <button className="btn small">Add to library for everyone</button>
        </form>
      ) : null}
      <ExerciseEditor
        exercise={{ ...e, equipment: e.equipment ?? [], wx_auto: Boolean(e.wx_auto) }}
        muscles={muscleList}
        stockReady={workoutxReady()}
        usedCount={used ?? 0}
      />
      <GuideEditor id={e.id} name={e.name} guide={readGuide(g.guide)} main={cleanMuscles(g.muscles_main)} also={cleanMuscles(g.muscles_also)} />
    </>
  );
}
