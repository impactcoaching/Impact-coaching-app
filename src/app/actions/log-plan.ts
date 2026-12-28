"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { loggedMeals, macroTarget, matchDay, sameMeal, type LoggedRow } from "@/lib/logged-plan";
import { insertMealOptions, loadMealOptions } from "@/lib/meal-options-server";
import { totalsOf } from "@/lib/meal-options";
import { sum, type Food, type MealOption, type PlanItem } from "@/lib/nutrition";

const uuid = z.string().uuid();
const input = z.object({
  clientId: uuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meals: z.array(z.string().min(1).max(200)).min(1).max(10),
  /** The plan the day types come from, and the day type the meals are for. Empty when there's no plan yet. */
  planId: uuid.nullable(),
  dayId: uuid.nullable(),
  /** "draft" puts the meals into the draft that's already there; "new" starts a fresh one. */
  into: z.enum(["draft", "new"]),
  amounts: z.enum(["match", "log"]),
});

type MealRow = { id: string; name: string; notes: string | null; position: number; recipe_id?: string | null; recipe_servings?: number | null; plan_meal_items: { food_id: string; grams: number; position: number }[] };
type DayRow = Record<string, unknown> & { id: string; name: string; protein_g: number | null; carbs_g: number | null; fat_g: number | null; plan_meals: MealRow[] };
type NewMeal = { name: string; notes: string | null; items: PlanItem[]; recipe_id?: string | null; recipe_servings?: number | null; options?: MealOption[] };

const COPY = ["name", "weekdays", "kcal", "protein_g", "carbs_g", "fat_g", "fibre_g", "sodium_mg", "water_ml", "palms", "fists", "cupped", "thumbs", "notes"] as const;
const itemsOf = (m: MealRow): PlanItem[] => [...m.plan_meal_items].sort((a, b) => a.position - b.position).map((it) => ({ food_id: it.food_id, grams: Number(it.grams) }));

/**
 * Use a logged day as meal plan meals. Always lands in a draft, so the client sees no change until it's made live,
 * and their diary is only read. Targets, sodium and water come across from the coach's own plan untouched.
 */
