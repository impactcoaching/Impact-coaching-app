import { addDays } from "@/lib/nutrition";
import { cleanScores, gatherDaily, type DailyRow, type DailyWeek } from "@/lib/daily-checkin";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

/**
 * The daily check-ins that belong to one weekly check-in: those saved after the check-in before it
 * (or in the last 7 days, for a first check-in), up to this one. At most 14 days back.
 * Before SQL 0094 is run there's no table, so this quietly returns nothing.
 */
export async function loadDailyWeek(supabase: Supa, clientId: string, opts: { after: string | null; upTo?: string | null; upToDate: string }): Promise<DailyWeek> {
  let q = supabase
    .from("daily_checkins")
    .select("log_date, scores, note, updated_at")
    .eq("client_id", clientId)
    .gte("log_date", addDays(opts.upToDate, opts.after ? -13 : -6))
    .lte("log_date", opts.upToDate);
  if (opts.after) q = q.gt("updated_at", opts.after);
  if (opts.upTo) q = q.lte("updated_at", opts.upTo);
  const { data, error } = await q.order("log_date").limit(20);
  if (error) return gatherDaily([]);
  return gatherDaily((data ?? []).map((r) => ({ log_date: r.log_date as string, scores: cleanScores(r.scores), note: (r.note as string | null) ?? null, updated_at: r.updated_at as string }) satisfies DailyRow));
}

/** Today's daily check-in, if they've done one. */
export async function loadDailyToday(supabase: Supa, clientId: string, today: string): Promise<DailyRow | null> {
  const { data, error } = await supabase.from("daily_checkins").select("log_date, scores, note").eq("client_id", clientId).eq("log_date", today).maybeSingle();
  if (error || !data) return null;
  return { log_date: data.log_date as string, scores: cleanScores(data.scores), note: (data.note as string | null) ?? null };
}
