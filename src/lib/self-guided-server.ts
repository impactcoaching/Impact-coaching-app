// Runs a self-guided client's fortnightly review: reads their last few weeks, applies Adam's rules (lib/self-guided.ts)
// and saves the new targets. It uses the server-only service key, because clients can't edit their own plan.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { addDays, todayIn } from "@/lib/nutrition";
import { RULES, review, strengthTrend, weeklyChange, type Goal, type ReviewResult, type Targets } from "@/lib/self-guided";
import { nextReviewOn } from "@/lib/self-guided";
import { fatFloor } from "@/lib/own-plans";
import { isCardio } from "@/lib/cardio";
export { nextReviewOn };

const DAY = 86_400_000;
const r25 = (n: number) => Math.round(n / 25) * 25;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export type SgReview = {
  id: string;
  created_at: string;
  outcome: string;
  lever: string | null;
  before: Partial<Targets>;
  after: Partial<Targets>;
  message: string;
  offer_break: boolean;
  inputs: Record<string, unknown>;
};

type DayType = { id: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; weekdays: number[] | null; week: number | null; client_made?: boolean };

/** Their average day across the week, as start_self_guided() works it out. */
function averageKcal(days: DayType[]) {
  // A client's own days (0040_own_plans.sql) follow Adam's, so they don't count towards the average.
  const use = days.filter((d) => d.kcal != null && !d.client_made && (d.week == null || d.week === 1));
  const w = (d: DayType) => Math.max(1, d.weekdays?.length ?? 0);
  const total = use.reduce((a, d) => a + w(d), 0);
  return total ? Math.round(use.reduce((a, d) => a + (d.kcal ?? 0) * w(d), 0) / total) : null;
}

/**
 * Scale every day type of the live plan (the client's own days too) to the new average, keeping protein, and scale the
 * carb and fat foods in its meals to match. Fat never goes below Adam's floor (0.5 g per kg): if a cut would take it
 * there, the carbs take the rest of the cut.
 */
async function applyKcal(db: SupabaseClient, clientId: string, days: DayType[], from: number, to: number, fatMin = 0) {
  if (!from || from === to) return;
  const ratio = to / from;
  for (const d of days) {
    if (d.kcal == null) continue;
    const newK = r25(d.kcal * ratio);
    const delta = newK - d.kcal;
    const nonP = d.kcal - 4 * (d.protein_g ?? 0);
    const s = nonP > 0 ? Math.max(0.3, (nonP + delta) / nonP) : 1;
    let fat = d.fat_g != null ? Math.round(d.fat_g * s) : null;
    let carbs = d.carbs_g != null ? Math.round(d.carbs_g * s) : null;
    const floor = d.fat_g != null ? Math.min(d.fat_g, fatMin) : 0;
    const fatHeld = fat != null && delta < 0 && fat < floor;
    if (fatHeld) {
      fat = floor;
      carbs = Math.max(0, Math.round((newK - 4 * (d.protein_g ?? 0) - 9 * fat) / 4));
    }
    await db
      .from("day_types")
      .update({ kcal: newK, carbs_g: carbs, fat_g: fat })
      .eq("id", d.id)
      .eq("client_id", clientId);
    // Meal plans: change the foods that are mostly carbs or fats, never the protein foods.
    const { data: meals } = await db.from("plan_meals").select("id, plan_meal_items(id, grams, foods(kcal, protein_g, carbs_g, fat_g))").eq("day_type_id", d.id);
    type Item = { id: string; grams: number; foods: { kcal: number; protein_g: number } | null };
    const items = (meals ?? []).flatMap((m) => (m.plan_meal_items as unknown as Item[]) ?? []);
    type ItemFood = { kcal: number; protein_g: number; carbs_g?: number; fat_g?: number };
    const share = (it: Item) => {
      const f = it.foods as ItemFood;
      return { p: (4 * Number(f.protein_g)) / Number(f.kcal), c: 4 * Number(f.carbs_g ?? 0), fa: 9 * Number(f.fat_g ?? 0) };
    };
    // With fat held at its floor, only the carb foods change.
    const other = items.filter((it) => it.foods && Number(it.foods.kcal) > 0 && share(it).p < 0.4 && (!fatHeld || share(it).c >= share(it).fa));
    const otherK = other.reduce((a, it) => a + (Number(it.grams) / 100) * Number(it.foods!.kcal), 0);
    if (otherK <= 0) continue;
    const f = Math.min(1.6, Math.max(0.4, (otherK + delta) / otherK));
    for (const it of other) {
      const grams = Math.max(5, Math.round((Number(it.grams) * f) / 5) * 5);
      if (grams !== Number(it.grams)) await db.from("plan_meal_items").update({ grams }).eq("id", it.id).eq("client_id", clientId);
    }
  }
}

