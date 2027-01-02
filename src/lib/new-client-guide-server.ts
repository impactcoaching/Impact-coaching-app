import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { helpPlanFor } from "@/lib/help";
import { NEW_ACCOUNT_DAYS, isNewClient, type JobKey } from "@/lib/new-client-guide";

/**
 * Who has the guide: coached clients of the original business. It's written around how that coach works
 * (clients choose their own weights, food weighed raw), which may not be how another coach does it.
 */
export async function hasGuide(profile: Pick<Profile, "status">) {
  const { IS_IMPACT } = await getBrand();
  return IS_IMPACT && helpPlanFor(profile.status) === "coached";
}

/** What a new client has done so far, for the Home card and the first-week page. Null when they're not new. */
export async function loadFirstWeek(supabase: SupabaseClient, profile: Profile): Promise<Partial<Record<JobKey, boolean>> | null> {
  if (profile.role !== "client" || profile.status !== "active" || !(await hasGuide(profile))) return null;
  const since = Date.now() - NEW_ACCOUNT_DAYS * 86_400_000;
  if (!profile.created_at || new Date(profile.created_at).getTime() < since) return null;
  const id = profile.id;
  const [w, t, f, m] = await Promise.all([
    supabase.from("weight_logs").select("log_date").eq("client_id", id).order("log_date").limit(1).maybeSingle(),
    supabase.from("workout_logs").select("started_at").eq("client_id", id).not("finished_at", "is", null).order("started_at").limit(1).maybeSingle(),
    supabase.from("food_logs").select("log_date").eq("client_id", id).order("log_date").limit(1).maybeSingle(),
    supabase.from("messages").select("id").eq("client_id", id).eq("sender_id", id).limit(1).maybeSingle(),
  ]);
  if (!isNewClient(profile.created_at, [w.data?.log_date, t.data?.started_at, f.data?.log_date])) return null;
  return { weigh: !!w.data, workout: !!t.data, food: !!f.data, message: !!m.data };
}
