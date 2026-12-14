// Roadmaps (0066): loading, and switching plans over when a phase starts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { moveOwnDays } from "@/lib/own-days-server";
import { todayIn } from "@/lib/nutrition";
import { sortMilestones, timeline, type Milestone, type Phase } from "@/lib/roadmap";

const PHASE_COLS = "id, client_id, kind, name, starts_on, programme_id, nutrition_plan_id, checkin_module, note, auto_switch, switched_at";
const PHASE_COLS_LEN = `${PHASE_COLS}, length_weeks`;
const MS_COLS = "id, client_id, title, due_on, target_kg, start_kg, done_at";

/** Latest weight we know: a weigh-in, else a check-in. */
export async function latestWeight(db: SupabaseClient, clientId: string): Promise<number | null> {
  const [{ data: w }, { data: c }] = await Promise.all([
    db.from("weight_logs").select("weight_kg, log_date").eq("client_id", clientId).order("log_date", { ascending: false }).limit(1).maybeSingle(),
    db.from("checkins").select("weight_kg, created_at").eq("client_id", clientId).not("weight_kg", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (w && c) return Number(w.log_date >= String(c.created_at).slice(0, 10) ? w.weight_kg : c.weight_kg);
  const v = w?.weight_kg ?? c?.weight_kg;
  return v == null ? null : Number(v);
}

/**
 * Everything for one client's roadmap. Before 0066 is run there are no tables: ready is false.
 * For a client signed in, RLS returns no rows unless their roadmap is on.
 */
export async function loadRoadmap(db: SupabaseClient, clientId: string, today: string) {
  const [s, withLen, m] = await Promise.all([
    db.from("client_settings").select("roadmap_on").eq("client_id", clientId).maybeSingle(),
    db.from("roadmap_phases").select(PHASE_COLS_LEN).eq("client_id", clientId).order("starts_on"),
    db.from("roadmap_milestones").select(MS_COLS).eq("client_id", clientId),
  ]);
  // Before 0091 there's no length_weeks: load without it, and the last phase stays open-ended.
  const lengths = !withLen.error;
  const p = lengths ? withLen : await db.from("roadmap_phases").select(PHASE_COLS).eq("client_id", clientId).order("starts_on");
  const ready = !p.error && !m.error && !s.error;
  const phases = (p.data ?? []) as Phase[];
  const milestones = sortMilestones(((m.data ?? []) as Milestone[]).map((x) => ({ ...x, target_kg: x.target_kg == null ? null : Number(x.target_kg), start_kg: x.start_kg == null ? null : Number(x.start_kg) })));
  const latestKg = milestones.some((x) => x.target_kg != null && !x.done_at) ? await latestWeight(db, clientId) : null;
  return {
    ready,
    lengths,
    on: Boolean((s.data as { roadmap_on?: boolean } | null)?.roadmap_on),
    phases,
    spans: timeline(phases, today),
    milestones,
    latestKg,
  };
}

/**
 * When a phase has started, put its programme, nutrition plan and check-in live, once. Runs when the client
 * opens Home, when Adam opens their Roadmap or Overview, and from the daily cron. Uses the service key because
 * clients can't change their own plans. Quietly does nothing without the key or before 0066.
 */
export async function applyRoadmap(clientId: string, tz: string | null, db: SupabaseClient | null = adminClient()) {
  if (!db) return false;
  const today = todayIn(tz);
  const { data: cur, error } = await db
    .from("roadmap_phases")
    .select(PHASE_COLS)
    .eq("client_id", clientId)
    .lte("starts_on", today)
    .order("starts_on", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !cur) return false;
  const p = cur as Phase;
  if (!p.auto_switch || p.switched_at || (!p.programme_id && !p.nutrition_plan_id && !p.checkin_module)) return false;
  // Claim it first, so two page loads at once can't both switch.
  const { data: claimed } = await db.from("roadmap_phases").update({ switched_at: new Date().toISOString() }).eq("id", p.id).is("switched_at", null).select("id");
  if (!claimed?.length) return false;

  if (p.programme_id) {
    const { data: prog } = await db.from("programmes").select("id").eq("id", p.programme_id).eq("client_id", clientId).maybeSingle();
    if (prog) {
      await db.from("programmes").update({ is_live: false }).eq("client_id", clientId).eq("is_live", true).neq("id", prog.id).or("client_made.is.null,client_made.eq.false");
      await db.from("programmes").update({ is_live: true }).eq("id", prog.id);
    }
  }
  if (p.nutrition_plan_id) {
    const { data: plan } = await db.from("nutrition_plans").select("id").eq("id", p.nutrition_plan_id).eq("client_id", clientId).maybeSingle();
    if (plan) {
      await db.from("nutrition_plans").update({ is_live: false }).eq("client_id", clientId).eq("is_live", true).neq("id", plan.id);
      await db.from("nutrition_plans").update({ is_live: true }).eq("id", plan.id);
      // Their own days come with them, as when Adam puts a plan live by hand.
      await moveOwnDays(db, clientId, plan.id as string);
    }
  }
  if (p.checkin_module) {
    await db.from("client_settings").upsert({ client_id: clientId, checkin_module: p.checkin_module }, { onConflict: "client_id" });
  }
  return true;
}
