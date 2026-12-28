import type { SupabaseClient } from "@supabase/supabase-js";
import { readPlan, readPrices, sessionsLeft, type CoachingType, type PtPrices, type SessionEntry, type SessionPlan } from "@/lib/in-person";

export type InPerson = {
  ready: boolean; // 0095 has been run
  coaching: CoachingType;
  plan: SessionPlan | null;
  checkinWeeks: 1 | 2;
  entries: SessionEntry[];
  count: ReturnType<typeof sessionsLeft>;
  last: { name: string; at: string; sets: number } | null;
};

/** One client's in-person set-up: how they're coached, session times, sessions bought and used. */
export async function loadInPerson(supabase: SupabaseClient, clientId: string): Promise<InPerson> {
  const { data: s, error } = await supabase.from("client_settings").select("coaching, sessions, checkin_weeks").eq("client_id", clientId).maybeSingle();
  if (error) return { ready: false, coaching: "online", plan: null, checkinWeeks: 1, entries: [], count: null, last: null };
  const coaching = (s?.coaching as CoachingType | undefined) ?? "online";
  const base = { ready: true, coaching, plan: readPlan(s?.sessions), checkinWeeks: (s?.checkin_weeks === 2 ? 2 : 1) as 1 | 2 };
  if (coaching === "online") return { ...base, entries: [], count: null, last: null };
  const [{ data: packs }, { data: logs }] = await Promise.all([
    supabase.from("session_packs").select("id, kind, sessions, amount, currency, method, paid_at, note, created_at").eq("client_id", clientId).order("created_at"),
    // Workouts the coach logged with them (0071), newest first.
    supabase
      .from("workout_logs")
      .select("workout_name, started_at, set_logs(count)")
      .eq("client_id", clientId)
      .not("logged_by", "is", null)
      .not("finished_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(400),
  ]);
  const entries = (packs ?? []) as SessionEntry[];
  const rows = (logs ?? []) as unknown as { workout_name: string; started_at: string; set_logs: { count: number }[] }[];
  const count = sessionsLeft(entries, (from) => rows.filter((r) => r.started_at >= from).length);
  const l = rows[0];
  return { ...base, entries, count, last: l ? { name: l.workout_name, at: l.started_at, sets: l.set_logs?.[0]?.count ?? 0 } : null };
}

/** The coach's in-person prices (coach_settings.pt_prices), or null before they've set them or before 0095. */
export async function loadPtPrices(supabase: SupabaseClient): Promise<PtPrices | null> {
  const { data, error } = await supabase.from("coach_settings").select("pt_prices").maybeSingle();
  if (error) return null;
  return readPrices(data?.pt_prices);
}
