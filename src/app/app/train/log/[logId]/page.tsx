import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { LogEditor, type EditSet } from "./LogEditor";
import { clipsWithEarlier } from "@/lib/set-videos-server";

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
  // Set videos in this workout, and which have an earlier one of the same exercise to compare with.
  const { data: vids } = await supabase
    .from("set_logs")
    .select("exercise_name, set_number, weight_kg, reps, video_path")
    .eq("log_id", log.id)
    .not("video_path", "is", null)
    .order("created_at");
  const comparable = await clipsWithEarlier(supabase, user.id, (vids ?? []).map((v) => v.video_path as string));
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
      {vids?.length ? (
        <section className="card stack" style={{ gap: 8 }}>
          <h2 style={{ margin: 0 }}>Your videos</h2>
          <ul className="clist">
            {vids.map((v) => (
              <li key={v.video_path as string} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span>
                  <b>{v.exercise_name}</b>
                  <span className="muted small">
                    {" "}
                    · set {v.set_number} · {v.weight_kg ?? "BW"} × {v.reps ?? "–"}
                  </span>
                </span>
                {comparable.has(v.video_path as string) ? (
                  <Link className="mini pink" style={{ flex: "none" }} href={`/app/train/compare?v=${encodeURIComponent(v.video_path as string)}&log=${log.id}`}>
                    ⇆ Compare
                  </Link>
                ) : (
                  <span className="muted small" style={{ flex: "none" }}>First video of this one</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <LogEditor logId={log.id} note={log.client_note} sets={sets} readOnly={readOnly} />
    </>
  );
}
