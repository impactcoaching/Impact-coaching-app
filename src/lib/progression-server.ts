import type { SupabaseClient } from "@supabase/supabase-js";
import { e1rm, progress, readProgression, rirOf, type ProgSession, type ProgTarget, type Progression } from "@/lib/progression";

/** Work sets logged for these exercises, grouped into sessions, plus each one's best recent set. */
export type ProgHistory = {
  sessions: Record<string, ProgSession[]>;
  /** Best set in the last 12 weeks by estimated max, for "Use" on the coach's max box. */
  best: Record<string, { w: number; r: number }>;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export async function loadProgHistory(supabase: Supa, clientId: string, names: string[], since?: string | null): Promise<ProgHistory> {
  const out: ProgHistory = { sessions: {}, best: {} };
  const list = [...new Set(names.filter(Boolean))];
  if (!list.length) return out;
  const twelveWeeks = new Date(Date.now() - 84 * 864e5).toISOString();
  const from = since && since < twelveWeeks ? since : twelveWeeks;
  const { data } = await supabase
    .from("set_logs")
    .select("exercise_name, set_number, weight_kg, reps, log_id, created_at")
    .eq("client_id", clientId)
    .eq("set_kind", "work")
    .in("exercise_name", list)
    .gte("created_at", from)
    .order("created_at", { ascending: true })
    .limit(2000);
  type Row = { exercise_name: string; set_number: number; weight_kg: number | null; reps: number | null; log_id: string; created_at: string };
  const byLog = new Map<string, { name: string; at: string; sets: { n: number; w: number | null; r: number | null }[] }>();
  ((data ?? []) as Row[]).forEach((s) => {
    const k = `${s.log_id}|${s.exercise_name}`;
    const cur = byLog.get(k) ?? { name: s.exercise_name, at: s.created_at, sets: [] };
    const w = s.weight_kg === null ? null : Number(s.weight_kg);
    cur.sets.push({ n: s.set_number, w, r: s.reps });
    byLog.set(k, cur);
    if (w && s.reps && s.created_at >= twelveWeeks) {
      const b = out.best[s.exercise_name];
      if (!b || e1rm(w, s.reps) > e1rm(b.w, b.r)) out.best[s.exercise_name] = { w, r: s.reps };
    }
  });
  byLog.forEach((v) => (out.sessions[v.name] ??= []).push({ at: v.at, sets: v.sets.sort((a, b) => a.n - b.n).map(({ w, r }) => ({ w, r })) }));
  return out;
}

type PlanRow = {
  progression?: unknown;
  work_sets: number;
  reps_type: string;
  reps_min: number | null;
  reps_max: number | null;
  effort_type: string;
  effort_value: string | null;
};

/** The target for one planned exercise, or null when it has no progression. */
export function targetFor(row: PlanRow, sessions: ProgSession[] | undefined): { prog: Progression; target: ProgTarget } | null {
  const prog = readProgression(row.progression);
  if (!prog) return null;
  const target = progress(prog, { work_sets: row.work_sets, reps_type: row.reps_type, reps_min: row.reps_min, reps_max: row.reps_max, rir: rirOf(row.effort_type, row.effort_value) }, sessions ?? []);
  return { prog, target };
}

/** Earliest `since` across these rows, so one query covers them all. */
export const earliestSince = (rows: { progression?: unknown }[]) =>
  rows
    .map((r) => readProgression(r.progression)?.since)
    .filter((s): s is string => !!s)
    .sort()[0] ?? null;
