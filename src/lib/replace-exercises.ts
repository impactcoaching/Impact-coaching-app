import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Swap the exercises in one or more sessions for new ones, without ever leaving a session empty.
 * The new rows go in first, in a single insert (so all of them save or none do), and only then do the old ones go.
 * If anything fails the sessions are left as they were and the error comes back.
 */
export async function replaceExercises(supabase: SupabaseClient, sessions: { workoutId: string; rows: Record<string, unknown>[] }[]): Promise<{ code?: string; message: string } | null> {
  if (!sessions.length) return null;
  const { data: old, error: readErr } = await supabase
    .from("workout_exercises")
    .select("id")
    .in("workout_id", sessions.map((s) => s.workoutId));
  if (readErr) return readErr;
  const oldIds = (old ?? []).map((r) => r.id as string);

  const rows = sessions.flatMap((s) => s.rows.map((r) => ({ ...r, workout_id: s.workoutId })));
  let newIds: string[] = [];
  if (rows.length) {
    const { data, error } = await supabase.from("workout_exercises").insert(rows).select("id");
    if (error) return error;
    newIds = (data ?? []).map((r) => r.id as string);
  }
  if (oldIds.length) {
    const { error } = await supabase.from("workout_exercises").delete().in("id", oldIds);
    if (error) {
      if (newIds.length) await supabase.from("workout_exercises").delete().in("id", newIds);
      return error;
    }
  }
  return null;
}