export async function planFromLog(raw: z.input<typeof input>): Promise<{ error: string }> {
  const { supabase, profile: me } = await requireCoach();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "Pick at least one meal and try again." };
  const { clientId, date, meals: picked, planId, dayId, into, amounts } = parsed.data;

  const [{ data: c }, { data: rows }, { data: plan }, { data: dayRows }] = await Promise.all([
    supabase.from("profiles").select("id").eq("id", clientId).or(`role.eq.client,id.eq.${me.id}`).maybeSingle(),
    supabase.from("food_logs").select("log_date, meal, food_id, name, grams, kcal, protein_g, carbs_g, fat_g, eating_out").eq("client_id", clientId).eq("log_date", date).order("created_at"),
    planId ? supabase.from("nutrition_plans").select("id, style, notes, is_live").eq("id", planId).eq("client_id", clientId).maybeSingle() : Promise.resolve({ data: null }),
    planId
      ? supabase.from("day_types").select("*, plan_meals(*, plan_meal_items(food_id, grams, position))").eq("plan_id", planId).eq("client_id", clientId).eq("client_made", false).order("position")
      : Promise.resolve({ data: null }),
  ]);
  if (!c) return { error: "That client couldn't be found." };
  if (planId && !plan) return { error: "That plan has changed. Refresh the page and try again." };
  const days = (dayRows ?? []) as unknown as DayRow[];
  const at = days.findIndex((d) => d.id === dayId);
  if (days.length && at < 0) return { error: "Pick which day it's for." };
  if (into === "draft" && (!plan || plan.is_live || at < 0)) return { error: "That draft is no longer there. Refresh the page and try again." };

  // Numbers come from the food library, not the page.
  const existing = days.flatMap((d) => d.plan_meals.flatMap(itemsOf));
  const ids = [...new Set([...(rows ?? []).map((r) => r.food_id as string | null), ...existing.map((i) => i.food_id)].filter((x): x is string => !!x))];
  const foods: Food[] = [];
  // Chunked so a big plan doesn't make a too-long URL.
  for (let i = 0; i < ids.length; i += 150) foods.push(...(((await supabase.from("foods").select("*").in("id", ids.slice(i, i + 150))).data ?? []) as Food[]));
  const byId = new Map(foods.map((f) => [f.id, f]));
  const log = (rows ?? []) as (LoggedRow & { protein_g: number; carbs_g: number; fat_g: number })[];
  const chosen = loggedMeals(log, (id) => byId.has(id)).filter((m) => picked.includes(m.meal));
  if (!chosen.length) return { error: "Those meals aren't in the diary any more. Refresh the page and try again." };

  const day = at >= 0 ? days[at] : null;
  const old = day ? [...day.plan_meals].sort((a, b) => a.position - b.position) : [];
  // Into a draft: a meal with the same name is replaced, the rest of that day stays. A new draft gets just these meals.
  const kept = into === "draft" ? old.filter((m) => !chosen.some((x) => sameMeal(x.meal, m.name))) : [];
  if (kept.length + chosen.length > 10) return { error: "That would make more than 10 meals in the day. Untick some, or start a new draft." };

  let amountsFor = chosen.map((m) => m.items.slice(0, 30));
  const target = day ? macroTarget(day) : null;
  if (amounts === "match" && target) {
    // Leave room for the rest of the day: meals staying in the draft, meals left unticked, and food that
    // can't come over (eaten out). Otherwise the foods that did come over would be scaled up to fill the gap.
    const room = log.filter((r) => (picked.includes(r.meal) ? r.eating_out || !r.food_id || !byId.has(r.food_id) : !kept.some((m) => sameMeal(m.name, r.meal))));
    amountsFor = matchDay(amountsFor, target, byId, sum([totalsOf(kept.flatMap(itemsOf), byId), ...room]));
  }
  const fresh: NewMeal[] = chosen.map((m, i) => ({ name: m.meal.trim().slice(0, 40), notes: null, items: amountsFor[i] }));

  const addMeals = async (dayTypeId: string, meals: NewMeal[], from: number) => {
    for (const [i, m] of meals.entries()) {
      const { data: meal, error } = await supabase
        .from("plan_meals")
        .insert({ day_type_id: dayTypeId, client_id: clientId, name: m.name, notes: m.notes, position: from + i, ...(m.recipe_id ? { recipe_id: m.recipe_id, recipe_servings: m.recipe_servings ?? 1 } : {}) })
        .select("id")
        .single();
      if (error || !meal) return false;
      if (m.items.length) {
        const { error: itemErr } = await supabase.from("plan_meal_items").insert(m.items.map((it, ii) => ({ meal_id: meal.id, client_id: clientId, food_id: it.food_id, grams: it.grams, position: ii })));
        if (itemErr) return false;
      }
      if (m.options?.length && (await insertMealOptions(supabase, meal.id as string, clientId, m.options)).error) return false;
    }
    return true;
  };
  const oops = { error: "Couldn't make the draft. Please try again." };

  if (into === "draft" && plan && day) {
    // The new meals go in first, so a failure part way never loses what was there.
    const { data: before } = await supabase.from("plan_meals").select("id").eq("day_type_id", day.id);
    const had = (before ?? []).map((m) => m.id as string);
    if (!(await addMeals(day.id, fresh, 0))) {
      let undo = supabase.from("plan_meals").delete().eq("day_type_id", day.id);
      if (had.length) undo = undo.not("id", "in", `(${had.join(",")})`);
      await undo;
      return oops;
    }
    const gone = old.filter((m) => !kept.includes(m)).map((m) => m.id);
    if (gone.length) await supabase.from("plan_meals").delete().in("id", gone);
    // Keep the day in order: a replaced meal takes its old place, new ones follow.
    const { data: now } = await supabase.from("plan_meals").select("id, name, position").eq("day_type_id", day.id);
    const place = (name: string) => {
      const i = old.findIndex((m) => sameMeal(m.name, name));
      return i < 0 ? 100 + fresh.findIndex((m) => sameMeal(m.name, name)) : i;
    };
    const order = [...(now ?? [])].sort((a, b) => place(a.name as string) - place(b.name as string));
    await Promise.all(order.map((m, i) => supabase.from("plan_meals").update({ position: i }).eq("id", m.id)));
    const { error } = await supabase.from("nutrition_plans").update({ style: "plan", updated_at: new Date().toISOString() }).eq("id", plan.id);
    if (error) return oops;
  } else {
    const notes = plan?.notes && !(plan.notes as string).startsWith("AI draft.") ? plan.notes : null;
    const { data: made, error } = await supabase.from("nutrition_plans").insert({ client_id: clientId, style: "plan", notes }).select("id").single();
    if (error || !made) return oops;
    const fail = async () => {
      await supabase.from("nutrition_plans").delete().eq("id", made.id);
      return oops;
    };
    const options = await loadMealOptions(supabase, days.flatMap((d) => d.plan_meals.map((m) => m.id)));
    const list = days.length ? days : [null];
    for (const [i, d] of list.entries()) {
      const fields = d ? { ...Object.fromEntries(COPY.map((k) => [k, d[k] ?? null])), ...(d.week ? { week: d.week } : {}) } : { name: "Every day", weekdays: [1, 2, 3, 4, 5, 6, 7] };
      const { data: row, error: dErr } = await supabase.from("day_types").insert({ ...fields, plan_id: made.id, client_id: clientId, position: i }).select("id").single();
      if (dErr || !row) return fail();
      // The chosen day gets the logged meals; other days keep any meals they had.
      const meals: NewMeal[] =
        !d || d === day
          ? fresh
          : [...d.plan_meals]
              .sort((a, b) => a.position - b.position)
              .map((m) => ({ name: m.name, notes: m.notes, items: itemsOf(m), recipe_id: m.recipe_id, recipe_servings: m.recipe_servings, options: options.get(m.id) }));
      if (!(await addMeals(row.id as string, meals, 0))) return fail();
    }
  }

  revalidatePath(`/coach/clients/${clientId}/nutrition`);
  redirect(`/coach/clients/${clientId}/nutrition?${new URLSearchParams({ logged: date, day: String(Math.max(0, at)) })}#plan`);
}