async function loadState(db: SupabaseClient, clientId: string) {
  const [{ data: plan }, { data: cardio }, { data: nutrition }] = await Promise.all([
    db.from("sg_plans").select("*").eq("client_id", clientId).maybeSingle(),
    db.from("cardio_plans").select("weekly_minutes, daily_steps").eq("client_id", clientId).maybeSingle(),
    db.from("nutrition_plans").select("id, day_types(*)").eq("client_id", clientId).eq("is_live", true).limit(1).maybeSingle(),
  ]);
  const days = ((nutrition?.day_types as DayType[] | undefined) ?? []).slice();
  const current: Targets = { kcal: averageKcal(days) ?? plan?.start_kcal ?? 0, steps: cardio?.daily_steps ?? plan?.start_steps ?? 8000, cardio: cardio?.weekly_minutes ?? plan?.start_cardio ?? 0 };
  return { plan, days, current };
}

async function applyTargets(db: SupabaseClient, clientId: string, days: DayType[], before: Targets, after: Targets, fatMin = 0) {
  if (after.kcal !== before.kcal) await applyKcal(db, clientId, days, before.kcal, after.kcal, fatMin);
  if (after.steps !== before.steps || after.cardio !== before.cardio)
    await db.from("cardio_plans").upsert({ client_id: clientId, daily_steps: after.steps, weekly_minutes: after.cardio }, { onConflict: "client_id" });
}

/**
 * Called after a self-guided client sends a check-in. Runs the review when one is due (every 14 days),
 * saves it and returns it. Returns { due: false } with the next date otherwise.
 */
