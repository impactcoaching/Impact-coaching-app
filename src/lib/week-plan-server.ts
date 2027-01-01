import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadFeatures } from "./features-server";
import { loadMealOptions } from "./meal-options-server";
import { clientNote } from "./notes";
import { dayTypesForWeek, isoWeekday, menuWeekFor, pickDayType, type DayType, type Food, type Style } from "./nutrition";
import { ownDaysOn } from "./own-days";
import { peakDate, peakLabel } from "./peak";
import { currentPeakWeek } from "./peak-server";
import { weekDates, type PlanDay } from "./week-plan";

type DayRow = Omit<DayType, "meals"> & {
  id: string;
  client_made?: boolean;
  plan_meals: { id: string; name: string; notes: string | null; position: number; plan_meal_items: { food_id: string; grams: number; position: number; food: Food | null }[] }[];
};

export type WeekPlan = { style: Style; notes: string | null; days: PlanDay[]; types: DayType[]; foods: Food[] };

/**
 * The live plan laid out over 7 days from `from`, picking each day's type the same way the Food page does:
 * the one they chose for that date, else the one set for that weekday in that week's menu. Plenty of clients don't have set
 * training days, so when nothing says which kind of day it is, the day is left for them to pick. Null with no live plan.
 */
export async function loadWeekPlan(supabase: SupabaseClient, who: { id: string; status: string }, from: string): Promise<WeekPlan | null> {
  const dates = weekDates(from);
  const [{ data: plan }, { data: chosen }, peak, features] = await Promise.all([
    supabase.from("nutrition_plans").select("id, style, notes, created_at").eq("client_id", who.id).eq("is_live", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("nutrition_days").select("log_date, day_type_id").eq("client_id", who.id).gte("log_date", dates[0]).lte("log_date", dates[dates.length - 1]),
    currentPeakWeek(supabase, who.id, from),
    loadFeatures(supabase, who.id),
  ]);
  if (!plan) return null;
  const { data } = await supabase
    .from("day_types")
    .select("*, plan_meals(id, name, notes, position, plan_meal_items(food_id, grams, position, food:foods(*)))")
    .eq("plan_id", plan.id)
    .order("position");
  const all = (data ?? []) as unknown as DayRow[];
  const rows = all.some((d) => d.client_made) && !(await ownDaysOn(supabase, who)) ? all.filter((d) => !d.client_made) : all;
  if (!rows.length) return null;

  const start = (plan.created_at as string | null)?.slice(0, 10) ?? null;
  const picked = new Map((chosen ?? []).map((r) => [r.log_date as string, r.day_type_id as string | null]));
  const plannedDays = dates.map((date) => {
    const row = pickDayType(rows, date, picked.get(date), start);
    const pool = dayTypesForWeek(rows, menuWeekFor(rows, start, date));
    const set = pool.filter((d) => !d.client_made);
    const known = !row || row.id === picked.get(date) || row.weekdays.includes(isoWeekday(date)) || set.length < 2;
    const choices = known && row && !pool.includes(row) ? [...pool, row] : known ? pool : set;
    return { date, typeId: known ? row?.id ?? null : null, choices };
  });
  // Set meals only show on the meal plan style, the same as the Food page.
  const style = plan.style as Style;
  const ids = new Set(plannedDays.flatMap((d) => d.choices.map((c) => c.id)));
  const used = rows.filter((d) => ids.has(d.id));
  const options = style === "plan" ? await loadMealOptions(supabase, used.flatMap((d) => d.plan_meals.map((m) => m.id))) : new Map();

  const foods = new Map<string, Food>();
  const types: DayType[] = used.map(({ plan_meals, ...d }) => ({
    ...d,
    meals:
      style !== "plan"
        ? []
        : [...plan_meals]
            .sort((a, b) => a.position - b.position)
            .map((m) => ({
              id: m.id,
              name: m.name,
              notes: m.notes,
              items: [...m.plan_meal_items]
                .sort((a, b) => a.position - b.position)
                .map((it) => {
                  if (it.food) foods.set(it.food.id, it.food);
                  return { food_id: it.food_id, grams: Number(it.grams) };
                }),
              options: options.get(m.id) ?? [],
            })),
  }));
  const missing = [...new Set(types.flatMap((d) => d.meals.flatMap((m) => (m.options ?? []).flatMap((o) => o.items.map((it) => it.food_id)))))].filter((id) => !foods.has(id));
  if (missing.length) {
    const { data: extra } = await supabase.from("foods").select("*").in("id", missing);
    ((extra ?? []) as Food[]).forEach((f) => foods.set(f.id, f));
  }

  const peakOn = (date: string) => {
    const d = features.peak ? peak?.days.find((x) => peakDate(peak.week.show_date, x.day_offset) === date) : null;
    return d ? peakLabel(d.day_offset) : null;
  };
  return {
    style,
    notes: clientNote(plan.notes),
    days: plannedDays.map((d) => ({ ...d, choices: d.choices.map((c) => ({ id: c.id, name: c.name })), peak: peakOn(d.date) })),
    types,
    foods: [...foods.values()],
  };
}
