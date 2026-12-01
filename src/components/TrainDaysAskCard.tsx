import type { SupabaseClient } from "@supabase/supabase-js";
import { TrainDaysAsk } from "@/components/TrainDays";
import { canSwapUpperLower } from "@/lib/training-days";
import { loadDaySessions, usualDays } from "@/lib/training-days-server";

/** Home, once: asks a client with a programme but no training days yet which days they usually train (0056). */
export async function TrainDaysAskCard({ supabase, clientId, tz, status, readOnly }: { supabase: SupabaseClient; clientId: string; tz: string | null; status: string | null; readOnly?: boolean }) {
  if (readOnly) return null;
  const { data: intake, error } = await supabase.from("client_intake").select("train_days").eq("client_id", clientId).maybeSingle();
  // Before 0056 there's no column (error); no intake means they've not signed up properly yet.
  if (error || !intake || (Array.isArray(intake.train_days) && intake.train_days.length)) return null;
  const { data: prog } = await supabase
    .from("programmes")
    .select("id, template_name")
    .eq("client_id", clientId)
    .eq("is_live", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!prog) return null;
  const sessions = await loadDaySessions(supabase, prog.id as string);
  if (sessions.length < 2) return null;
  const logged = await usualDays(supabase, clientId, tz);
  const planned = [...new Set(sessions.flatMap((s) => s.weekdays))].sort((a, b) => a - b);
  return (
    <TrainDaysAsk
      suggested={logged.length ? logged : planned}
      sessions={sessions}
      canSwap={(status === "trial" || status === "self_guided") && canSwapUpperLower(prog.template_name as string | null, sessions)}
    />
  );
}
