import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { LogEditor, type EditSet } from "./LogEditor";
import { clipsWithEarlier } from "@/lib/set-videos-server";
import { measureOf, measured, readAthlete, type SetNumbers } from "@/lib/athlete";

/** A finished workout, so a client can fix a weight or reps they got wrong, or delete it. */
export default async function WorkoutLogPage({ params }: { params: Promise<{ logId: string }> }) {
  const { logId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(logId)) notFound();
  const { supabase, user, profile, readOnly } = await requireClientView();
  // "*" so this works before 0099_athlete_setup.sql adds secs, cm and metres.
  const [{ data: log }, { data: cs }] = await Promise.all([
    supabase
      .from("workout_logs")
      .select("id, workout_name, started_at, client_note, set_logs(*, workout_exercise:workout_exercises(position, reps_type))")
      .eq("id", logId)
      .eq("client_id", user.id)
      .maybeSingle(),
    supabase.from("client_settings").select("*").eq("client_id", user.id).maybeSingle(),
  ]);
  if (!log) notFound();
  const athlete = !!readAthlete((cs as Record<string, unknown> | null)?.athlete);
  type Row = Omit<EditSet, "position" | "measure"> & { workout_exercise: { position: number; reps_type: string } | null };
  // The boxes to show: what was logged decides, then (for athletes) what the exercise is.
  const boxes = (s: Row): EditSet["measure"] =>
    s.secs != null ? "time" : s.cm != null ? "jump" : s.metres != null ? "carry" : athlete && s.reps == null ? measureOf({ name: s.exercise_name, reps_type: s.workout_exercise?.reps_type }) : "lift";
  const sets: EditSet[] = ((log.set_logs ?? []) as unknown as Row[])
    .map((r) => ({
      id: r.id,
      exercise_name: r.exercise_name,
      set_kind: r.set_kind,
      set_number: r.set_number,
      weight_kg: r.weight_kg,
      reps: r.reps,
      secs: r.secs ?? null,
      cm: r.cm ?? null,
      metres: r.metres ?? null,
      intensifier_done: r.intensifier_done,
      position: r.workout_exercise?.position ?? 999,
      measure: boxes(r),
    }))
    .sort((a, b) => a.position - b.position || a.exercise_name.localeCompare(b.exercise_name) || (a.set_kind === b.set_kind ? 0 : a.set_kind === "warmup" ? -1 : 1) || a.set_number - b.set_number);
  // Set videos in this workout, and which have an earlier one of the same exercise to compare with.
  const { data: vids } = await supabase
    .from("set_logs")
    .select("*")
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
                    · set {v.set_number} · {measured(v as SetNumbers) ?? `${v.weight_kg ?? "BW"} × ${v.reps ?? "–"}`}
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
