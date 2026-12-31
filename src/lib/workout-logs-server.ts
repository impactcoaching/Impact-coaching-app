import type { requireProfile } from "@/lib/auth";
import { clipsWithEarlier } from "@/lib/set-videos-server";
import { effortText, repsText, type IntensifierPart, type PlanExercise } from "@/lib/training";
import type { WarmDone } from "@/lib/warmups";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export type LoggedSet = {
  exercise_name: string;
  workout_exercise_id: string | null;
  set_kind: "warmup" | "work";
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  intensifier_done: boolean;
  video_path: string | null;
  intensifier_parts?: IntensifierPart[] | null;
  added?: boolean;
  /** Athletes (0099_athlete_setup.sql). */
  secs?: number | null;
  cm?: number | null;
  metres?: number | null;
};

export type LoggedWorkout = {
  id: string;
  workout_name: string;
  started_at: string;
  finished_at: string | null;
  client_note: string | null;
  coach_seen_at: string | null;
  /** Who logged it, when not the client (0071_coach_logged.sql). */
  logged_by?: string | null;
  set_logs: LoggedSet[];
};

/** Everything the coach's workout log cards need, besides the logs themselves. */
export type WorkoutLogExtras = {
  signed: Record<string, string>;
  comparable: Set<string>;
  kept: Set<string>;
  canKeep: boolean;
  warm: Map<string, WarmDone>;
  /** "3 × 8–12 @ 2 RIR" for each planned exercise, by workout_exercise_id */
  plan: Map<string, string>;
};

const BASE = "id, workout_name, started_at, finished_at, client_note, coach_seen_at";
const SETS = "exercise_name, workout_exercise_id, set_kind, set_number, weight_kg, reps, intensifier_done, video_path";
// Drops and mini-sets come with 0024_intensifier_logs.sql, "added" with 0050_client_extras.sql. Read without them until they're run.
// logged_by comes with 0071_coach_logged.sql, and secs, cm and metres with 0099_athlete_setup.sql.
const COLS = [`${BASE}, logged_by, set_logs(${SETS}, intensifier_parts, added, secs, cm, metres)`, `${BASE}, logged_by, set_logs(${SETS}, intensifier_parts, added)`, `${BASE}, set_logs(${SETS}, intensifier_parts, added)`, `${BASE}, set_logs(${SETS}, intensifier_parts)`, `${BASE}, set_logs(${SETS})`];

/**
 * A client's workout logs for the coach: the latest few, or one by id, or those started in a time window.
 * The window is in UTC; callers trim it to the client's own days.
 */
export async function loadWorkoutLogs(
  supabase: Supa,
  clientId: string,
  opts: { only?: string; limit?: number; from?: string; to?: string; byCoach?: boolean },
): Promise<LoggedWorkout[]> {
  for (const cols of COLS) {
    let q = supabase.from("workout_logs").select(cols).eq("client_id", clientId);
    // Only sessions the coach logged with them in person (none before 0071_coach_logged.sql).
    if (opts.byCoach) {
      if (!cols.includes("logged_by")) return [];
      q = q.not("logged_by", "is", null);
    }
    if (opts.only) q = q.eq("id", opts.only);
    else {
      if (opts.from) q = q.gte("started_at", opts.from);
      if (opts.to) q = q.lt("started_at", opts.to);
      q = q.order("started_at", { ascending: false }).limit(opts.limit ?? 50);
    }
    const { data, error } = await q;
    if (!error) return (data ?? []) as unknown as LoggedWorkout[];
  }
  return [];
}

/** Signed video links, Compare and Keep state, warm-up ticks and the planned sets for these logs. */
export async function workoutLogExtras(supabase: Supa, clientId: string, logs: LoggedWorkout[]): Promise<WorkoutLogExtras> {
  const paths = logs.flatMap((l) => l.set_logs.map((s) => s.video_path).filter((p): p is string => !!p));
  const planIds = [...new Set(logs.flatMap((l) => l.set_logs.map((s) => s.workout_exercise_id).filter((p): p is string => !!p)))];
  const out: WorkoutLogExtras = { signed: {}, comparable: new Set(), kept: new Set(), canKeep: false, warm: new Map(), plan: new Map() };
  if (!logs.length) return out;

  const [signed, comparable, keep, warm, plan] = await Promise.all([
    // Signed links for set videos (valid for an hour).
    paths.length ? supabase.storage.from("set-videos").createSignedUrls(paths, 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    clipsWithEarlier(supabase, clientId, paths),
    // Which clips Adam has kept past the 8-week tidy-up (needs 0035_set_video_cleanup.sql).
    paths.length ? supabase.from("set_logs").select("video_path, video_keep").in("video_path", paths) : Promise.resolve({ data: [], error: null }),
    // Warm-up, cool-down and mobility ticks (0054_warmups.sql).
    supabase.from("workout_logs").select("id, warm_done").in("id", logs.map((l) => l.id)),
    planIds.length
      ? supabase.from("workout_exercises").select("id, work_sets, reps_type, reps_min, reps_max, effort_type, effort_value").in("id", planIds)
      : Promise.resolve({ data: [] }),
  ]);
  signed.data?.forEach((d) => {
    if (d.path && d.signedUrl) out.signed[d.path] = d.signedUrl;
  });
  out.comparable = comparable;
  out.canKeep = paths.length > 0 && !keep.error;
  (keep.data ?? []).forEach((r) => r.video_keep && out.kept.add(r.video_path as string));
  (warm.data ?? []).forEach((r) => r.warm_done && out.warm.set(r.id as string, r.warm_done as WarmDone));
  ((plan.data ?? []) as (Pick<PlanExercise, "work_sets" | "reps_type" | "reps_min" | "reps_max" | "effort_type" | "effort_value"> & { id: string })[]).forEach((p) => {
    const eff = effortText(p);
    out.plan.set(p.id, `${p.work_sets} × ${repsText(p)}${eff ? ` @ ${eff}` : ""}`);
  });
  return out;
}
