// "Upgrade to coaching" for self-guided clients (Adam, 2 Dec 2026 NZ). A quiet card on Home, only now and then:
// after about 10 weeks, or when two fortnightly reviews in a row show they've stalled. "Not now" hides it for 8 weeks,
// and it never shows while they've already asked. Needs 0052_coaching_requests.sql; before that it never shows.
import type { SupabaseClient } from "@supabase/supabase-js";

export const UPGRADE = { afterDays: 70, snoozeDays: 56, staleReviewDays: 21 } as const;

// Review rules (lib/self-guided.ts) that mean progress has stalled: flat weight and waist, rules at their limits.
const STALL = /^(fat loss [678]|muscle 5|at a floor)/;

export type UpgradeNudge = "stall" | "time" | null;

export async function upgradeNudge(supabase: SupabaseClient, clientId: string, today: string): Promise<UpgradeNudge> {
  const [plan, open, reviews] = await Promise.all([
    supabase.from("sg_plans").select("started_at, upgrade_snoozed_until").eq("client_id", clientId).maybeSingle(),
    supabase.from("coaching_requests").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("status", "open"),
    supabase.from("sg_reviews").select("created_at, rule").eq("client_id", clientId).order("created_at", { ascending: false }).limit(2),
  ]);
  // Before the SQL: the column or table is missing, so stay quiet.
  if (plan.error || open.error || !plan.data?.started_at) return null;
  if ((open.count ?? 0) > 0) return null;
  const snoozed = plan.data.upgrade_snoozed_until as string | null;
  if (snoozed && snoozed > today) return null;

  const r = (reviews.data ?? []) as { created_at: string; rule: string | null }[];
  const fresh = r[0] && Date.parse(`${today}T12:00:00Z`) - Date.parse(r[0].created_at) <= UPGRADE.staleReviewDays * 86_400_000;
  if (r.length === 2 && fresh && r.every((x) => STALL.test(x.rule ?? ""))) return "stall";

  const days = Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(plan.data.started_at as string)) / 86_400_000);
  return days >= UPGRADE.afterDays ? "time" : null;
}
