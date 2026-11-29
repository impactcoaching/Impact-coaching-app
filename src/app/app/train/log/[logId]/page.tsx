import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { LogEditor, type EditSet } from "./LogEditor";

/** A finished workout, so a client can fix a weight or reps they got wrong, or delete it. */
export default async function WorkoutLogPage({ params }: { params: Promise<{ logId: string }> }) {
  const { logId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(logId)) notFound();
  const { supabase, user, profile, readOnly } = await requireClientView();
  const { data: log } = await supabase
    .from("workout_logs")
    .select("id, workout_name, started_at, client_note, set_logs(id, exercise_name, set_kind, set_number, weight_kg, reps, intensifier_done, workout_exercise:workout_exercises(position))")
    .eq("id", logId)
    .eq("client_id", user.id)
    .maybeSingle();
  if (!log) notFound();
  type Row = Omit<EditSet, "position"> & { workout_exercise: { position: number } | null };
  const sets: EditSet[] = ((log.set_logs ?? []) as unknown as Row[])
    .map(({ workout_exercise, ...s }) => ({ ...s, position: workout_exercise?.position ?? 999 }))
    .sort((a, b) => a.position - b.position || a.exercise_name.localeCompare(b.exercise_name) || (a.set_kind === b.set_kind ? 0 : a.set_kind === "warmup" ? -1 : 1) || a.set_number - b.set_number);
  const when = new Date(log.started_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: profile.time_zone || "Europe/London" });

  return (
    <>
      <Link href="/app/train" className="link small">
        ‹ Train
      </Link>
      <span className="eyebrow">{when}</span>
      <h1>
        {log.workout_name}
        <span>check or fix</span>
      </h1>
      <LogEditor logId={log.id} note={log.client_note} sets={sets} readOnly={readOnly} />
    </>
  );
}