export async function runSelfGuidedReview(clientId: string, checkinId: string): Promise<{ review?: SgReview; nextOn?: string; error?: string }> {
  const db = adminClient();
  if (!db) {
    console.error("[self-guided] SUPABASE_SERVICE_ROLE_KEY is not set, so the review didn't run");
    return { error: "Your check-in is saved. Your targets will update shortly." };
  }
  const [{ data: profile }, { data: intake }, { data: lastAny }, { data: lastChange }] = await Promise.all([
    db.from("profiles").select("time_zone, status").eq("id", clientId).single(),
    db.from("client_intake").select("sex, cycle_tracking").eq("client_id", clientId).maybeSingle(),
    db.from("sg_reviews").select("created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("sg_reviews").select("created_at").eq("client_id", clientId).in("outcome", ["change", "break"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (profile?.status !== "self_guided") return {};
  const today = todayIn(profile.time_zone);
  const { plan, days, current } = await loadState(db, clientId);
  if (!plan) return { error: "Your check-in is saved." };

  const due = (from: string | null | undefined) => !from || Date.now() - +new Date(from) >= (RULES.reviewEveryDays - 1) * DAY;
  if (!due(lastAny?.created_at ?? plan.started_at)) return { nextOn: nextReviewOn(plan.started_at, lastAny?.created_at ?? null, today) };

  const start: Targets = { kcal: plan.start_kcal ?? current.kcal, steps: plan.start_steps, cardio: plan.start_cardio };

  // ----- a maintenance fortnight that has finished: back to the calories from before it -----
  if (plan.break_until && today >= plan.break_until) {
    const after: Targets = { ...current, kcal: plan.break_return_kcal ?? current.kcal };
    await applyTargets(db, clientId, days, current, after);
    await db.from("sg_plans").update({ break_until: null, break_return_kcal: null, block_started_at: new Date().toISOString(), cuts_in_row: 0 }).eq("client_id", clientId);
    return {
      review: await save(db, clientId, checkinId, {
        outcome: "change",
        rule: "break over",
        lever: "kcal",
        after,
        message: `Your maintenance fortnight is done, so calories go back to ${after.kcal.toLocaleString("en-GB")}. Expect the scale to bounce a little for a few days. That's food and water, not fat.`,
        flag: null,
        offerBreak: false,
        nextCut: plan.next_cut,
        cutsInRow: 0,
      }, current, {}),
    };
  }

  const from28 = addDays(today, -27);
  const from14 = addDays(today, -13);
  const [{ data: weights }, { data: food }, { data: steps }, { data: cardio }, { data: sets }, { data: trips }, { data: checks }] = await Promise.all([
    db.from("weight_logs").select("log_date, weight_kg").eq("client_id", clientId).gte("log_date", addDays(today, -20)).lte("log_date", today),
    db.from("food_logs").select("log_date, kcal").eq("client_id", clientId).gte("log_date", from14).lte("log_date", today),
    db.from("step_logs").select("log_date, steps").eq("client_id", clientId).gte("log_date", from14).lte("log_date", today),
    db.from("cardio_logs").select("minutes, class_type").eq("client_id", clientId).gte("log_date", from14).lte("log_date", today),
    db.from("set_logs").select("exercise_name, weight_kg, reps, created_at").eq("client_id", clientId).eq("set_kind", "work").gte("created_at", `${from28}T00:00:00Z`).not("weight_kg", "is", null).gt("reps", 0),
    db.from("holidays").select("starts_on, ends_on").eq("client_id", clientId).lte("starts_on", today).gte("ends_on", from14),
    db.from("checkins").select("id, created_at, answers, module_answers, measurements, cycle").eq("client_id", clientId).order("created_at", { ascending: false }).limit(8),
  ]);

  const w = (weights ?? []).map((x) => ({ date: x.log_date as string, kg: Number(x.weight_kg) }));
  const now = weeklyChange(w, today, addDays, 0);
  const prior = weeklyChange(w, today, addDays, 7);
  const weighIns = w.filter((x) => x.date >= from14).length;

  const byDay = new Map<string, number>();
  (food ?? []).forEach((f) => byDay.set(f.log_date as string, (byDay.get(f.log_date as string) ?? 0) + Number(f.kcal)));
  const dayTotals = [...byDay.values()].filter((k) => k > 0);
  const avgKcal = dayTotals.length ? dayTotals.reduce((a, b) => a + b, 0) / dayTotals.length : null;

  const stepVals = (steps ?? []).map((s) => Number(s.steps));
  const stepsAvg = stepVals.length >= 7 ? stepVals.reduce((a, b) => a + b, 0) / stepVals.length : stepVals.reduce((a, b) => a + b, 0) / 14;
  const cardioWeekAvg = (cardio ?? []).filter(isCardio).reduce((a, c) => a + Number(c.minutes), 0) / 2;

  const strength = strengthTrend(
    (sets ?? []).map((s) => ({ name: s.exercise_name as string, kg: Number(s.weight_kg), reps: Number(s.reps), date: String(s.created_at).slice(0, 10) })),
    from14,
  );

  const list = (checks ?? []) as { id: string; created_at: string; answers: Record<string, unknown>; module_answers: Record<string, unknown>; measurements: Record<string, unknown> | null; cycle: { phase?: string; day?: number | null } | null }[];
  const cur = list.find((c) => c.id === checkinId) ?? list[0];
  const waistOf = (c: (typeof list)[number]) => num(c.measurements?.waist) ?? num(c.module_answers?.waist_cm);
  const waistNow = cur ? waistOf(cur) : null;
  const prevWithWaist = list.find((c) => c !== cur && waistOf(c) != null && +new Date(cur?.created_at ?? Date.now()) - +new Date(c.created_at) >= 7 * DAY);
  const last2 = list.slice(0, 2);
  const avg = (k: string) => {
    const xs = last2.map((c) => num(c.answers?.[k])).filter((x): x is number => x != null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const cyc = cur?.cycle;
  const cycleWeek = !!intake?.cycle_tracking && !!cyc && ((cyc.phase === "Menstrual" && (cyc.day == null || cyc.day <= 3)) || (cyc.phase === "Luteal" && (cyc.day == null || cyc.day >= 23)));

  const input = {
    goal: plan.goal as Goal,
    sex: (intake?.sex === "male" ? "male" : "female") as "female" | "male",
    weeklyPct: now.pct,
    priorWeeklyPct: prior.pct,
    weekJumpKg: now.kg,
    weighIns,
    foodDays: dayTotals.length,
    avgKcal,
    waistCm: waistNow != null && prevWithWaist ? Math.round((waistNow - waistOf(prevWithWaist)!) * 10) / 10 : null,
    strength,
    energy: avg("energy"),
    hunger: avg("hunger"),
    energyLast2: last2.map((c) => num(c.answers?.energy)),
    stepsAvg,
    cardioWeekAvg,
    holiday: (trips ?? []).length > 0,
    unwell: num(cur?.answers?.unwell) === 1,
    cycleWeek,
    lastChangeDays: lastChange ? Math.floor((Date.now() - +new Date(lastChange.created_at)) / DAY) : null,
    current,
    start,
    bmr: plan.bmr,
    maintenanceKcal: plan.maintenance_kcal,
    nextCut: plan.next_cut,
    cutsInRow: plan.cuts_in_row,
    weeksInBlock: Math.floor((Date.now() - +new Date(plan.block_started_at)) / (7 * DAY)),
    onBreak: !!plan.break_until && today < plan.break_until,
  };
  let result = review(input);

  // Warning signs: maintenance for 2 weeks, then back to where they were.
  if (result.outcome === "break") {
    const maint = Math.max(current.kcal, plan.maintenance_kcal ?? current.kcal);
    result = { ...result, lever: maint !== current.kcal ? "kcal" : null, after: { ...current, kcal: maint } };
    await db.from("sg_plans").update({ break_until: addDays(today, RULES.breakDays), break_return_kcal: current.kcal }).eq("client_id", clientId);
  } else {
    await db.from("sg_plans").update({ next_cut: result.nextCut, cuts_in_row: result.outcome === "change" ? result.cutsInRow : plan.cuts_in_row }).eq("client_id", clientId);
  }
  // Adam's floor for fat: 0.5 g per kg of their latest weigh-in.
  const latestKg = [...w].sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.kg ?? null;
  await applyTargets(db, clientId, days, current, result.after, latestKg ? fatFloor(latestKg) : 0);
  if (result.after.kcal !== current.kcal && days.some((d) => d.client_made)) {
    result = { ...result, message: `${result.message} Your own days have been updated to match: carb and fat foods have moved a little, protein foods are the same.` };
  }
  const { current: _c, start: _s, ...rest } = input;
  void _c;
  void _s;
  return { review: await save(db, clientId, checkinId, result, current, rest) };
}

async function save(db: SupabaseClient, clientId: string, checkinId: string, r: ReviewResult, before: Targets, inputs: Record<string, unknown>): Promise<SgReview> {
  const { data, error } = await db
    .from("sg_reviews")
    .insert({ client_id: clientId, checkin_id: checkinId, outcome: r.outcome, rule: r.rule, lever: r.lever, before, after: r.after, inputs, message: r.message, flag: r.flag, offer_break: r.offerBreak })
    .select("id, created_at, outcome, lever, before, after, message, offer_break, inputs")
    .single();
  if (error || !data) throw new Error(`sg_reviews insert: ${error?.message}`);
  return data as SgReview;
}

/** The client said yes to a maintenance fortnight their latest review offered. */
export async function startBreak(clientId: string): Promise<{ error?: string; kcal?: number }> {
  const db = adminClient();
  if (!db) return { error: "Couldn't start that right now. Please try again later." };
  const { data: last } = await db.from("sg_reviews").select("id, created_at, offer_break").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!last?.offer_break || Date.now() - +new Date(last.created_at) > 7 * DAY) return { error: "That offer has ended. It'll come round again if it's needed." };
  const { plan, days, current } = await loadState(db, clientId);
  if (!plan || plan.break_until) return { error: "You're already on a maintenance fortnight." };
  const { data: prof } = await db.from("profiles").select("time_zone").eq("id", clientId).single();
  const today = todayIn(prof?.time_zone ?? null);
  const maint = Math.max(current.kcal, plan.maintenance_kcal ?? current.kcal);
  await applyTargets(db, clientId, days, current, { ...current, kcal: maint });
  await db.from("sg_plans").update({ break_until: addDays(today, RULES.breakDays), break_return_kcal: current.kcal }).eq("client_id", clientId);
  await db.from("sg_reviews").update({ offer_break: false }).eq("id", last.id);
  await db.from("sg_reviews").insert({
    client_id: clientId,
    outcome: "break",
    rule: "break taken",
    lever: "kcal",
    before: current,
    after: { ...current, kcal: maint },
    message: `Maintenance fortnight started: ${maint.toLocaleString("en-GB")} calories a day until ${new Date(`${addDays(today, RULES.breakDays)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}.`,
  });
  return { kcal: maint };
}

/** Their current average day, in kcal, from the live plan. */
export async function currentKcal(clientId: string) {
  const db = adminClient();
  if (!db) return null;
  return (await loadState(db, clientId)).current.kcal || null;
}

/**
 * After a new plan replaces the old one (a diet change), scale it to the calories their reviews had got them to,
 * so changing what they eat never resets their progress. Fat stays at or above Adam's floor.
 */
export async function keepCalories(clientId: string, kcal: number | null) {
  const db = adminClient();
  if (!db || !kcal) return;
  const { days, current } = await loadState(db, clientId);
  const { data: w } = await db.from("weight_logs").select("weight_kg").eq("client_id", clientId).order("log_date", { ascending: false }).limit(1).maybeSingle();
  await applyKcal(db, clientId, days, current.kcal, kcal, w?.weight_kg ? fatFloor(Number(w.weight_kg)) : 0);
}
