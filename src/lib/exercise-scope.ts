// Which exercises someone should be offered: Adam's library, plus one client's own (0063_own_exercises.sql).
// Adam can read every client's own exercises, so his pickers ask for just the library plus that client's.
// Before 0063 is run there's no owner_id, so it falls back to the whole table (all library then).
import type { SupabaseClient } from "@supabase/supabase-js";

export async function exercisesFor<T>(supabase: SupabaseClient, cols: string, who: string | null, opts: { byMuscle?: boolean } = {}): Promise<T[]> {
  const order = <Q extends { order: (c: string) => Q }>(q: Q) => (opts.byMuscle ? q.order("muscle").order("name") : q.order("name"));
  const scoped = await order(supabase.from("exercises").select(cols).or(who ? `owner_id.is.null,owner_id.eq.${who}` : "owner_id.is.null"));
  if (!scoped.error) return (scoped.data ?? []) as T[];
  const { data } = await order(supabase.from("exercises").select(cols));
  return (data ?? []) as T[];
}
