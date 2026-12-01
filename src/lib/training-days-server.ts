import type { SupabaseClient } from "@supabase/supabase-js";
import { daysFromLogs, musclesOf, type DaySession } from "@/lib/training-days";

/** The live programme's sessions with their days and the muscles they train, for the training-days picker. */
export async function loadDaySessions(supabase: SupabaseClient, programmeId: string): Promise<DaySession[]> {
  const { data } = await supabase
    .from("workouts")
    .select("id, name, weekdays, draft, position, workout_exercises(work_sets, exercises(muscle))")
    .eq("programme_id", programmeId)
    .order("position");
  type Row = { id: string; name: string; weekdays: number[] | null; draft?: boolean | null; workout_exercises: { work_sets: number | null; exercises: { muscle: string | null } | null }[] };
  return ((data ?? []) as unknown as Row[])
    .filter((w) => !w.draft)
    .map((w) => ({ id: w.id, name: w.name, weekdays: Array.isArray(w.weekdays) ? w.weekdays : [], muscles: musclesOf(w.workout_exercises ?? []) }));
}

/** Weekdays they've trained at least twice in the last four weeks (finished workouts, their local date). */
export async function usualDays(supabase: SupabaseClient, clientId: string, tz: string | null) {
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  const { data } = await supabase.from("workout_logs").select("started_at").eq("client_id", clientId).not("finished_at", "is", null).gte("started_at", since).limit(60);
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
  const dates = (data ?? []).map((r) => {
    try {
      return fmt.format(new Date(r.started_at as string));
    } catch {
      return (r.started_at as string).slice(0, 10);
    }
  });
  return daysFromLogs(dates);
}
