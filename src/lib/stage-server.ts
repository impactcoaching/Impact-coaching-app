import type { requireProfile } from "@/lib/auth";
import { onHoliday, showDateFor, starterTasks, type Holiday, type RecoveryPlan } from "@/lib/stage";
import { getBrand } from "@/lib/brand-server";

type Supa = Awaited<ReturnType<typeof requireProfile>>["supabase"];

/** The client's current or next holiday (ending today or later). */
export async function nextHoliday(supabase: Supa, clientId: string, today: string) {
  const { data } = await supabase.from("holidays").select("*").eq("client_id", clientId).gte("ends_on", today).order("starts_on").limit(1).maybeSingle();
  const h = (data as Holiday | null) ?? null;
  return { holiday: h, away: onHoliday(h, today) };
}

/** A recovery plan the client can see (row level security hides it until Adam turns it on). */
export async function recoveryPlan(supabase: Supa, clientId: string) {
  const { data } = await supabase.from("recovery_plans").select("*").eq("client_id", clientId).maybeSingle();
  if (!data) return null;
  return { ...data, steps: Array.isArray(data.steps) ? data.steps : [], expected_low: data.expected_low == null ? null : Number(data.expected_low), expected_high: data.expected_high == null ? null : Number(data.expected_high) } as RecoveryPlan;
}

/** Whether the client competes, their class, and the show date Adam set (or the one they gave at sign-up). */
export async function stageBasics(supabase: Supa, clientId: string) {
  const [{ data: intake }, { data: settings }] = await Promise.all([
    supabase.from("client_intake").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.from("client_settings").select("*").eq("client_id", clientId).maybeSingle(),
  ]);
  return { intake, settings, competes: !!intake?.competes, showDate: showDateFor(settings, intake) };
}

/** Copy the starter checklist for the client's class, once. Runs on the client's first visit to My prep, or from Adam's button. */
export async function seedPrepTasks(supabase: Supa, clientId: string, division: string | null, sex: string | null) {
  const { count } = await supabase.from("prep_tasks").select("id", { count: "exact", head: true }).eq("client_id", clientId);
  if (count) return;
  const { COACH_NAME } = await getBrand();
  const rows = starterTasks(division, sex, COACH_NAME).map((t, i) => ({ client_id: clientId, title: t.title, detail: t.detail ?? null, weeks_out: t.weeks_out, position: i, source: "template" }));
  await supabase.from("prep_tasks").insert(rows);
}
