import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanMuscles, type MuscleKey } from "@/lib/muscles";

export type Muscles = { main: MuscleKey[]; also: MuscleKey[] };

/** Muscles worked for some exercises, by id. Empty until 0061_exercise_guides.sql has been run. */
export async function loadMuscles(supabase: SupabaseClient, ids: string[]): Promise<Record<string, Muscles>> {
  const out: Record<string, Muscles> = {};
  const want = [...new Set(ids.filter(Boolean))];
  if (!want.length) return out;
  const { data, error } = await supabase.from("exercises").select("id, muscles_main, muscles_also").in("id", want);
  if (error || !data) return out;
  for (const e of data as { id: string; muscles_main: unknown; muscles_also: unknown }[]) out[e.id] = { main: cleanMuscles(e.muscles_main), also: cleanMuscles(e.muscles_also) };
  return out;
}

